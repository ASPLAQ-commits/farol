(function () {
  const { CONSTANTS, INITIAL_DATA, AlertEngine, SupabaseService, Store, Auth, Editor, Util, Views } = window.FarolIDE;
  const { esc } = Util;

  let state = JSON.parse(JSON.stringify(INITIAL_DATA));
  let currentView = "dashboard";
  let selectedCursoId = "TODOS";
  let selectedUnidadeId = "TODAS";
  let currentUser = null;
  // Administrador pode alternar para a visão "normal" (sem financeiro/edição) — útil para conferir o que os demais veem.
  let adminToggle = sessionStorage.getItem("farol_ide_admin_off") !== "1";
  const isAdmin = () => !!currentUser && currentUser.perfil === "admin" && adminToggle;
  const unidadeDoModulo = (m) => Store.unidadeDoModulo(m);
  const isPast = (m) => m.dataInicio < dataReferencia;
  let pendingUploadDocenteId = null;

  let docF = { q: "", farol: "", mod: "", sort: "nome", periodo: "proximas" };
  let abertos = new Set();
  let mapaSel = null;
  let mapaBusca = "";
  const CORES = ["#2b325c", "#13a6b4", "#5b6aa8", "#c8892b", "#b4493f", "#3f8f6b", "#6a5ba8", "#0d8591", "#8a6d3b", "#4a7ba6"];
  const corCurso = (id) => CORES[Math.max(0, state.cursos.findIndex((c) => c.id === id)) % CORES.length];
  let dataReferencia = new Date().toLocaleDateString("sv-SE");
  let currentModalMessages = { whatsapp: "", email: "", modulo: null, curso: null, analise: null };

  function setStatusBadge(texto, tipo = "info") {
    const badge = document.getElementById("dbStatusBadge");
    if (!badge) return;
    badge.className = `badge badge-${tipo}`;
    badge.textContent = texto;
  }

  function atualizarBotaoAdmin() {
    const btn = document.getElementById("btnAdminMode");
    const ehAdmin = !!currentUser && currentUser.perfil === "admin";
    if (btn) {
      btn.hidden = !ehAdmin;
      if (adminToggle) {
        btn.textContent = "Modo Admin: ON";
        btn.classList.add("btn-admin-on");
      } else {
        btn.textContent = "Modo Admin: OFF";
        btn.classList.remove("btn-admin-on");
      }
    }
    if (currentUser) {
      const n = document.getElementById("userName");
      const r = document.getElementById("userRole");
      const a = document.getElementById("userAvatar");
      if (n) n.textContent = currentUser.nome;
      if (r) r.textContent = Auth.PERFIS[currentUser.perfil] || currentUser.perfil;
      if (a) a.textContent = iniciais(currentUser.nome);
    }
  }

  function aplicarPermissoesUI() {
    const admin = isAdmin();
    document.querySelectorAll("[data-admin-only]").forEach((el) => { el.hidden = !admin; });
    atualizarBotaoAdmin();
  }

  const viewSoAdmin = (name) => name === "orcamento" || name === "repasse" || !!(Views.views[name] && Views.views[name].admin);

  function marcarNavAtivo() {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === currentView));
  }

  function popularFiltroUnidades() {
    const sel = document.getElementById("unidadeFilter");
    if (!sel) return;
    const travada = currentUser && currentUser.unidadeId;
    sel.innerHTML =
      '<option value="TODAS">Todas as unidades</option>' +
      Store.list("unidades").map((u) => `<option value="${esc(u.id)}">${esc(u.nome)}${u.ativa === false ? " (inativa)" : ""}</option>`).join("") +
      '<option value="__none">Sem unidade / EAD</option>';
    if (travada) selectedUnidadeId = currentUser.unidadeId;
    if (![...sel.options].some((o) => o.value === selectedUnidadeId)) selectedUnidadeId = "TODAS";
    sel.value = selectedUnidadeId;
    sel.disabled = !!travada;
  }

  function refreshUnidades() {
    popularFiltroUnidades();
    render();
  }

  function initSidebar() {
    const sb = document.getElementById("sidebar");
    const toggle = document.getElementById("sidebarToggle");
    const mobileBtn = document.getElementById("mobileMenuBtn");
    const backdrop = document.getElementById("sidebarBackdrop");
    if (!sb) return;
    if (localStorage.getItem("farol_ide_sidebar") === "collapsed") sb.classList.add("collapsed");
    const fechaMobile = () => { sb.classList.remove("mobile-open"); if (backdrop) backdrop.classList.remove("visible"); };
    if (toggle) toggle.addEventListener("click", () => {
      sb.classList.toggle("collapsed");
      localStorage.setItem("farol_ide_sidebar", sb.classList.contains("collapsed") ? "collapsed" : "open");
    });
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") { e.preventDefault(); if (toggle) toggle.click(); }
    });
    if (mobileBtn) mobileBtn.addEventListener("click", () => { sb.classList.add("mobile-open"); if (backdrop) backdrop.classList.add("visible"); });
    if (backdrop) backdrop.addEventListener("click", fechaMobile);
    sb.addEventListener("click", (e) => { if (e.target.closest(".nav-item")) fechaMobile(); });
  }

  /* Delegação de eventos das telas novas: data-act (clique), data-change, data-input */
  function setupDelegation() {
    const vc = document.getElementById("viewContainer");
    const run = (attr, e) => {
      const el = e.target.closest("[" + attr + "]");
      if (!el || !vc.contains(el)) return;
      const nome = el.getAttribute(attr);
      const fn = Views.actions[nome];
      if (fn) fn(el.dataset, el, e);
    };
    vc.addEventListener("click", (e) => run("data-act", e));
    vc.addEventListener("change", (e) => run("data-change", e));
    vc.addEventListener("input", (e) => run("data-input", e));
  }

  async function sincronizarBanco() {
    setStatusBadge("Sincronizando...", "info");
    try {
      state = await SupabaseService.carregarDadosCompletos();
      Store.applyToState(state);
      popularFiltroCursos();
      setStatusBadge("Supabase Conectado", "verde");
      render();
    } catch (err) {
      console.error("Erro ao conectar no Supabase:", err);
      setStatusBadge("Erro de Conexão", "vermelho");
      alert(
        "Não foi possível carregar os dados do Supabase.\nVerifique se você executou o script schema.sql no SQL Editor do projeto.\n\nDetalhe: " +
          (err.message || err)
      );
    }
  }

  function popularFiltroCursos() {
    const cursoFilter = document.getElementById("cursoFilter");
    const valorAtual = cursoFilter.value;
    cursoFilter.innerHTML = '<option value="TODOS">Todos os Cursos</option>';
    state.cursos.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = `${c.id} — ${c.nome}`;
      cursoFilter.appendChild(opt);
    });
    if ([...cursoFilter.options].some((o) => o.value === valorAtual)) {
      cursoFilter.value = valorAtual;
    }
  }

  function formatBRL(valor) {
    return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function formatDateBR(isoStr) {
    return isoStr.split("-").reverse().join("/");
  }

  function getModulosFiltrados(opts = {}) {
    const alvoU = selectedUnidadeId === "__none" ? null : selectedUnidadeId;
    return state.modulos.filter(
      (m) =>
        (selectedCursoId === "TODOS" || m.cursoId === selectedCursoId) &&
        (opts.ignoreUnidade || selectedUnidadeId === "TODAS" || (unidadeDoModulo(m) || null) === alvoU)
    );
  }

  function getCursosFiltrados() {
    return selectedCursoId === "TODOS"
      ? state.cursos
      : state.cursos.filter((c) => c.id === selectedCursoId);
  }

  async function init() {
    currentUser = await Auth.requireLogin();
    initSidebar();
    setupDelegation();
    montarContexto();

    const cursoFilter = document.getElementById("cursoFilter");
    const dataInput = document.getElementById("dataReferencia");
    dataInput.value = dataReferencia;

    atualizarBotaoAdmin();

    popularFiltroUnidades();
    aplicarPermissoesUI();

    // Alternar entre visão administrador e visão normal (somente para administradores)
    document.getElementById("btnAdminMode").addEventListener("click", () => {
      adminToggle = !adminToggle;
      if (adminToggle) sessionStorage.removeItem("farol_ide_admin_off");
      else sessionStorage.setItem("farol_ide_admin_off", "1");
      aplicarPermissoesUI();
      render();
    });

    document.getElementById("btnLogout").addEventListener("click", () => Auth.logout());

    document.getElementById("unidadeFilter").addEventListener("change", (e) => {
      selectedUnidadeId = e.target.value;
      render();
    });

    // Listener de upload de imagem do docente (somente admin)
    const inputFoto = document.getElementById("inputFotoDocente");
    inputFoto.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      const docenteId = pendingUploadDocenteId;
      e.target.value = "";
      if (!file || !docenteId || !isAdmin()) return;

      try {
        setStatusBadge("Enviando foto...", "amarelo");
        let novaUrl;
        if (/^(loc|locdoc)_/.test(String(docenteId))) {
          // docente criado localmente: guarda miniatura no navegador
          novaUrl = await Util.imagemParaDataUrl(file, 200);
          Store.setOverride("ovDocentes", docenteId, { fotoUrl: novaUrl });
        } else {
          novaUrl = await SupabaseService.uploadFotoDocente(docenteId, file);
        }
        state.modulos.forEach((m) => {
          if (m.docenteId === docenteId) m.fotoUrl = novaUrl;
        });
        setStatusBadge("Foto salva", "verde");
        render();
      } catch (err) {
        setStatusBadge("Erro no upload", "vermelho");
        alert("Falha ao enviar foto do docente: " + err.message);
      }
    });

    cursoFilter.addEventListener("change", (e) => {
      selectedCursoId = e.target.value;
      render();
    });

    dataInput.addEventListener("change", (e) => {
      if (e.target.value) {
        dataReferencia = e.target.value;
        render();
      }
    });

    document.getElementById("btnResetDemo").addEventListener("click", sincronizarBanco);

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentView = btn.dataset.view;
        marcarNavAtivo();
        render();
        window.scrollTo({ top: 0 });
      });
    });

    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.close).classList.add("hidden");
      });
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const channel = btn.dataset.channel;
        document.getElementById("modalAlertText").value = currentModalMessages[channel];
      });
    });

    document.getElementById("btnSimularEnvio").addEventListener("click", async () => {
      const { modulo, curso, analise, whatsapp } = currentModalMessages;
      if (!modulo) return;
      try {
        setStatusBadge("⏳ Gravando log...", "amarelo");
        const novoLog = await SupabaseService.registrarLogAlerta({
          moduloId: modulo.id,
          cursoId: curso.id,
          marco: analise.marcoAlerta,
          destinatario: `${modulo.professor} (${modulo.telefone})`,
          canais: "WhatsApp + E-mail",
          resumo: `Notificação disparada (${analise.docsPendentes.length} pendência(s)).`,
          mensagemCompleta: whatsapp
        });
        state.logsAlertas.unshift(novoLog);
        setStatusBadge("Supabase Conectado", "verde");
        document.getElementById("alertModal").classList.add("hidden");
        render();
      } catch (err) {
        setStatusBadge("Erro ao salvar", "vermelho");
        alert("Erro ao registrar disparo no banco: " + err.message);
      }
    });

    document.getElementById("formMaterial").addEventListener("submit", handleNovaSolicitacaoMaterial);
    document.getElementById("matModuloSelect").addEventListener("change", atualizarPreviewOrcamentoModal);
    document.getElementById("matValor").addEventListener("input", atualizarPreviewOrcamentoModal);
    document.getElementById("matPrevisto").addEventListener("change", atualizarPreviewOrcamentoModal);

    await sincronizarBanco();
  }

  function render() {
    if (viewSoAdmin(currentView) && !isAdmin()) {
      currentView = "dashboard";
      marcarNavAtivo();
    }
    const container = document.getElementById("viewContainer");
    const admin = isAdmin();
    const titles = {
      dashboard: [
        "Painel Executivo — Coordenação Geral e Supervisão",
        admin
          ? "Visão consolidada do cumprimento do calendário, faróis D-20 e execução orçamentária"
          : "Visão consolidada do cumprimento do calendário e dos faróis D-20"
      ],
      compliance: [
        "Compliance Docente e Régua de Alertas (90, 60, 30 e 20 dias)",
        "Auditoria de entrega obrigatória com 20 dias de antecedência e disparos WhatsApp/E-mail"
      ],
      orcamento: [
        "Controle de Teto Orçamentário e Insumos Práticos",
        "Prevenção de estouro de custos com honorários docentes e equipamentos solicitados"
      ],
      docentes: [
        "Docentes Responsáveis (visão por professor)",
        `Aulas a partir de ${formatDateBR(dataReferencia)}; o histórico de aulas passadas fica preservado na aba Histórico`
      ],
      mapa: [
        "Mapa de Conexões: Docentes × Cursos",
        "Clique em um docente ou curso para destacar vínculos; anel dourado = docente em 2+ cursos"
      ],
      repositorio: [
        "Repositório Institucional e Templates Padrão IDE",
        "Acesso rápido ao PPC, PO, Carta-Convite, Plano de Ensino, Bibliografias e PPT"
      ]
    };

    const reg = Views.views[currentView];
    const t = reg ? reg.title() : titles[currentView];
    document.getElementById("pageTitle").textContent = t[0];
    document.getElementById("pageSubtitle").textContent = t[1];

    // preserva foco/seleção de campos de busca ao redesenhar
    const ativo = document.activeElement;
    const foco = ativo && ativo.id && container.contains(ativo)
      ? { id: ativo.id, ini: ativo.selectionStart, fim: ativo.selectionEnd }
      : null;

    if (reg) container.innerHTML = reg.render();
    else if (currentView === "dashboard") container.innerHTML = renderDashboard();
    else if (currentView === "compliance") container.innerHTML = renderCompliance();
    else if (currentView === "orcamento") container.innerHTML = renderOrcamento();
    else if (currentView === "docentes") container.innerHTML = renderDocentes();
    else if (currentView === "mapa") container.innerHTML = renderMapa();
    else if (currentView === "repositorio") container.innerHTML = renderRepositorio();

    bindDynamicEvents();
    bindNovasViews();
    if (reg && reg.bind) reg.bind(container);

    if (foco) {
      const n = document.getElementById(foco.id);
      if (n) {
        n.focus();
        try { n.setSelectionRange(foco.ini, foco.fim); } catch (e) { /* campo sem seleção */ }
      }
    }
    if (currentView === "mapa") requestAnimationFrame(desenharLinksMapa);
  }

  function renderDashboard() {
    const admin = isAdmin();
    const todosMods = getModulosFiltrados();
    // Aulas já realizadas ficam no histórico e não entram em faróis/alertas
    const modulos = todosMods.filter((m) => !isPast(m));
    const cursos = getCursosFiltrados();
    const analises = modulos.map((m) => ({
      modulo: m,
      curso: state.cursos.find((c) => c.id === m.cursoId),
      info: AlertEngine.analisarComplianceModulo(m, dataReferencia)
    }));

    const verdes = analises.filter((a) => a.info.semaforo === "verde").length;
    const amarelos = analises.filter((a) => a.info.semaforo === "amarelo").length;
    const vermelhos = analises.filter((a) => a.info.semaforo === "vermelho").length;
    const pctCumprimento = modulos.length ? Math.round((verdes / modulos.length) * 100) : 0;
    const plural = (n) => `${n} ${n === 1 ? "módulo" : "módulos"}`;

    const linhasCurso = cursos
      .map((c) => {
        const modsCurso = modulos.filter((m) => m.cursoId === c.id);
        let colunas;
        if (admin) {
          const fin = AlertEngine.calcularResumoFinanceiroCurso(c, state.modulos, state.solicitacoesMateriais);
          const barClass = fin.percentualUso >= 95 ? "danger" : fin.percentualUso >= 80 ? "warning" : "";
          colunas = `
            <td>${formatBRL(fin.totalComprometido)} (${fin.percentualUso}%)</td>
            <td>${formatBRL(c.tetoOrcamentario)}</td>
            <td style="min-width:170px;">
              <div class="progress-track"><div class="progress-fill ${barClass}" style="width:${fin.percentualUso}%"></div></div>
              <small>Saldo: ${formatBRL(fin.saldoGeral)}</small>
            </td>
            <td><button class="btn btn-outline btn-sm" data-act="curso-edit" data-id="${esc(c.id)}">Editar</button></td>`;
        } else {
          const prox = modsCurso.filter((m) => !isPast(m)).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio))[0];
          colunas = `<td>${prox ? formatDateBR(prox.dataInicio) : '<span class="muted">Sem aulas futuras</span>'}</td>`;
        }
        return `
          <tr>
            <td><strong>${c.nome}</strong></td>
            <td>${c.coordenador || '<span class="muted">A definir</span>'}</td>
            <td>${plural(modsCurso.length)}</td>
            ${colunas}
          </tr>`;
      })
      .join("");

    return `
      <div class="kpi-grid">
        <div class="kpi-card navy">
          <div class="kpi-label">Cumprimento SLA (D-20)</div>
          <div class="kpi-value">${pctCumprimento}%</div>
          <div class="kpi-sub">${verdes} de ${modulos.length} módulos 100% prontos</div>
        </div>
        <div class="kpi-card verde">
          <div class="kpi-label">Farol Verde (Regulares)</div>
          <div class="kpi-value">${verdes}</div>
          <div class="kpi-sub">Documentação e plano validados</div>
        </div>
        <div class="kpi-card amarelo">
          <div class="kpi-label">Farol Amarelo (Em Atenção)</div>
          <div class="kpi-value">${amarelos}</div>
          <div class="kpi-sub">Janelas D-90 / D-60 / D-30 em coleta</div>
        </div>
        <div class="kpi-card vermelho">
          <div class="kpi-label">Farol Vermelho (Críticos)</div>
          <div class="kpi-value">${vermelhos}</div>
          <div class="kpi-sub">Pendência abaixo de 20 dias da aula</div>
        </div>
        ${admin && window.FarolIDE.Repasse ? window.FarolIDE.Repasse.kpiHtml() : ""}
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Status Consolidado por Curso (Coordenação Geral & Supervisão)</h3>
          <div class="toolbar">
            ${admin ? '<button class="btn btn-outline btn-sm" data-act="curso-new">+ Novo curso</button>' : ""}
            <button class="btn btn-primary btn-sm" id="btnRelatorio">Enviar relatório à Coordenação Geral e Supervisão</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Curso</th>
                <th>Coordenação</th>
                <th>Módulos</th>
                ${admin ? "<th>Orçamento Comprometido</th><th>Teto do Curso</th><th>Saúde Financeira</th><th></th>" : "<th>Próxima aula</th>"}
              </tr>
            </thead>
            <tbody>${linhasCurso}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Fila de Alertas Automáticos (Régua 90 / 60 / 30 / 20 Dias)</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Farol</th>
                <th>Marco Temporal</th>
                <th>Curso / Disciplina</th>
                <th>Professor</th>
                <th>Data Aula</th>
                <th>Ação Rápida</th>
              </tr>
            </thead>
            <tbody>
              ${analises
                .sort((a, b) => a.info.diasRestantes - b.info.diasRestantes)
                .map(
                  ({ modulo, curso, info }) => `
                  <tr>
                    <td>
                      <span class="badge badge-${info.semaforo}">
                        <span class="dot ${info.semaforo}"></span>
                        ${info.semaforo.toUpperCase()}
                      </span>
                    </td>
                    <td><strong>${info.marcoAlerta}</strong><br><small>${info.diasRestantes} dias restantes</small></td>
                    <td><strong>${modulo.disciplina}</strong><br><small>${curso ? curso.nome : modulo.cursoId}</small></td>
                    <td>${modulo.professor} (${modulo.titulacao})</td>
                    <td>${formatDateBR(modulo.dataInicio)}</td>
                    <td>
                      <button class="btn btn-cyan btn-sm" data-notify="${modulo.id}">
                        Notificar WhatsApp / E-mail
                      </button>
                    </td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderCompliance() {
    const modulos = getModulosFiltrados();
    return `
      <div class="card">
        <div class="card-header">
          <h3>Auditoria de Documentos Obrigatórios (Prazo Limite: 20 Dias Antes da Aula)</h3>
          <small>${isAdmin() ? "Clique nos itens abaixo para gravar o recebimento e atualizar o farol em tempo real" : "Somente administradores registram o recebimento dos documentos"}</small>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Farol & Prazo</th>
                <th>Professor / Disciplina</th>
                <th>Checklist Obrigatório (D-20)</th>
                <th>Cobrança</th>
              </tr>
            </thead>
            <tbody>
              ${modulos
                .map((m) => {
                  const info = AlertEngine.analisarComplianceModulo(m, dataReferencia);
                  return `
                    <tr>
                      <td style="min-width:165px;">
                        <span class="badge badge-${info.semaforo}">
                          <span class="dot ${info.semaforo}"></span>
                          ${info.docsEntreguesCount}/${info.totalDocs} Docs
                        </span>
                        <div style="margin-top:6px;font-size:0.78rem;color:var(--text-muted);">
                          Aula: <strong>${formatDateBR(m.dataInicio)}</strong><br>
                          (${info.diasRestantes} dias restantes)
                        </div>
                      </td>
                      <td style="min-width:210px;">
                        <strong>${m.professor}</strong><br>
                        <small>${m.disciplina}</small><br>
                        <small style="color:var(--ide-navy);">${m.telefone}</small>
                      </td>
                      <td>
                        <div class="doc-grid">
                          ${CONSTANTS.DOCUMENTOS_OBRIGATORIOS.map(
                            (doc) => `
                            <label class="doc-pill ${m.docs[doc.key] ? "checked" : ""} ${isAdmin() ? "" : "readonly"}" ${isAdmin() ? `data-toggle-doc="${m.id}:${doc.key}"` : ""}>
                              ${doc.label}
                            </label>
                          `
                          ).join("")}
                        </div>
                      </td>
                      <td>
                        <button class="btn btn-primary btn-sm" data-notify="${m.id}">
                          Gerar Alerta
                        </button>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Histórico de Disparos Automáticos e Manuais (E-mail & WhatsApp)</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Data/Hora</th>
                <th>Marco</th>
                <th>Curso</th>
                <th>Destinatário</th>
                <th>Canais</th>
                <th>Resumo</th>
              </tr>
            </thead>
            <tbody>
              ${state.logsAlertas
                .map(
                  (log) => `
                  <tr>
                    <td>${log.dataHora}</td>
                    <td><span class="badge badge-info">${log.marco}</span></td>
                    <td>${log.cursoId}</td>
                    <td>${log.destinatario}</td>
                    <td>${log.canais}</td>
                    <td>${log.resumo}</td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderOrcamentoBase() {
    const cursos = getCursosFiltrados();
    return `
      <div class="kpi-grid">
        ${cursos
          .map((c) => {
            const fin = AlertEngine.calcularResumoFinanceiroCurso(
              c,
              state.modulos,
              state.solicitacoesMateriais
            );
            return `
              <div class="kpi-card ${fin.saldoInsumos < 1000 ? "vermelho" : "navy"}">
                <div class="kpi-label">${c.id} — Teto de Insumos Práticos</div>
                <div class="kpi-value">${formatBRL(fin.saldoInsumos)}</div>
                <div class="kpi-sub">
                  Aprovado: ${formatBRL(fin.insumosAprovados)} / Teto: ${formatBRL(c.tetoInsumosPraticos)}<br>
                  Honorários Docentes: ${formatBRL(fin.custoDocente)}
                </div>
                <div style="margin-top:10px"><button class="btn btn-outline btn-sm" data-act="curso-edit" data-id="${esc(c.id)}">Editar curso e tetos</button></div>
              </div>
            `;
          })
          .join("")}
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Controle de Solicitações de Materiais e Equipamentos (Aulas Práticas)</h3>
          <button class="btn btn-cyan" id="btnAbrirModalMaterial">+ Nova Solicitação de Material</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Curso / Módulo</th>
                <th>Descrição do Material / Equipamento</th>
                <th>Previsto no Orçamento?</th>
                <th>Valor Estimado</th>
                <th>Status da Trava de Teto (Banco)</th>
              </tr>
            </thead>
            <tbody>
              ${state.solicitacoesMateriais
                .filter((s) => selectedCursoId === "TODOS" || s.cursoId === selectedCursoId)
                .map((s) => {
                  const mod = state.modulos.find((m) => m.id === s.moduloId);
                  const isAprovado = s.status === "Aprovado";
                  return `
                    <tr>
                      <td><strong>${s.cursoId}</strong><br><small>${mod ? mod.disciplina : ""}</small></td>
                      <td>${s.descricao}</td>
                      <td>${s.previstoPPC ? "Sim (PPC)" : "Não (Extra Docente)"}</td>
                      <td><strong>${formatBRL(s.valor)}</strong></td>
                      <td>
                        <span class="badge ${isAprovado ? "badge-verde" : "badge-vermelho"}">
                          ${isAprovado ? "" + s.status : "" + s.status}
                        </span>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderOrcamento() {
    if (!isAdmin()) {
      return `<div class="card"><div class="empty-state"><div class="empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div><h4>Área restrita ao modo administrativo</h4><p>As informações financeiras (orçamento comprometido, teto do curso e saúde financeira) só aparecem para administradores.</p></div></div>`;
    }
    return renderOrcamentoBase();
  }

  function itensRepositorio() {
    return CONSTANTS.REPOSITORIO_ARQUIVOS.map((i) =>
      Object.assign({}, i, { _key: i.arquivo }, Store.getOverride("ovRepo", i.arquivo) || {})
    );
  }

  function renderRepositorio() {
    const admin = isAdmin();
    // Documentos financeiros (ex.: Projeto Orçamentário) só aparecem para administradores
    const itens = itensRepositorio().filter((i) => admin || i.categoria !== "Financeiro");
    return `
      <div class="card">
        <div class="card-header">
          <h3>Biblioteca Oficial de Documentos e Templates — Faculdade IDE</h3>
          <span class="badge badge-info">Padrão Institucional Vigente</span>
        </div>
        <div class="templates-grid">
          ${itens
            .map(
              (item) => `
            <div class="template-card">
              <div>
                <span class="badge badge-neutral" style="margin-bottom:8px;">${esc(item.categoria)}</span>
                <h4>${esc(item.titulo)}</h4>
                <p style="margin-top:6px;">${esc(item.descricao)}</p>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border-color);padding-top:10px;gap:8px;flex-wrap:wrap;">
                <small style="color:var(--ide-navy);font-weight:600;word-break:break-word;">${esc(item.arquivo)}</small>
                <div class="toolbar">
                  ${admin ? `<button class="btn btn-outline btn-sm" data-act="repo-edit" data-key="${esc(item._key)}">Editar</button>` : ""}
                  <a class="btn btn-outline btn-sm" href="${encodeURI(CONSTANTS.PASTA_ARQUIVOS + item.arquivo)}" download>Baixar</a>
                </div>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function agruparDocentes(periodo = docF.periodo) {
    const map = {};
    getModulosFiltrados()
      .filter((m) => periodo === "todas" || (periodo === "historico" ? isPast(m) : !isPast(m)))
      .forEach((m) => {
        if (!map[m.professor]) {
          map[m.professor] = {
            id: m.docenteId,
            nome: m.professor,
            titulacao: m.titulacao,
            fotoUrl: m.fotoUrl || null,
            mods: []
          };
        }
        if (m.fotoUrl && !map[m.professor].fotoUrl) {
          map[m.professor].fotoUrl = m.fotoUrl;
        }
        map[m.professor].mods.push(m);
      });
    return Object.values(map).map((d) => {
      d.mods.sort((a, b) => (periodo === "historico" ? b.dataInicio.localeCompare(a.dataInicio) : a.dataInicio.localeCompare(b.dataInicio)));
      d.an = d.mods.map((m) => AlertEngine.analisarComplianceModulo(m, dataReferencia));
      d.c = { verde: 0, amarelo: 0, vermelho: 0 };
      d.an.forEach((a) => d.c[a.semaforo]++);
      const ent = d.an.reduce((t, a) => t + a.docsEntreguesCount, 0);
      const tot = d.an.reduce((t, a) => t + a.totalDocs, 0);
      d.pct = tot ? Math.round((ent / tot) * 100) : 0;
      d.cursos = [...new Set(d.mods.map((m) => m.cursoId))];
      return d;
    });
  }

  const iniciais = (n) => {
    const p = n.replace(/^(Dr|Dra|Ma|Me|Esp|Prof|Profa)\.?\s+/i, "").split(" ");
    return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
  };

  function renderDocentes() {
    const admin = isAdmin();
    const periodo = docF.periodo;
    const hist = periodo === "historico";
    let docs = agruparDocentes();
    const q = docF.q.toLowerCase();
    docs = docs.filter(
      (d) =>
        (!q || d.nome.toLowerCase().includes(q) || d.mods.some((m) => m.disciplina.toLowerCase().includes(q))) &&
        (hist || !docF.farol || d.c[docF.farol] > 0) &&
        (!docF.mod || d.mods.some((m) => m.modalidade === docF.mod))
    );
    docs.sort((a, b) => (docF.sort === "pct" ? a.pct - b.pct : a.nome.localeCompare(b.nome, "pt-BR")));
    const all = agruparDocentes();
    const tot = (k) => all.reduce((t, d) => t + d.c[k], 0);
    const nMod = all.reduce((t, d) => t + d.mods.length, 0);
    const base = getModulosFiltrados();
    const nProx = base.filter((m) => !isPast(m)).length;
    const nHist = base.length - nProx;
    const opt = (v, l, cur) => `<option value="${v}" ${cur === v ? "selected" : ""}>${l}</option>`;
    const tabBtn = (v, l) => `<button class="${periodo === v ? "active" : ""}" data-act="doc-periodo" data-v="${v}">${l}</button>`;
    const nomeUnd = (m) => { const u = unidadeDoModulo(m); const x = u && Store.unidadePorId(u); return x ? x.nome : "—"; };

    const kpis = hist
      ? `<div class="kpi-card navy"><div class="kpi-label">Aulas realizadas</div><div class="kpi-value">${nMod}</div><div class="kpi-sub">antes de ${formatDateBR(dataReferencia)}</div></div>
         <div class="kpi-card"><div class="kpi-label">Docentes</div><div class="kpi-value">${all.length}</div></div>
         <div class="kpi-card"><div class="kpi-label">Cursos envolvidos</div><div class="kpi-value">${new Set(all.flatMap((d) => d.cursos)).size}</div></div>`
      : `<div class="kpi-card navy"><div class="kpi-label">${periodo === "todas" ? "Total de módulos" : "Próximos módulos"}</div><div class="kpi-value">${nMod}</div><div class="kpi-sub">${all.length} docentes</div></div>
         <div class="kpi-card verde"><div class="kpi-label">Regulares</div><div class="kpi-value">${tot("verde")}</div></div>
         <div class="kpi-card amarelo"><div class="kpi-label">Em atenção</div><div class="kpi-value">${tot("amarelo")}</div></div>
         <div class="kpi-card vermelho"><div class="kpi-label">Críticos</div><div class="kpi-value">${tot("vermelho")}</div></div>`;

    return `
      <div class="kpi-grid">${kpis}</div>
      <div class="card">
        <div class="card-header">
          <h3>Docentes Responsáveis ${admin ? '<span class="badge badge-amarelo">Modo Admin: edição liberada</span>' : ""}</h3>
          <div class="seg-tabs">${tabBtn("proximas", `Próximas aulas (${nProx})`)}${tabBtn("historico", `Histórico (${nHist})`)}${tabBtn("todas", "Todas")}</div>
        </div>
        <div class="filter-bar">
          <input id="docSearch" type="text" placeholder="Buscar docente ou disciplina" value="${esc(docF.q)}" />
          ${hist ? "" : `<select id="docFarol">${opt("", "Todos os faróis", docF.farol)}${opt("verde", "Verde", docF.farol)}${opt("amarelo", "Amarelo", docF.farol)}${opt("vermelho", "Vermelho", docF.farol)}</select>`}
          <select id="docMod">${opt("", "Presencial + EAD", docF.mod)}${opt("Presencial", "Presencial", docF.mod)}${opt("EAD", "EAD", docF.mod)}</select>
          <select id="docSort">${opt("nome", "Nome (A–Z)", docF.sort)}${opt("pct", "Menor conformidade", docF.sort)}</select>
          <button class="btn btn-outline btn-sm" id="btnExpandir">Expandir todos</button>
          <button class="btn btn-outline btn-sm" id="btnRecolher">Recolher todos</button>
        </div>
        ${docs
          .map((d) => {
            const open = abertos.has(d.nome);
            const n = d.mods.length;
            const seg = (k) => (d.c[k] ? `<div class="seg ${k}" style="width:${(d.c[k] / n) * 100}%"></div>` : "");
            const avatarHtml = d.fotoUrl ? `<img src="${d.fotoUrl}" alt="${d.nome}" />` : iniciais(d.nome);
            const btnFotoHtml = admin
              ? `<button type="button" class="btn btn-outline btn-sm" data-upload-foto="${d.id}" title="Enviar ou substituir foto">${d.fotoUrl ? "Trocar Foto" : "Enviar Foto"}</button>
                 <button type="button" class="btn btn-outline btn-sm" data-act="docente-edit" data-nome="${esc(d.nome)}">Editar</button>`
              : "";
            return `
          <div class="prof-card ${open ? "open" : ""}">
            <div class="prof-head" data-prof="${encodeURIComponent(d.nome)}">
              <div class="avatar">${avatarHtml}</div>
              <div class="prof-id"><strong>${d.nome}</strong> <span class="badge badge-neutral">${n} módulo(s)</span> <span class="badge badge-${d.pct === 100 ? "verde" : d.pct >= 50 ? "amarelo" : "vermelho"}">Docs: ${d.pct}%</span>
                <div>${d.cursos.map((c) => `<span class="chip" style="background:${corCurso(c)}">${c}</span>`).join("")}<small>${d.titulacao}</small></div></div>
              <div class="prof-actions">${btnFotoHtml}</div>
              ${hist ? "" : `<div class="prof-stats"><span class="badge badge-verde">V ${d.c.verde}</span> <span class="badge badge-amarelo">A ${d.c.amarelo}</span> <span class="badge badge-vermelho">R ${d.c.vermelho}</span>
                <div class="stack">${seg("verde")}${seg("amarelo")}${seg("vermelho")}</div></div>`}
              <span class="chev">${open ? "▲" : "▼"}</span>
            </div>
            ${open
              ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Curso / Disciplina</th><th>Unidade</th><th>Modalidade</th><th>Docs</th><th>Situação</th><th></th></tr></thead><tbody>
              ${d.mods
                .map((m, i) => {
                  const a = d.an[i];
                  const passado = isPast(m);
                  return `<tr><td>${formatDateBR(m.dataInicio)}<br><small>${passado ? "Realizada" : a.marcoAlerta}</small></td>
                    <td><strong>${m.disciplina}</strong><br><small>${m.cursoId}</small></td>
                    <td>${nomeUnd(m)}</td>
                    <td>${m.modalidade}</td>
                    <td>${a.docsEntreguesCount}/${a.totalDocs}</td>
                    <td>${passado ? '<span class="badge badge-neutral">Realizada</span>' : `<span class="badge badge-${a.semaforo}"><span class="dot ${a.semaforo}"></span>${a.motivo}</span>`}</td>
                    <td><div class="toolbar">${passado ? "" : `<button class="btn btn-cyan btn-sm" data-notify="${m.id}">Notificar</button>`}${admin ? `<button class="btn btn-outline btn-sm" data-act="mod-edit" data-id="${esc(m.id)}">Editar</button>` : ""}</div></td></tr>`;
                })
                .join("")}
              </tbody></table></div>`
              : ""}
          </div>`;
          })
          .join("") ||
          `<div class="empty-state"><p>${hist ? "Nenhuma aula passada encontrada com esses filtros." : "Nenhum docente com aulas a partir de " + formatDateBR(dataReferencia) + " com esses filtros."}</p></div>`}
      </div>`;
  }

  // ---------- Mapa de Conexões (Docentes × Cursos) ----------
  let mapaDocs = [];
  let mapaObserver = null;
  const nomeSemTitulo = (n) => n.replace(/^((Dr|Dra|Ma|Me|Esp|Prof|Profa)\.?\s+)+/i, "").trim();
  const ICO_USERS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm7 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 13c-3 0-6 1.5-6 4v2h12v-2c0-2.5-3-4-6-4zm7 .2c2.9.3 5 1.7 5 3.8v2h-4v-2c0-1.5-.4-2.7-1-3.8z"/></svg>';
  const ICO_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17"/></svg>';

  function renderMapa() {
    const docs = agruparDocentes("todas");
    mapaDocs = docs;
    const cursos = getCursosFiltrados();
    const q = mapaBusca.trim().toLowerCase();
    const metade = cursos.length > 1 ? Math.ceil(cursos.length / 2) : cursos.length;
    const topo = cursos.slice(0, metade);
    const base = cursos.slice(metade);

    const docAtivo = (d) => {
      const selOk = !mapaSel || (mapaSel.t === "d" && mapaSel.id === d.nome) || (mapaSel.t === "c" && d.cursos.includes(mapaSel.id));
      const buscaOk = !q || d.nome.toLowerCase().includes(q);
      return selOk && buscaOk;
    };

    const cardCurso = (c, pos) => {
      const dc = docs.filter((d) => d.cursos.includes(c.id));
      const mods = state.modulos.filter((m) => m.cursoId === c.id);
      const verdes = mods.filter((m) => AlertEngine.analisarComplianceModulo(m, dataReferencia).semaforo === "verde").length;
      const pct = mods.length ? (verdes / mods.length) * 100 : 0;
      const cls = pct >= 70 ? "verde" : pct >= 35 ? "amarelo" : "vermelho";
      const dim = mapaSel && !(mapaSel.t === "c" ? mapaSel.id === c.id : docs.find((d) => d.nome === mapaSel.id)?.cursos.includes(c.id));
      const sel = mapaSel && mapaSel.t === "c" && mapaSel.id === c.id;
      return `<div class="mapa-curso ${dim ? "dim" : ""} ${sel ? "sel" : ""}" data-map="c:${encodeURIComponent(c.id)}" data-curso="${c.id}" data-pos="${pos}" style="--cor:${corCurso(c.id)}">
        <div class="mapa-curso-top"><span class="mapa-pill">${c.id}</span><span class="mapa-efet ${cls}">${pct.toFixed(1)}% regulares</span></div>
        <div class="mapa-curso-nome">${c.nome.replace("Pós-Graduação em ", "")}</div>
        <div class="mapa-curso-foot"><span>${ICO_USERS} ${dc.length} docentes</span><span>${ICO_CHECK} ${verdes}/${mods.length} regulares</span></div>
      </div>`;
    };

    const nodeDoc = (d, idx) => {
      const partes = nomeSemTitulo(d.nome).split(/\s+/);
      const primeiro = partes[0] || d.nome;
      const resto = partes.slice(1).join(" ");
      const sel = mapaSel && mapaSel.t === "d" && mapaSel.id === d.nome;
      const miolo = d.fotoUrl ? `<img src="${d.fotoUrl}" alt="" loading="lazy" />` : `<span>${iniciais(d.nome)}</span>`;
      return `<div class="mapa-doc ${docAtivo(d) ? "" : "dim"} ${d.cursos.length > 1 ? "ponte" : ""} ${sel ? "sel" : ""}" data-map="d:${encodeURIComponent(d.nome)}" data-doc="${idx}" title="${d.nome} • ${d.mods.length} módulo(s) • ${d.cursos.join(", ")}">
        <div class="mapa-avatar-wrap"><div class="mapa-avatar">${miolo}</div><span class="mapa-count">${d.mods.length}</span></div>
        <strong>${primeiro}</strong><small>${resto || "&nbsp;"}</small>
      </div>`;
    };

    let det = "";
    if (mapaSel) {
      const mods = mapaSel.t === "d" ? docs.find((d) => d.nome === mapaSel.id)?.mods || [] : state.modulos.filter((m) => m.cursoId === mapaSel.id);
      det = `<div class="card"><div class="card-header"><h3>${mapaSel.id}</h3><button class="btn btn-outline btn-sm" data-map="">Limpar seleção</button></div>
        <div class="table-wrap"><table><tbody>${mods.map((m) => { const a = AlertEngine.analisarComplianceModulo(m, dataReferencia); return `<tr><td>${formatDateBR(m.dataInicio)}</td><td><strong>${m.disciplina}</strong><br><small>${m.professor}</small></td><td>${m.modalidade}</td><td><span class="badge badge-${a.semaforo}">${a.motivo}</span></td></tr>`; }).join("")}</tbody></table></div></div>`;
    }

    return `<div class="card mapa-card">
      <div class="card-header"><div><h3>Docentes (${docs.length}) × Cursos (${cursos.length})</h3>
        <small>Espessura da linha = nº de módulos do docente no curso • Anel dourado = docente em 2+ cursos • Número = módulos do docente</small></div>
        <div class="topbar-controls"><input id="mapaBusca" placeholder="Localizar docente no mapa" value="${mapaBusca}" />
        ${mapaSel ? '<button class="btn btn-outline btn-sm" data-map="">Limpar seleção</button>' : ""}</div></div>
      <div class="mapa-scroll"><div class="mapa-stage" id="mapaStage">
        <svg class="mapa-links" aria-hidden="true"></svg>
        <div class="mapa-row">${topo.map((c) => cardCurso(c, "top")).join("")}</div>
        <div class="mapa-docs">${docs.map(nodeDoc).join("") || "<p>Nenhum docente encontrado.</p>"}</div>
        ${base.length ? `<div class="mapa-row">${base.map((c) => cardCurso(c, "base")).join("")}</div>` : ""}
      </div></div>
    </div>${det}`;
  }

  function desenharLinksMapa() {
    const stage = document.getElementById("mapaStage");
    const svg = stage && stage.querySelector(".mapa-links");
    if (!svg) return;
    const sr = stage.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${sr.width} ${sr.height}`);
    const cards = {};
    stage.querySelectorAll(".mapa-curso").forEach((el) => { cards[el.dataset.curso] = el; });
    let out = "";
    stage.querySelectorAll(".mapa-doc").forEach((el) => {
      const d = mapaDocs[Number(el.dataset.doc)];
      if (!d) return;
      const ar = el.querySelector(".mapa-avatar-wrap").getBoundingClientRect();
      const ax = ar.left + ar.width / 2 - sr.left;
      const aTop = ar.top - sr.top;
      const aBot = ar.bottom - sr.top;
      const docOn = !el.classList.contains("dim");
      d.cursos.forEach((cid) => {
        const card = cards[cid];
        if (!card) return;
        const cr = card.getBoundingClientRect();
        const cx = cr.left + cr.width / 2 - sr.left;
        const doTopo = card.dataset.pos === "top";
        const y1 = doTopo ? cr.bottom - sr.top : cr.top - sr.top;
        const y2 = doTopo ? aTop : aBot;
        const ym = y1 + (y2 - y1) * 0.55;
        const n = d.mods.filter((m) => m.cursoId === cid).length;
        const on = docOn && (!mapaSel || (mapaSel.t === "d" ? mapaSel.id === d.nome : mapaSel.id === cid));
        const w = Math.min(6, 1.2 + n * 0.9).toFixed(1);
        out += `<path d="M${cx.toFixed(1)} ${y1.toFixed(1)} C${cx.toFixed(1)} ${ym.toFixed(1)}, ${ax.toFixed(1)} ${ym.toFixed(1)}, ${ax.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${corCurso(cid)}" stroke-width="${w}" stroke-linecap="round" opacity="${on ? (mapaSel ? 0.85 : 0.5) : 0.05}"/>`;
      });
    });
    svg.innerHTML = out;
    if (!mapaObserver && window.ResizeObserver) {
      mapaObserver = new ResizeObserver(() => desenharLinksMapa());
    }
    if (mapaObserver) { mapaObserver.disconnect(); mapaObserver.observe(stage); }
  }

  function bindNovasViews() {
    const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    const refocus = (id) => { render(); const el = document.getElementById(id); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } };
    on("docSearch", "input", (e) => { docF.q = e.target.value; refocus("docSearch"); });
    on("docFarol", "change", (e) => { docF.farol = e.target.value; render(); });
    on("docMod", "change", (e) => { docF.mod = e.target.value; render(); });
    on("docSort", "change", (e) => { docF.sort = e.target.value; render(); });
    on("btnExpandir", "click", () => { agruparDocentes().forEach((d) => abertos.add(d.nome)); render(); });
    on("btnRecolher", "click", () => { abertos.clear(); render(); });

    // Botão de upload de foto do docente (Modo Admin)
    document.querySelectorAll("[data-upload-foto]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        pendingUploadDocenteId = btn.dataset.uploadFoto;
        document.getElementById("inputFotoDocente").click();
      });
    });

    document.querySelectorAll("[data-prof]").forEach((el) =>
      el.addEventListener("click", (ev) => {
        if (ev.target.closest("button, a, [data-act]")) return;
        const n = decodeURIComponent(el.dataset.prof);
        abertos.has(n) ? abertos.delete(n) : abertos.add(n);
        render();
      })
    );
    on("mapaBusca", "input", (e) => { mapaBusca = e.target.value; refocus("mapaBusca"); });
    document.querySelectorAll("[data-map]").forEach((el) =>
      el.addEventListener("click", () => {
        const v = el.dataset.map;
        if (!v) { mapaSel = null; return render(); }
        const [t, id] = [v[0], decodeURIComponent(v.slice(2))];
        mapaSel = mapaSel && mapaSel.t === t && mapaSel.id === id ? null : { t, id };
        render();
      })
    );
  }

  function bindDynamicEvents() {
    document.querySelectorAll("[data-toggle-doc]").forEach((el) => {
      el.addEventListener("click", async () => {
        if (!isAdmin()) return;
        const [modId, docKey] = el.dataset.toggleDoc.split(":");
        const mod = state.modulos.find((m) => m.id === modId);
        if (!mod) return;

        const novoValor = !mod.docs[docKey];
        mod.docs[docKey] = novoValor;
        render();
        if (mod._local) { Store.persist(); return; } // módulo criado localmente: não existe no Supabase

        try {
          setStatusBadge("⏳ Salvando...", "amarelo");
          await SupabaseService.atualizarDocumentoModulo(modId, docKey, novoValor);
          setStatusBadge("Supabase Conectado", "verde");
        } catch (err) {
          mod.docs[docKey] = !novoValor;
          render();
          setStatusBadge("Erro ao salvar", "vermelho");
          alert("Erro ao atualizar documento no Supabase: " + err.message);
        }
      });
    });

    document.querySelectorAll("[data-notify]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mod = state.modulos.find((m) => m.id === btn.dataset.notify);
        const curso = state.cursos.find((c) => c.id === mod.cursoId);
        const analise = AlertEngine.analisarComplianceModulo(mod, dataReferencia);
        const msgs = AlertEngine.gerarMensagensNotificacao(mod, curso, analise);

        currentModalMessages = { ...msgs, modulo: mod, curso, analise };
        document.getElementById("modalAlertTitle").textContent = `Disparo de Alerta — ${analise.marcoAlerta}`;
        document.getElementById("modalAlertMeta").innerHTML = `
          <span class="badge badge-${analise.semaforo}">${analise.motivo}</span>
          <small style="margin-left:8px;">Destinatário: <strong>${mod.professor}</strong> (${mod.telefone})</small>
        `;
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelector('.tab-btn[data-channel="whatsapp"]').classList.add("active");
        document.getElementById("modalAlertText").value = msgs.whatsapp;
        document.getElementById("alertModal").classList.remove("hidden");
      });
    });

    const btnMat = document.getElementById("btnAbrirModalMaterial");
    if (btnMat) {
      btnMat.addEventListener("click", () => {
        const select = document.getElementById("matModuloSelect");
        select.innerHTML = state.modulos
          .filter((m) => !m._local)
          .map((m) => `<option value="${m.id}">${m.cursoId} — ${m.disciplina} (${m.professor})</option>`)
          .join("");
        document.getElementById("matDescricao").value = "";
        document.getElementById("matValor").value = "";
        atualizarPreviewOrcamentoModal();
        document.getElementById("materialModal").classList.remove("hidden");
      });
    }

    const btnRel = document.getElementById("btnRelatorio");
    if (btnRel) {
      btnRel.addEventListener("click", async () => {
        const corpo = AlertEngine.gerarRelatorioCoordenacao(
          getCursosFiltrados(),
          state.modulos,
          state.solicitacoesMateriais,
          dataReferencia,
          isAdmin()
        );
        try {
          const novoLog = await SupabaseService.registrarLogAlerta({
            cursoId: selectedCursoId,
            marco: "Relatório",
            destinatario: "Coordenação Geral + Supervisão",
            canais: "E-mail",
            resumo: "Relatório de andamento enviado.",
            mensagemCompleta: corpo
          });
          state.logsAlertas.unshift(novoLog);
        } catch (err) {
          console.error("Erro ao gravar log do relatório:", err);
        }
        window.location.href = `mailto:${CONSTANTS.EMAIL_COORD_GERAL},${CONSTANTS.EMAIL_SUPERVISAO}?subject=${encodeURIComponent("[Farol IDE] Relatório de andamento")}&body=${encodeURIComponent(corpo)}`;
      });
    }
  }

  function atualizarPreviewOrcamentoModal() {
    const modId = document.getElementById("matModuloSelect").value;
    const valor = parseFloat(document.getElementById("matValor").value) || 0;
    const mod = state.modulos.find((m) => m.id === modId);
    if (!mod) return;
    const curso = state.cursos.find((c) => c.id === mod.cursoId);
    const fin = AlertEngine.calcularResumoFinanceiroCurso(
      curso,
      state.modulos,
      state.solicitacoesMateriais
    );
    const feedback = document.getElementById("budgetLiveFeedback");
    const novoSaldoInsumos = fin.saldoInsumos - valor;
    const previsto = document.getElementById("matPrevisto").value === "sim";
    const status = AlertEngine.avaliarSolicitacao(fin, valor, previsto);

    if (status !== "Aprovado") {
      feedback.style.background = "var(--vermelho-bg)";
      feedback.style.color = "var(--vermelho-text)";
      feedback.textContent = `${status.toUpperCase()}: Saldo disponível para insumos neste curso é ${formatBRL(fin.saldoInsumos)}. Esta solicitação excede o projeto orçamentário em ${formatBRL(Math.abs(novoSaldoInsumos))} e será bloqueada (${status}).`;
    } else {
      feedback.style.background = "var(--verde-bg)";
      feedback.style.color = "var(--verde-text)";
      feedback.textContent = `DENTRO DO TETO: Saldo disponível para insumos é ${formatBRL(fin.saldoInsumos)}. Após aprovação restará ${formatBRL(novoSaldoInsumos)}.`;
    }
  }

  async function handleNovaSolicitacaoMaterial(e) {
    e.preventDefault();
    const modId = document.getElementById("matModuloSelect").value;
    const descricao = document.getElementById("matDescricao").value.trim();
    const valor = parseFloat(document.getElementById("matValor").value);
    const previstoPPC = document.getElementById("matPrevisto").value === "sim";

    const mod = state.modulos.find((m) => m.id === modId);
    if (!mod) return;

    try {
      setStatusBadge("⏳ Validando no banco...", "amarelo");
      const registroSalvo = await SupabaseService.criarSolicitacaoMaterial({
        cursoId: mod.cursoId,
        moduloId: mod.id,
        descricao,
        valor,
        previstoPPC
      });

      state.solicitacoesMateriais.unshift(registroSalvo);
      setStatusBadge("Supabase Conectado", "verde");
      document.getElementById("materialModal").classList.add("hidden");
      render();
    } catch (err) {
      setStatusBadge("Erro ao salvar", "vermelho");
      alert("Erro ao registrar solicitação de material no Supabase: " + err.message);
    }
  }


  /* ======================================================================
     Edição (modo admin) — módulos, cursos, docentes e documentos
     ====================================================================== */
  const TITULACOES = ["Doutor", "Mestre", "Especialista"];
  const opcoesTitulacao = (atual) => [...new Set([atual, ...TITULACOES].filter(Boolean))];
  const MOD_CAMPOS = ["disciplina", "cursoId", "unidadeId", "modalidade", "local", "dataInicio", "cargaHoraria", "professor", "titulacao", "telefone", "email", "aulaPratica"];

  function editModulo(m, defaults = {}) {
    if (!isAdmin()) return;
    const novo = !m;
    const unidOpts = [{ value: "", label: "— Automática pelo local / sem unidade —" }].concat(
      Store.list("unidades").map((u) => ({ value: u.id, label: `${u.nome}/${u.uf}` }))
    );
    const values = novo
      ? Object.assign(
          {
            modalidade: "Presencial", titulacao: "Especialista", cargaHoraria: 20, aulaPratica: false,
            dataInicio: dataReferencia,
            cursoId: selectedCursoId !== "TODOS" ? selectedCursoId : (state.cursos[0] || {}).id || "",
            unidadeId: ["TODAS", "__none"].includes(selectedUnidadeId) ? "" : selectedUnidadeId
          },
          defaults
        )
      : Object.assign({}, m, { unidadeId: m.unidadeId || "" });

    Editor.open({
      title: novo ? "Novo módulo" : "Editar módulo",
      subtitle: novo
        ? "O módulo é salvo neste navegador (ainda não vai para o banco do Supabase)."
        : m._local ? "Módulo criado localmente." : "A edição de um módulo do banco fica salva como ajuste local neste navegador.",
      fields: [
        { key: "disciplina", label: "Disciplina", required: true, full: true },
        { key: "cursoId", label: "Curso", type: "select", required: true, options: state.cursos.map((c) => ({ value: c.id, label: `${c.id} — ${c.nome}` })), full: true },
        { key: "unidadeId", label: "Unidade", type: "select", options: unidOpts },
        { key: "modalidade", label: "Modalidade", type: "select", options: ["Presencial", "EAD"] },
        { key: "dataInicio", label: "Data da aula", type: "date", required: true },
        { key: "cargaHoraria", label: "Carga horária (h)", type: "number", min: 0 },
        { key: "local", label: "Local", full: true, placeholder: "Ex.: Sede Pina" },
        { key: "professor", label: "Professor", required: true },
        { key: "titulacao", label: "Titulação", type: "select", options: opcoesTitulacao(values.titulacao) },
        { key: "telefone", label: "Telefone", type: "tel" },
        { key: "email", label: "E-mail", type: "email" },
        { key: "aulaPratica", label: "Aula prática (sujeita ao teto de insumos)", type: "checkbox", full: true }
      ],
      values,
      onSave: (v) => {
        if (!v.disciplina || !v.cursoId || !v.dataInicio || !v.professor) return "Preencha disciplina, curso, data e professor.";
        const patch = {};
        MOD_CAMPOS.forEach((k) => { if (k in v) patch[k] = v[k]; });
        if (patch.cargaHoraria == null) patch.cargaHoraria = 0;
        if (novo) {
          const mesmo = state.modulos.find((x) => x.professor === v.professor);
          const docs = {};
          CONSTANTS.DOCUMENTOS_OBRIGATORIOS.forEach((d) => { docs[d.key] = false; });
          const nm = Object.assign(
            { id: Store.uid("loc"), docenteId: mesmo ? mesmo.docenteId : Store.uid("locdoc"), fotoUrl: mesmo ? mesmo.fotoUrl : null, aderenciaPPC: true, docs, _local: true },
            patch
          );
          Store.upsert("extrasModulos", nm); // guarda a mesma referência usada no estado
          state.modulos.push(nm);
        } else {
          Object.assign(m, patch);
          if (m._local) Store.persist();
          else Store.setOverride("ovModulos", m.id, patch);
        }
        render();
      },
      onDelete: !novo && m._local ? () => {
        Store.remove("extrasModulos", m.id);
        state.modulos = state.modulos.filter((x) => x.id !== m.id);
        render();
      } : null,
      confirmDelete: "Excluir este módulo?"
    });
  }

  function editCurso(c) {
    if (!isAdmin()) return;
    const novo = !c;
    Editor.open({
      title: novo ? "Novo curso" : `Editar curso — ${c.id}`,
      subtitle: novo ? "O curso é salvo neste navegador (ainda não vai para o banco do Supabase)." : "Alterações em cursos do banco ficam salvas como ajuste local neste navegador.",
      fields: [
        { key: "id", label: "Sigla / código", required: true, disabled: !novo, help: novo ? "Ex.: MBA-GSS. Não poderá ser alterada depois." : "" },
        { key: "nome", label: "Nome do curso", required: true, full: true },
        { key: "coordenador", label: "Coordenador(a)" },
        { key: "emailCoordenador", label: "E-mail do coordenador", type: "email" },
        { key: "tetoOrcamentario", label: "Teto do curso (R$)", type: "number", min: 0, step: "0.01" },
        { key: "tetoInsumosPraticos", label: "Teto de insumos práticos (R$)", type: "number", min: 0, step: "0.01" }
      ],
      values: novo ? { tetoOrcamentario: 0, tetoInsumosPraticos: 0 } : c,
      onSave: (v) => {
        if (!v.nome) return "Informe o nome do curso.";
        const patch = {
          nome: v.nome, coordenador: v.coordenador, emailCoordenador: v.emailCoordenador,
          tetoOrcamentario: v.tetoOrcamentario || 0, tetoInsumosPraticos: v.tetoInsumosPraticos || 0
        };
        if (novo) {
          if (!v.id) return "Informe a sigla do curso.";
          if (state.cursos.some((x) => x.id === v.id)) return "Já existe um curso com essa sigla.";
          const nc = Object.assign({ id: v.id, _local: true }, patch);
          Store.upsert("extrasCursos", nc);
          state.cursos.push(nc);
          state.cursos.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
          popularFiltroCursos();
        } else {
          Object.assign(c, patch);
          if (c._local) Store.persist();
          else Store.setOverride("ovCursos", c.id, patch);
        }
        render();
      },
      onDelete: !novo && c._local ? () => {
        if (state.modulos.some((m) => m.cursoId === c.id)) return "Este curso tem módulos. Exclua ou mova os módulos antes.";
        Store.remove("extrasCursos", c.id);
        state.cursos = state.cursos.filter((x) => x.id !== c.id);
        selectedCursoId = "TODOS";
        popularFiltroCursos();
        render();
      } : null,
      confirmDelete: "Excluir este curso?"
    });
  }

  function editDocente(nome) {
    if (!isAdmin()) return;
    const mods = state.modulos.filter((m) => m.professor === nome);
    if (!mods.length) return;
    const ref = mods[0];
    Editor.open({
      title: `Editar docente — ${nome}`,
      subtitle: `As alterações valem para os ${mods.length} módulo(s) deste docente.`,
      fields: [
        { key: "professor", label: "Nome do docente", required: true, full: true },
        { key: "titulacao", label: "Titulação", type: "select", options: opcoesTitulacao(ref.titulacao) },
        { key: "telefone", label: "Telefone", type: "tel" },
        { key: "email", label: "E-mail", type: "email", full: true }
      ],
      values: ref,
      onSave: (v) => {
        if (!v.professor) return "Informe o nome.";
        const patch = { professor: v.professor, titulacao: v.titulacao, telefone: v.telefone, email: v.email };
        mods.forEach((m) => Object.assign(m, patch));
        Store.setOverride("ovDocentes", ref.docenteId || nome, patch);
        render();
      }
    });
  }

  function editRepo(key) {
    if (!isAdmin()) return;
    const item = itensRepositorio().find((i) => i._key === key);
    if (!item) return;
    Editor.open({
      title: "Editar documento do repositório",
      subtitle: "O nome do arquivo deve existir na pasta assets/templates/ do site.",
      fields: [
        { key: "categoria", label: "Categoria", full: true },
        { key: "titulo", label: "Título", required: true, full: true },
        { key: "descricao", label: "Descrição", type: "textarea" },
        { key: "arquivo", label: "Nome do arquivo", full: true }
      ],
      values: item,
      onSave: (v) => {
        if (!v.titulo) return "Informe o título.";
        Store.setOverride("ovRepo", key, { categoria: v.categoria, titulo: v.titulo, descricao: v.descricao, arquivo: v.arquivo || key });
        render();
      },
      onDelete: () => { Store.clearOverride("ovRepo", key); render(); },
      deleteLabel: "Restaurar original",
      confirmDelete: "Restaurar os dados originais deste documento?"
    });
  }

  Views.action("curso-edit", (d) => editCurso(state.cursos.find((c) => c.id === d.id)));
  Views.action("curso-new", () => editCurso(null));
  Views.action("docente-edit", (d) => editDocente(d.nome));
  Views.action("repo-edit", (d) => editRepo(d.key));
  Views.action("doc-periodo", (d) => { docF.periodo = d.v; render(); });

  // Contexto compartilhado com as telas em src/views/*.js
  function montarContexto() {
    window.FarolIDE.ctx = {
      get state() { return state; },
      get dataRef() { return dataReferencia; },
      get selectedCursoId() { return selectedCursoId; },
      get selectedUnidadeId() { return selectedUnidadeId; },
      isAdmin, user: () => currentUser, render, refreshUnidades,
      formatBRL, formatDateBR, getModulosFiltrados, getCursosFiltrados,
      corCurso, iniciais, isPast, unidadeDoModulo,
      editModulo, editCurso, editDocente,
      AlertEngine, CONSTANTS, Store, Editor
    };
  }

  document.addEventListener("DOMContentLoaded", init);
})();