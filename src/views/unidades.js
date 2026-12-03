/* ==========================================================================
   Unidades (Recife, Fortaleza, Salvador, Petrolina, São Luís + novas)
   Coordenador local, professores e módulos por unidade.
   ========================================================================== */
(function () {
  const { Views, Util, Store } = window.FarolIDE;
  const { esc } = Util;
  const C = () => window.FarolIDE.ctx;

  let sel = null; // id da unidade (ou "__none")

  function dadosUnidade(uId) {
    const c = C();
    const mods = c.getModulosFiltrados({ ignoreUnidade: true }).filter((m) => (c.unidadeDoModulo(m) || "__none") === uId);
    const profs = {};
    mods.forEach((m) => {
      const p = (profs[m.professor] = profs[m.professor] || { nome: m.professor, titulacao: m.titulacao, telefone: m.telefone, email: m.email, fotoUrl: m.fotoUrl, mods: [] });
      p.mods.push(m);
    });
    const futuros = mods.filter((m) => !c.isPast(m)).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
    return { mods, profs: Object.values(profs), futuros, cursos: [...new Set(mods.map((m) => m.cursoId))] };
  }

  function cartaoUnidade(u) {
    const c = C();
    const d = dadosUnidade(u.id);
    const prox = d.futuros[0];
    const coord = u.coordenadorNome;
    return `
      <article class="unit-card ${sel === u.id ? "sel" : ""} ${u.ativa === false ? "inactive" : ""}" data-act="unit-sel" data-id="${esc(u.id)}" tabindex="0" role="button">
        <div class="unit-top">
          <div class="unit-pin" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg></div>
          <div><h4>${esc(u.nome)}</h4><small>${esc(u.uf)}${u.endereco ? " • " + esc(u.endereco) : ""}</small></div>
          ${u.ativa === false ? '<span class="badge badge-neutral">Inativa</span>' : ""}
        </div>
        <div class="unit-coord">
          <small>Coordenador(a) local</small>
          <strong class="${coord ? "" : "muted"}">${coord ? esc(coord) : "A definir"}</strong>
        </div>
        <div class="unit-stats">
          <div><strong>${d.mods.length}</strong><small>módulos</small></div>
          <div><strong>${d.profs.length}</strong><small>professores</small></div>
          <div><strong>${d.cursos.length}</strong><small>cursos</small></div>
        </div>
        <div class="unit-foot">${prox ? `Próxima aula: <strong>${c.formatDateBR(prox.dataInicio)}</strong>` : '<span class="muted">Sem aulas futuras cadastradas</span>'}</div>
      </article>`;
  }

  function detalhe() {
    const c = C();
    const admin = c.isAdmin();
    const semUnidade = sel === "__none";
    const u = semUnidade ? { id: "__none", nome: "Sem unidade definida", uf: "", coordenadorNome: "" } : Store.unidadePorId(sel);
    if (!u) return "";
    const d = dadosUnidade(u.id);

    const coord = semUnidade ? "" : `
      <div class="coord-box">
        <div class="avatar">${esc(c.iniciais(u.coordenadorNome || u.nome))}</div>
        <div>
          <small>Coordenador(a) local — ${esc(u.nome)}</small>
          <strong>${u.coordenadorNome ? esc(u.coordenadorNome) : "A definir"}</strong>
          <div class="muted">${u.coordenadorTelefone ? esc(u.coordenadorTelefone) : ""}${u.coordenadorTelefone && u.coordenadorEmail ? " • " : ""}${u.coordenadorEmail ? `<a href="mailto:${esc(u.coordenadorEmail)}">${esc(u.coordenadorEmail)}</a>` : ""}</div>
        </div>
        ${admin ? `<button class="btn btn-outline btn-sm" data-act="unit-edit" data-id="${esc(u.id)}">Editar unidade</button>` : ""}
      </div>`;

    const vazio = !d.mods.length ? `
      <div class="empty-state">
        <div class="empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div>
        <h4>${semUnidade ? "Nenhum módulo sem unidade" : `Ainda não há dados da unidade ${esc(u.nome)}`}</h4>
        <p>${semUnidade ? "Todos os módulos estão associados a uma unidade." : "Os módulos e professores aparecerão aqui assim que forem cadastrados."}</p>
        ${admin && !semUnidade ? `<button class="btn btn-cyan" data-act="unit-mod-new" data-id="${esc(u.id)}">+ Cadastrar primeiro módulo desta unidade</button>` : ""}
      </div>` : "";

    const tabProf = !d.profs.length ? "" : `
      <h4 class="sub-title">Professores da unidade (${d.profs.length})</h4>
      <div class="table-wrap"><table>
        <thead><tr><th>Professor</th><th>Titulação</th><th>Módulos</th><th>Próxima aula</th><th>Contato</th></tr></thead>
        <tbody>${d.profs.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((p) => {
          const prox = p.mods.filter((m) => !c.isPast(m)).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio))[0];
          return `<tr>
            <td><div class="cell-person"><div class="avatar sm">${p.fotoUrl ? `<img src="${esc(p.fotoUrl)}" alt="" />` : esc(c.iniciais(p.nome))}</div><strong>${esc(p.nome)}</strong></div></td>
            <td>${esc(p.titulacao || "—")}</td>
            <td>${p.mods.length}</td>
            <td>${prox ? c.formatDateBR(prox.dataInicio) : '<span class="muted">—</span>'}</td>
            <td>${p.telefone ? esc(p.telefone) : ""}${p.telefone && p.email ? "<br>" : ""}${p.email ? `<small>${esc(p.email)}</small>` : ""}${!p.telefone && !p.email ? '<span class="muted">—</span>' : ""}</td>
          </tr>`;
        }).join("")}</tbody></table></div>`;

    const tabMod = !d.futuros.length ? "" : `
      <h4 class="sub-title">Próximos módulos (${d.futuros.length})</h4>
      <div class="table-wrap"><table>
        <thead><tr><th>Data</th><th>Curso / Disciplina</th><th>Professor</th><th>Modalidade</th>${admin ? "<th></th>" : ""}</tr></thead>
        <tbody>${d.futuros.slice(0, 30).map((m) => `<tr>
          <td><strong>${c.formatDateBR(m.dataInicio)}</strong></td>
          <td><strong>${esc(m.disciplina)}</strong><br><small>${esc(m.cursoId)}</small></td>
          <td>${esc(m.professor)}</td>
          <td><span class="badge ${m.modalidade === "Presencial" ? "badge-info" : "badge-neutral"}">${esc(m.modalidade)}</span></td>
          ${admin ? `<td><button class="btn btn-outline btn-sm" data-act="mod-edit" data-id="${esc(m.id)}">Editar</button></td>` : ""}
        </tr>`).join("")}</tbody></table></div>
      ${d.futuros.length > 30 ? `<small>Mostrando os 30 primeiros. Use o Cronograma para ver todos.</small>` : ""}`;

    return `
      <div class="card">
        <div class="card-header"><h3>${esc(u.nome)}${u.uf ? "/" + esc(u.uf) : ""}</h3>
          <div class="toolbar">
            ${admin && !semUnidade ? `<button class="btn btn-cyan btn-sm" data-act="unit-mod-new" data-id="${esc(u.id)}">+ Novo módulo</button>` : ""}
            <button class="btn btn-outline btn-sm" data-act="unit-sel" data-id="${esc(u.id)}">Fechar</button>
          </div>
        </div>
        ${coord}
        ${vazio}${tabProf}${tabMod}
      </div>`;
  }

  function render() {
    const c = C();
    const admin = c.isAdmin();
    const unidades = Store.list("unidades");
    const semU = dadosUnidade("__none");
    const totalMods = unidades.reduce((t, u) => t + dadosUnidade(u.id).mods.length, 0);
    return `
      <div class="kpi-grid">
        <div class="kpi-card navy"><div class="kpi-label">Unidades</div><div class="kpi-value">${unidades.filter((u) => u.ativa !== false).length}</div><div class="kpi-sub">ativas de ${unidades.length} cadastradas</div></div>
        <div class="kpi-card"><div class="kpi-label">Módulos em unidades</div><div class="kpi-value">${totalMods}</div></div>
        <div class="kpi-card"><div class="kpi-label">Sem unidade definida</div><div class="kpi-value">${semU.mods.length}</div><div class="kpi-sub">EAD ou ainda não classificados</div></div>
      </div>
      <div class="card">
        <div class="card-header">
          <div><h3>Unidades da Faculdade IDE</h3><small>Clique em uma unidade para ver coordenador local, professores e próximos módulos.</small></div>
          ${admin ? `<button class="btn btn-cyan" data-act="unit-new">+ Nova unidade</button>` : ""}
        </div>
        <div class="unit-grid">
          ${unidades.map(cartaoUnidade).join("")}
          ${semU.mods.length ? `
          <article class="unit-card dashed ${sel === "__none" ? "sel" : ""}" data-act="unit-sel" data-id="__none" tabindex="0" role="button">
            <div class="unit-top"><div class="unit-pin" aria-hidden="true">?</div><div><h4>Sem unidade definida</h4><small>EAD / a classificar</small></div></div>
            <div class="unit-stats"><div><strong>${semU.mods.length}</strong><small>módulos</small></div><div><strong>${semU.profs.length}</strong><small>professores</small></div><div><strong>${semU.cursos.length}</strong><small>cursos</small></div></div>
            ${admin ? '<div class="unit-foot muted">Defina a unidade editando o módulo.</div>' : ""}
          </article>` : ""}
        </div>
      </div>
      ${sel ? detalhe() : ""}`;
  }

  function editarUnidade(u) {
    const c = C();
    const novo = !u;
    Editor().open({
      title: novo ? "Nova unidade" : `Editar unidade — ${u.nome}`,
      fields: [
        { key: "nome", label: "Nome da unidade", required: true },
        { key: "uf", label: "UF", required: true, placeholder: "PE" },
        { key: "endereco", label: "Endereço / identificação", full: true, placeholder: "Ex.: Sede Pina" },
        { key: "aliases", label: "Palavras de identificação", full: true, help: "Separadas por vírgula. Se o campo \"Local\" de um módulo contiver uma delas, o módulo é associado a esta unidade automaticamente." },
        { key: "coordenadorNome", label: "Coordenador(a) local" },
        { key: "coordenadorTelefone", label: "Telefone do coordenador", type: "tel" },
        { key: "coordenadorEmail", label: "E-mail do coordenador", type: "email", full: true },
        { key: "ativa", label: "Unidade ativa", type: "checkbox" }
      ],
      values: novo ? { ativa: true } : u,
      onSave: (v) => {
        if (!v.nome) return "Informe o nome da unidade.";
        const dup = Store.list("unidades").find((x) => x.id !== (u && u.id) && Store.norm(x.nome) === Store.norm(v.nome));
        if (dup) return "Já existe uma unidade com esse nome.";
        if (!v.aliases) v.aliases = Store.norm(v.nome);
        const saved = Store.upsert("unidades", Object.assign({}, u || {}, v));
        sel = saved.id;
        c.refreshUnidades();
      },
      onDelete: novo ? null : () => {
        if (dadosUnidade(u.id).mods.length) return "Esta unidade tem módulos. Reatribua ou exclua os módulos antes de remover a unidade.";
        Store.remove("unidades", u.id);
        sel = null;
        c.refreshUnidades();
      },
      confirmDelete: "Excluir esta unidade?"
    });
  }

  const Editor = () => window.FarolIDE.Editor;

  Views.register("unidades", {
    title: () => ["Unidades", "Recife, Fortaleza, Salvador, Petrolina, São Luís e novas unidades — coordenação local, professores e módulos"],
    render
  });

  Views.action("unit-sel", (d) => { sel = sel === d.id ? null : d.id; C().render(); });
  Views.action("unit-new", () => { if (C().isAdmin()) editarUnidade(null); });
  Views.action("unit-edit", (d) => { if (C().isAdmin()) editarUnidade(Store.unidadePorId(d.id)); });
  Views.action("unit-mod-new", (d) => { if (C().isAdmin()) C().editModulo(null, { unidadeId: d.id }); });

  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".unit-card")) { e.preventDefault(); e.target.click(); }
  });
})();
