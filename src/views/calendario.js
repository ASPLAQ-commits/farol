/* ==========================================================================
   Cronograma — Mapeamento de Módulos Presenciais e EAD
   Calendário mensal + Agenda, com datas expansíveis (detalhes do professor,
   contato, unidade, coordenação, documentos).
   ========================================================================== */
(function () {
  const { Views, Util } = window.FarolIDE;
  const { esc } = Util;
  const C = () => window.FarolIDE.ctx;

  const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  const DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
  const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const pad = (n) => String(n).padStart(2, "0");

  const cal = { y: null, m: null, mode: "cal", sel: null, open: new Set(), agendaOpen: new Set(), agendaLimit: 25, showPast: false };

  function iniciar() {
    if (cal.y === null) {
      const [y, m] = C().dataRef.split("-").map(Number);
      cal.y = y; cal.m = m - 1;
    }
  }

  const parseISO = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
  const dataLonga = (iso) => {
    const d = parseISO(iso);
    return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()].toLowerCase()} de ${d.getFullYear()}`;
  };

  function porData(mods) {
    const map = {};
    mods.forEach((m) => { (map[m.dataInicio] = map[m.dataInicio] || []).push(m); });
    return map;
  }

  /* ---------- cartão de módulo (expansível) ---------- */
  function cartaoModulo(m) {
    const c = C();
    const curso = c.state.cursos.find((x) => x.id === m.cursoId);
    const uId = c.unidadeDoModulo(m);
    const und = uId ? c.Store.unidadePorId(uId) : null;
    const passado = c.isPast(m);
    const an = c.AlertEngine.analisarComplianceModulo(m, c.dataRef);
    const aberto = cal.open.has(m.id);
    const admin = c.isAdmin();
    const aviso = c.AlertEngine.validarCalendario(m);

    const docs = c.CONSTANTS.DOCUMENTOS_OBRIGATORIOS.map((d) =>
      `<span class="doc-pill ${m.docs[d.key] ? "checked" : ""} ${admin ? "" : "readonly"}" ${admin ? `data-toggle-doc="${esc(m.id)}:${d.key}"` : ""}>${esc(d.label)}</span>`
    ).join("");

    const farol = passado
      ? `<span class="badge badge-neutral">Realizada</span>`
      : `<span class="badge badge-${an.semaforo}"><span class="dot ${an.semaforo}"></span>${an.docsEntreguesCount}/${an.totalDocs} docs</span>`;

    const corpo = !aberto ? "" : `
      <div class="mod-body">
        <div class="mod-grid">
          <div>
            <h5>Professor</h5>
            <p><strong>${esc(m.professor)}</strong></p>
            <p class="muted">${esc(m.titulacao || "—")} • ${esc(m.cargaHoraria || 0)}h</p>
          </div>
          <div>
            <h5>Contato</h5>
            <p>${m.telefone ? esc(m.telefone) : '<span class="muted">Telefone não informado</span>'}</p>
            <p>${m.email ? `<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>` : '<span class="muted">E-mail não informado</span>'}</p>
          </div>
          <div>
            <h5>Curso</h5>
            <p><strong>${esc(curso ? curso.nome : m.cursoId)}</strong></p>
            <p class="muted">Coord.: ${esc(curso && curso.coordenador ? curso.coordenador : "a definir")}</p>
          </div>
          <div>
            <h5>Unidade / Local</h5>
            <p><strong>${und ? esc(und.nome) + "/" + esc(und.uf) : "Sem unidade definida"}</strong></p>
            <p class="muted">${esc(m.local || "Local não informado")}</p>
            ${und ? `<p class="muted">Coord. local: ${esc(und.coordenadorNome || "a definir")}</p>` : ""}
          </div>
          <div>
            <h5>Tipo de aula</h5>
            <p>${m.modalidade === "EAD" ? "Ensino a distância" : m.aulaPratica ? "Presencial — aula prática" : "Presencial — aula teórica"}</p>
            <p class="muted">${passado ? "Aula já realizada" : `${an.marcoAlerta} • faltam ${an.diasRestantes} dia(s)`}</p>
          </div>
        </div>
        <h5 class="mod-docs-title">Documentos obrigatórios ${admin ? '<small>(clique para marcar o recebimento)</small>' : ""}</h5>
        <div class="doc-grid">${docs}</div>
        <div class="mod-actions">
          ${passado ? "" : `<button class="btn btn-cyan btn-sm" data-notify="${esc(m.id)}">Notificar professor</button>`}
          ${admin ? `<button class="btn btn-outline btn-sm" data-act="mod-edit" data-id="${esc(m.id)}">Editar módulo</button>` : ""}
        </div>
      </div>`;

    return `
      <article class="mod-card ${aberto ? "open" : ""} ${passado ? "past" : ""}" style="--c:${c.corCurso(m.cursoId)}">
        <header class="mod-head" data-act="cal-open" data-id="${esc(m.id)}" tabindex="0" role="button" aria-expanded="${aberto}">
          <span class="mod-chip">${esc(m.cursoId)}</span>
          <div class="mod-main">
            <strong>${esc(m.disciplina)}</strong>
            <small>${esc(m.professor)} • ${esc(m.titulacao || "")}</small>
          </div>
          <div class="mod-tags">
            <span class="badge ${m.modalidade === "Presencial" ? "badge-info" : "badge-neutral"}">${esc(m.modalidade)}</span>
            ${und ? `<span class="badge badge-neutral">${esc(und.nome)}</span>` : ""}
            ${aviso ? `<span class="badge badge-amarelo" title="${esc(aviso)}">${esc(aviso)}</span>` : ""}
            ${farol}
          </div>
          <span class="chev">${aberto ? "▲" : "▼"}</span>
        </header>
        ${corpo}
      </article>`;
  }

  /* ---------- calendário mensal ---------- */
  function gradeMes(mods) {
    const c = C();
    const mapa = porData(mods);
    const primeiro = new Date(cal.y, cal.m, 1);
    const total = new Date(cal.y, cal.m + 1, 0).getDate();
    const vazios = primeiro.getDay();
    let cells = "";
    for (let i = 0; i < vazios; i++) cells += `<div class="cal-day empty"></div>`;
    for (let d = 1; d <= total; d++) {
      const iso = `${cal.y}-${pad(cal.m + 1)}-${pad(d)}`;
      const lista = mapa[iso] || [];
      const dow = new Date(cal.y, cal.m, d).getDay();
      const grupos = {};
      lista.forEach((m) => { grupos[m.cursoId] = (grupos[m.cursoId] || 0) + 1; });
      const ids = Object.keys(grupos);
      const chips = ids.slice(0, 3).map((id) =>
        `<span class="cal-chip" style="--c:${c.corCurso(id)}" title="${esc(id)}">${esc(id)}${grupos[id] > 1 ? " ×" + grupos[id] : ""}</span>`).join("");
      const mais = ids.length > 3 ? `<span class="cal-more">+${ids.length - 3} cursos</span>` : "";
      const alerta = lista.some((m) => c.AlertEngine.validarCalendario(m));
      const cls = [
        "cal-day",
        lista.length ? "has" : "",
        dow === 0 || dow === 6 ? "weekend" : "",
        iso === c.dataRef ? "today" : "",
        iso < c.dataRef ? "past" : "",
        cal.sel === iso ? "sel" : ""
      ].join(" ");
      cells += `<button type="button" class="${cls}" data-act="cal-sel" data-d="${iso}" ${lista.length ? "" : "tabindex=\"-1\""} aria-label="${d} de ${MESES[cal.m]}: ${lista.length} módulo(s)">
        <span class="cal-num">${d}${alerta ? '<i class="cal-warn" title="Presencial fora de sábado/domingo">!</i>' : ""}</span>
        ${lista.length ? `<span class="cal-count">${lista.length}</span>` : ""}
        <span class="cal-chips">${chips}${mais}</span>
      </button>`;
    }
    return `
      <div class="cal-head-row">${DIAS_CURTOS.map((d, i) => `<div class="${i === 0 || i === 6 ? "weekend" : ""}">${d}</div>`).join("")}</div>
      <div class="cal-grid">${cells}</div>`;
  }

  function painelDia(mods) {
    if (!cal.sel) return `<div class="empty-state small"><p>Selecione um dia com módulos no calendário para ver os detalhes dos professores.</p></div>`;
    const lista = mods.filter((m) => m.dataInicio === cal.sel).sort((a, b) => a.cursoId.localeCompare(b.cursoId));
    return `
      <div class="day-panel">
        <div class="day-title"><h4>${dataLonga(cal.sel)}</h4><span class="badge badge-info">${lista.length} módulo(s)</span></div>
        ${lista.length ? lista.map(cartaoModulo).join("") : `<div class="empty-state small"><p>Nenhum módulo neste dia.</p>${C().isAdmin() ? `<button class="btn btn-cyan btn-sm" data-act="mod-new" data-d="${cal.sel}">+ Novo módulo neste dia</button>` : ""}</div>`}
      </div>`;
  }

  /* ---------- agenda (lista de datas expansíveis) ---------- */
  function agenda(mods) {
    const c = C();
    const mapa = porData(mods);
    let datas = Object.keys(mapa).sort();
    if (!cal.showPast) datas = datas.filter((d) => d >= c.dataRef);
    else datas = datas.reverse();
    if (!datas.length) return `<div class="empty-state"><p>${cal.showPast ? "Nenhum módulo cadastrado." : "Nenhum módulo futuro para os filtros atuais."}</p></div>`;
    const visiveis = datas.slice(0, cal.agendaLimit);
    return `
      <div class="agenda">
        ${visiveis.map((iso) => {
          const lista = mapa[iso];
          const aberto = cal.agendaOpen.has(iso);
          const cursos = [...new Set(lista.map((m) => m.cursoId))];
          return `
          <section class="agenda-item ${aberto ? "open" : ""}">
            <header data-act="agenda-toggle" data-d="${iso}" tabindex="0" role="button" aria-expanded="${aberto}">
              <div class="agenda-date"><strong>${parseISO(iso).getDate()}</strong><span>${MESES[parseISO(iso).getMonth()].slice(0, 3)}</span></div>
              <div class="agenda-info"><strong>${dataLonga(iso)}</strong>
                <div>${cursos.slice(0, 5).map((id) => `<span class="cal-chip" style="--c:${c.corCurso(id)}">${esc(id)}</span>`).join("")}${cursos.length > 5 ? `<span class="cal-more">+${cursos.length - 5}</span>` : ""}</div>
              </div>
              <span class="badge badge-info">${lista.length} módulo(s)</span>
              <span class="chev">${aberto ? "▲" : "▼"}</span>
            </header>
            ${aberto ? `<div class="agenda-body">${lista.map(cartaoModulo).join("")}</div>` : ""}
          </section>`;
        }).join("")}
      </div>
      ${datas.length > visiveis.length ? `<div class="center"><button class="btn btn-outline" data-act="agenda-more">Mostrar mais datas (${datas.length - visiveis.length})</button></div>` : ""}`;
  }

  function render() {
    iniciar();
    const c = C();
    const mods = c.getModulosFiltrados();
    const nPres = mods.filter((m) => m.modalidade === "Presencial").length;
    const limite = new Date(parseISO(c.dataRef).getTime() + 30 * 86400000);
    const lim = `${limite.getFullYear()}-${pad(limite.getMonth() + 1)}-${pad(limite.getDate())}`;
    const prox30 = mods.filter((m) => m.dataInicio >= c.dataRef && m.dataInicio <= lim).length;
    const admin = c.isAdmin();

    return `
      <div class="kpi-grid">
        <div class="kpi-card navy"><div class="kpi-label">Presenciais</div><div class="kpi-value">${nPres}</div></div>
        <div class="kpi-card"><div class="kpi-label">EAD</div><div class="kpi-value">${mods.length - nPres}</div></div>
        <div class="kpi-card"><div class="kpi-label">Próximos 30 dias</div><div class="kpi-value">${prox30}</div><div class="kpi-sub">a partir de ${c.formatDateBR(c.dataRef)}</div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3>Cronograma — Mapeamento de Módulos Presenciais e EAD</h3>
            <small>Horário presencial padrão: sábado e domingo (8h–12h / 13h–18h). Clique em um dia para expandir os detalhes.</small>
          </div>
          <div class="toolbar">
            <div class="seg-tabs" role="tablist">
              <button class="${cal.mode === "cal" ? "active" : ""}" data-act="cal-mode" data-v="cal">Calendário</button>
              <button class="${cal.mode === "agenda" ? "active" : ""}" data-act="cal-mode" data-v="agenda">Agenda</button>
            </div>
            ${admin ? `<button class="btn btn-cyan btn-sm" data-act="mod-new" data-d="${cal.sel || ""}">+ Novo módulo</button>` : ""}
          </div>
        </div>

        ${cal.mode === "cal" ? `
          <div class="cal-nav">
            <button class="btn btn-outline btn-sm" data-act="cal-prev" aria-label="Mês anterior">‹</button>
            <h4>${MESES[cal.m]} de ${cal.y}</h4>
            <button class="btn btn-outline btn-sm" data-act="cal-next" aria-label="Próximo mês">›</button>
            <button class="btn btn-outline btn-sm" data-act="cal-today">Hoje</button>
          </div>
          ${gradeMes(mods)}
          ${painelDia(mods)}
        ` : `
          <div class="toolbar-line">
            <label class="check-row"><input type="checkbox" data-change="cal-past" ${cal.showPast ? "checked" : ""}/> <span>Mostrar também datas passadas</span></label>
          </div>
          ${agenda(mods)}
        `}
      </div>`;
  }

  Views.register("cronograma", {
    title: () => ["Cronograma de Aulas — Mapeamento Presencial e EAD", "Calendário e agenda de módulos por data, com professor, unidade, coordenação e documentos"],
    render
  });

  Views.action("cal-prev", () => { cal.m--; if (cal.m < 0) { cal.m = 11; cal.y--; } C().render(); });
  Views.action("cal-next", () => { cal.m++; if (cal.m > 11) { cal.m = 0; cal.y++; } C().render(); });
  Views.action("cal-today", () => { const [y, m] = C().dataRef.split("-").map(Number); cal.y = y; cal.m = m - 1; cal.sel = C().dataRef; C().render(); });
  Views.action("cal-mode", (d) => { cal.mode = d.v; C().render(); });
  Views.action("cal-sel", (d) => { cal.sel = cal.sel === d.d ? null : d.d; C().render(); });
  Views.action("cal-open", (d) => { cal.open.has(d.id) ? cal.open.delete(d.id) : cal.open.add(d.id); C().render(); });
  Views.action("agenda-toggle", (d) => { cal.agendaOpen.has(d.d) ? cal.agendaOpen.delete(d.d) : cal.agendaOpen.add(d.d); C().render(); });
  Views.action("agenda-more", () => { cal.agendaLimit += 25; C().render(); });
  Views.action("mod-new", (d) => { if (C().isAdmin()) C().editModulo(null, d.d ? { dataInicio: d.d } : {}); });
  Views.action("mod-edit", (d) => {
    if (!C().isAdmin()) return;
    const m = C().state.modulos.find((x) => x.id === d.id);
    if (m) C().editModulo(m);
  });

  // a lista "agenda" tem checkbox com data-change
  Views.action("cal-past", (d, el) => { cal.showPast = el.checked; cal.agendaLimit = 25; C().render(); });

  // teclado: Enter/Espaço abrem cabeçalhos expansíveis
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-act='cal-open'],[data-act='agenda-toggle']")) {
      e.preventDefault();
      e.target.click();
    }
  });
})();
