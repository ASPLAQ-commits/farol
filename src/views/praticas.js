/* ==========================================================================
   Práticas em Serviços — professores de prática, instituições de saúde,
   turmas que concluíram as disciplinas teóricas e aptidão dos alunos.
   ========================================================================== */
(function () {
  const { Views, Util, Store, Editor } = window.FarolIDE;
  const { esc } = Util;
  const C = () => window.FarolIDE.ctx;

  const TIPOS = ["Hospital", "Maternidade", "UBS / USF", "UPA / Pronto atendimento", "Clínica", "Laboratório", "Banco de leite humano", "Outro"];
  const CONVENIOS = ["Vigente", "Em negociação", "Vencido", "Sem convênio"];
  const st = { tab: "turmas" };

  const nomeUnidade = (id) => { const u = Store.unidadePorId(id); return u ? u.nome : "—"; };
  const nomeInst = (id) => { const i = Store.list("instituicoes").find((x) => x.id === id); return i ? i.nome : "—"; };

  /* Turmas = curso + unidade. "Apta" = todas as disciplinas teóricas já ocorreram até a data base. */
  function turmas() {
    const c = C();
    const grupos = {};
    c.getModulosFiltrados().forEach((m) => {
      const uId = c.unidadeDoModulo(m) || "";
      const k = m.cursoId + "|" + uId;
      const g = (grupos[k] = grupos[k] || { cursoId: m.cursoId, unidadeId: uId, mods: [] });
      g.mods.push(m);
    });
    return Object.values(grupos).map((g) => {
      const teor = g.mods.filter((m) => !m.aulaPratica);
      g.totalTeor = teor.length;
      g.concl = teor.filter((m) => c.isPast(m)).length;
      g.pct = g.totalTeor ? Math.round((g.concl / g.totalTeor) * 100) : 0;
      g.apta = g.totalTeor > 0 && g.concl === g.totalTeor;
      const fut = teor.filter((m) => !c.isPast(m)).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
      const ult = teor.length ? teor.map((m) => m.dataInicio).sort().slice(-1)[0] : null;
      g.previsao = fut.length ? fut[fut.length - 1].dataInicio : ult;
      return g;
    }).sort((a, b) => Number(b.apta) - Number(a.apta) || b.pct - a.pct);
  }

  const turmaApta = (cursoId, unidadeId, lista) =>
    lista.some((t) => t.cursoId === cursoId && t.apta && (!unidadeId || !t.unidadeId || t.unidadeId === unidadeId));

  /* ---------- formulários ---------- */
  function editarInstituicao(i) {
    const novo = !i;
    Editor.open({
      title: novo ? "Nova instituição de saúde" : `Editar — ${i.nome}`,
      fields: [
        { key: "nome", label: "Nome da instituição", required: true, full: true },
        { key: "tipo", label: "Tipo", type: "select", options: TIPOS },
        { key: "convenio", label: "Convênio / termo de campo", type: "select", options: CONVENIOS },
        { key: "cidade", label: "Cidade" },
        { key: "unidadeId", label: "Unidade IDE atendida", type: "select", options: [{ value: "", label: "— Selecione —" }].concat(Store.list("unidades").map((u) => ({ value: u.id, label: u.nome }))) },
        { key: "contato", label: "Responsável / preceptoria" },
        { key: "telefone", label: "Telefone", type: "tel" },
        { key: "email", label: "E-mail", type: "email" },
        { key: "vagas", label: "Vagas de campo", type: "number", min: 0 },
        { key: "observacoes", label: "Observações", type: "textarea", full: true }
      ],
      values: novo ? { tipo: TIPOS[0], convenio: "Em negociação" } : i,
      onSave: (v) => { if (!v.nome) return "Informe o nome."; Store.upsert("instituicoes", Object.assign({}, i || {}, v)); C().render(); },
      onDelete: novo ? null : () => { Store.remove("instituicoes", i.id); C().render(); }
    });
  }

  function editarProf(p) {
    const novo = !p;
    const c = C();
    Editor.open({
      title: novo ? "Novo professor de prática" : `Editar — ${p.nome}`,
      fields: [
        { key: "nome", label: "Nome completo", required: true, full: true },
        { key: "titulacao", label: "Titulação", type: "select", options: ["Doutor", "Mestre", "Especialista"] },
        { key: "registro", label: "Registro profissional", placeholder: "COREN / CRM / CREFITO…" },
        { key: "instituicaoId", label: "Instituição de saúde", type: "select", options: [{ value: "", label: "— Selecione —" }].concat(Store.list("instituicoes").map((i) => ({ value: i.id, label: i.nome }))) },
        { key: "cursoId", label: "Curso", type: "select", options: [{ value: "", label: "— Selecione —" }].concat(c.state.cursos.map((x) => ({ value: x.id, label: `${x.id} — ${x.nome}` }))) },
        { key: "unidadeId", label: "Unidade", type: "select", options: [{ value: "", label: "— Selecione —" }].concat(Store.list("unidades").map((u) => ({ value: u.id, label: u.nome }))) },
        { key: "telefone", label: "Telefone", type: "tel" },
        { key: "email", label: "E-mail", type: "email", full: true }
      ],
      values: novo ? { titulacao: "Especialista" } : p,
      onSave: (v) => { if (!v.nome) return "Informe o nome."; Store.upsert("profsPratica", Object.assign({}, p || {}, v)); C().render(); },
      onDelete: novo ? null : () => { Store.remove("profsPratica", p.id); C().render(); }
    });
  }

  /* ---------- abas ---------- */
  function abaTurmas(ts) {
    const c = C();
    if (!ts.length) return `<div class="empty-state"><p>Nenhum módulo cadastrado para os filtros atuais.</p></div>`;
    return `<div class="table-wrap"><table>
      <thead><tr><th>Turma (curso / unidade)</th><th>Teóricas concluídas</th><th>Progresso</th><th>Última aula teórica</th><th>Situação</th></tr></thead>
      <tbody>${ts.map((t) => {
        const curso = c.state.cursos.find((x) => x.id === t.cursoId);
        return `<tr>
          <td><strong>${esc(t.cursoId)}</strong><br><small>${esc(curso ? curso.nome : "")}${t.unidadeId ? " • " + esc(nomeUnidade(t.unidadeId)) : ""}</small></td>
          <td>${t.concl} de ${t.totalTeor}</td>
          <td style="min-width:150px"><div class="progress-track"><div class="progress-fill" style="width:${t.pct}%"></div></div><small>${t.pct}%</small></td>
          <td>${t.previsao ? c.formatDateBR(t.previsao) : "—"}</td>
          <td><span class="badge ${t.apta ? "badge-verde" : "badge-neutral"}">${t.apta ? "Apta para a prática" : t.totalTeor ? "Em andamento" : "Sem disciplinas teóricas"}</span></td>
        </tr>`;
      }).join("")}</tbody></table></div>
      <small class="note">Calculado pelas datas dos módulos: a turma fica apta quando todas as disciplinas teóricas têm data anterior à data base (${c.formatDateBR(c.dataRef)}).</small>`;
  }

  function abaInstituicoes() {
    const admin = C().isAdmin();
    const lista = Store.list("instituicoes");
    if (!lista.length) return `<div class="empty-state"><div class="empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div><h4>Nenhuma instituição cadastrada</h4><p>Cadastre hospitais, maternidades, UBS e demais campos de prática.</p>${admin ? '<button class="btn btn-cyan" data-act="ins-new">+ Nova instituição</button>' : ""}</div>`;
    return `<div class="table-wrap"><table>
      <thead><tr><th>Instituição</th><th>Tipo</th><th>Unidade</th><th>Convênio</th><th>Vagas</th><th>Contato</th>${admin ? "<th></th>" : ""}</tr></thead>
      <tbody>${lista.map((i) => `<tr>
        <td><strong>${esc(i.nome)}</strong><br><small>${esc(i.cidade || "")}</small></td>
        <td>${esc(i.tipo || "—")}</td><td>${esc(nomeUnidade(i.unidadeId))}</td>
        <td><span class="badge ${i.convenio === "Vigente" ? "badge-verde" : i.convenio === "Vencido" ? "badge-vermelho" : "badge-neutral"}">${esc(i.convenio || "—")}</span></td>
        <td>${i.vagas ?? "—"}</td>
        <td>${esc(i.contato || "")}${i.contato && (i.telefone || i.email) ? "<br>" : ""}<small>${esc(i.telefone || i.email || "")}</small></td>
        ${admin ? `<td><button class="btn btn-outline btn-sm" data-act="ins-edit" data-id="${esc(i.id)}">Editar</button></td>` : ""}
      </tr>`).join("")}</tbody></table></div>`;
  }

  function abaProfs() {
    const c = C();
    const admin = c.isAdmin();
    const lista = Store.list("profsPratica");
    const derivados = {};
    c.getModulosFiltrados().filter((m) => m.aulaPratica).forEach((m) => {
      const d = (derivados[m.professor] = derivados[m.professor] || { nome: m.professor, titulacao: m.titulacao, mods: 0 });
      d.mods++;
    });
    const deriv = Object.values(derivados).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    const tabela = lista.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Professor de prática</th><th>Registro</th><th>Instituição</th><th>Curso</th><th>Unidade</th><th>Contato</th>${admin ? "<th></th>" : ""}</tr></thead>
      <tbody>${lista.map((p) => `<tr>
        <td><strong>${esc(p.nome)}</strong><br><small>${esc(p.titulacao || "")}</small></td>
        <td>${esc(p.registro || "—")}</td><td>${esc(nomeInst(p.instituicaoId))}</td><td>${esc(p.cursoId || "—")}</td><td>${esc(nomeUnidade(p.unidadeId))}</td>
        <td>${esc(p.telefone || "")}${p.telefone && p.email ? "<br>" : ""}<small>${esc(p.email || "")}</small></td>
        ${admin ? `<td><button class="btn btn-outline btn-sm" data-act="pp-edit" data-id="${esc(p.id)}">Editar</button></td>` : ""}
      </tr>`).join("")}</tbody></table></div>`
      : `<div class="empty-state"><div class="empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div><h4>Nenhum professor de prática cadastrado</h4><p>Cadastre os preceptores/professores responsáveis pela prática em serviços.</p>${admin ? '<button class="btn btn-cyan" data-act="pp-new">+ Novo professor de prática</button>' : ""}</div>`;

    return `${tabela}
      ${deriv.length ? `<h4 class="sub-title">Docentes com aulas práticas no cronograma (${deriv.length})</h4>
      <div class="chips-wrap">${deriv.map((d) => `<span class="badge badge-neutral" title="${esc(d.titulacao || "")}">${esc(d.nome)} • ${d.mods}</span>`).join("")}</div>` : ""}`;
  }

  function abaAptidao(ts) {
    const c = C();
    const admin = c.isAdmin();
    const alunos = Store.list("alunos");
    if (!alunos.length) return `<div class="empty-state"><div class="empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div><h4>Aguardando os dados dos alunos</h4><p>A aptidão de cada aluno para a prática em serviços aparecerá aqui quando a lista de alunos for cadastrada.</p></div>`;
    return `<div class="table-wrap"><table>
      <thead><tr><th>Aluno</th><th>Curso</th><th>Unidade</th><th>Turma apta?</th><th>Aptidão do aluno</th>${admin ? "<th></th>" : ""}</tr></thead>
      <tbody>${alunos.slice().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((a) => {
        const apta = a.cursoId ? turmaApta(a.cursoId, a.unidadeId, ts) : false;
        return `<tr>
          <td><strong>${esc(a.nome)}</strong></td><td>${esc(a.cursoId || "—")}</td><td>${esc(nomeUnidade(a.unidadeId))}</td>
          <td><span class="badge ${apta ? "badge-verde" : "badge-neutral"}">${apta ? "Sim" : "Ainda não"}</span></td>
          <td><span class="badge ${a.aptidao === "Apto" ? "badge-verde" : a.aptidao === "Não apto" ? "badge-vermelho" : a.aptidao === "Pendente" ? "badge-amarelo" : "badge-neutral"}">${esc(a.aptidao || "Não avaliado")}</span></td>
          ${admin ? `<td><button class="btn btn-outline btn-sm" data-act="alu-edit" data-id="${esc(a.id)}">Avaliar</button></td>` : ""}
        </tr>`;
      }).join("")}</tbody></table></div>`;
  }

  function render() {
    const c = C();
    const admin = c.isAdmin();
    const ts = turmas();
    const alunos = Store.list("alunos");
    const abas = [["turmas", "Turmas aptas"], ["inst", "Instituições de saúde"], ["profs", "Professores de prática"], ["aptidao", "Aptidão dos alunos"]];
    const corpo = st.tab === "turmas" ? abaTurmas(ts) : st.tab === "inst" ? abaInstituicoes() : st.tab === "profs" ? abaProfs() : abaAptidao(ts);
    const btnNovo = admin && st.tab === "inst" && Store.list("instituicoes").length ? '<button class="btn btn-cyan btn-sm" data-act="ins-new">+ Nova instituição</button>'
      : admin && st.tab === "profs" && Store.list("profsPratica").length ? '<button class="btn btn-cyan btn-sm" data-act="pp-new">+ Novo professor</button>' : "";

    return `
      <div class="kpi-grid">
        <div class="kpi-card navy"><div class="kpi-label">Turmas aptas</div><div class="kpi-value">${ts.filter((t) => t.apta).length}</div><div class="kpi-sub">de ${ts.length} turmas</div></div>
        <div class="kpi-card"><div class="kpi-label">Instituições de saúde</div><div class="kpi-value">${Store.list("instituicoes").length}</div><div class="kpi-sub">${Store.list("instituicoes").filter((i) => i.convenio === "Vigente").length} com convênio vigente</div></div>
        <div class="kpi-card"><div class="kpi-label">Professores de prática</div><div class="kpi-value">${Store.list("profsPratica").length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Alunos aptos</div><div class="kpi-value">${alunos.filter((a) => a.aptidao === "Apto").length}</div><div class="kpi-sub">de ${alunos.length} alunos</div></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h3>Práticas em Serviços</h3>
          <div class="toolbar">
            <div class="seg-tabs">${abas.map(([k, l]) => `<button class="${st.tab === k ? "active" : ""}" data-act="pr-tab" data-v="${k}">${l}</button>`).join("")}</div>
            ${btnNovo}
          </div>
        </div>
        ${corpo}
      </div>`;
  }

  Views.register("praticas", {
    title: () => ["Práticas em Serviços", "Professores de prática, instituições de saúde, turmas que concluíram a teoria e aptidão dos alunos"],
    render
  });

  Views.action("pr-tab", (d) => { st.tab = d.v; C().render(); });
  Views.action("ins-new", () => { if (C().isAdmin()) editarInstituicao(null); });
  Views.action("ins-edit", (d) => { if (C().isAdmin()) editarInstituicao(Store.list("instituicoes").find((x) => x.id === d.id)); });
  Views.action("pp-new", () => { if (C().isAdmin()) editarProf(null); });
  Views.action("pp-edit", (d) => { if (C().isAdmin()) editarProf(Store.list("profsPratica").find((x) => x.id === d.id)); });
})();
