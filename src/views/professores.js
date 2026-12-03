/* ==========================================================================
   Professores por Curso — lista de professores de cada curso com detalhes
   ========================================================================== */
(function () {
  const { Views, Util } = window.FarolIDE;
  const { esc } = Util;
  const C = () => window.FarolIDE.ctx;

  const st = { q: "", open: new Set(), soFuturas: false };

  function professoresDoCurso(curso, mods) {
    const c = C();
    const map = {};
    mods.filter((m) => m.cursoId === curso.id).forEach((m) => {
      const p = (map[m.professor] = map[m.professor] || { nome: m.professor, titulacao: m.titulacao, telefone: m.telefone, email: m.email, fotoUrl: m.fotoUrl, mods: [] });
      if (!p.fotoUrl && m.fotoUrl) p.fotoUrl = m.fotoUrl;
      p.mods.push(m);
    });
    return Object.values(map).map((p) => {
      p.futuros = p.mods.filter((m) => !c.isPast(m)).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
      p.ch = p.mods.reduce((t, m) => t + (Number(m.cargaHoraria) || 0), 0);
      p.unidades = [...new Set(p.mods.map((m) => c.unidadeDoModulo(m)).filter(Boolean).map((id) => (c.Store.unidadePorId(id) || {}).nome).filter(Boolean))];
      const ent = p.mods.reduce((t, m) => t + c.CONSTANTS.DOCUMENTOS_OBRIGATORIOS.filter((d) => m.docs[d.key]).length, 0);
      const tot = p.mods.length * c.CONSTANTS.DOCUMENTOS_OBRIGATORIOS.length;
      p.pct = tot ? Math.round((ent / tot) * 100) : 0;
      return p;
    });
  }

  function render() {
    const c = C();
    const mods = c.getModulosFiltrados();
    const q = st.q.trim().toLowerCase();
    const blocos = c.getCursosFiltrados().map((curso) => {
      let profs = professoresDoCurso(curso, mods);
      if (st.soFuturas) profs = profs.filter((p) => p.futuros.length);
      if (q) profs = profs.filter((p) => p.nome.toLowerCase().includes(q) || p.mods.some((m) => m.disciplina.toLowerCase().includes(q)));
      profs.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      return { curso, profs };
    }).filter((b) => b.profs.length || (!q && !st.soFuturas));

    const totalProfs = new Set(blocos.flatMap((b) => b.profs.map((p) => p.nome))).size;

    return `
      <div class="card">
        <div class="card-header">
          <div><h3>Professores por curso</h3><small>${totalProfs} professor(es) em ${blocos.length} curso(s) — respeita os filtros de curso e unidade do topo.</small></div>
          <div class="toolbar">
            <input id="pfBusca" type="text" placeholder="Buscar professor ou disciplina" value="${esc(st.q)}" data-input="pf-q" />
            <label class="check-row"><input type="checkbox" data-change="pf-fut" ${st.soFuturas ? "checked" : ""}/> <span>Só com aulas futuras</span></label>
            <button class="btn btn-outline btn-sm" data-act="pf-expand">Expandir todos</button>
            <button class="btn btn-outline btn-sm" data-act="pf-collapse">Recolher todos</button>
          </div>
        </div>
        ${blocos.map(({ curso, profs }) => {
          const aberto = st.open.has(curso.id) || (q && profs.length > 0);
          return `
          <section class="course-block ${aberto ? "open" : ""}" style="--c:${c.corCurso(curso.id)}">
            <header data-act="pf-toggle" data-id="${esc(curso.id)}" tabindex="0" role="button" aria-expanded="${!!aberto}">
              <span class="mod-chip">${esc(curso.id)}</span>
              <div class="mod-main"><strong>${esc(curso.nome)}</strong><small>Coordenação: ${esc(curso.coordenador || "a definir")}</small></div>
              <span class="badge badge-info">${profs.length} professor(es)</span>
              <span class="chev">${aberto ? "▲" : "▼"}</span>
            </header>
            ${aberto ? (profs.length ? `
            <div class="table-wrap"><table>
              <thead><tr><th>Professor</th><th>Titulação</th><th>Disciplinas</th><th>CH total</th><th>Unidade(s)</th><th>Próxima aula</th><th>Docs</th><th>Contato</th></tr></thead>
              <tbody>${profs.map((p) => `<tr>
                <td><div class="cell-person"><div class="avatar sm">${p.fotoUrl ? `<img src="${esc(p.fotoUrl)}" alt="" />` : esc(c.iniciais(p.nome))}</div><strong>${esc(p.nome)}</strong></div></td>
                <td>${esc(p.titulacao || "—")}</td>
                <td><span class="badge badge-neutral">${p.mods.length}</span> <small>${esc(p.mods.slice(0, 2).map((m) => m.disciplina).join(" • "))}${p.mods.length > 2 ? ` • +${p.mods.length - 2}` : ""}</small></td>
                <td>${p.ch}h</td>
                <td>${p.unidades.length ? esc(p.unidades.join(", ")) : '<span class="muted">—</span>'}</td>
                <td>${p.futuros[0] ? `<strong>${c.formatDateBR(p.futuros[0].dataInicio)}</strong>` : '<span class="muted">Sem aulas futuras</span>'}</td>
                <td><span class="badge ${p.pct === 100 ? "badge-verde" : p.pct >= 50 ? "badge-amarelo" : "badge-vermelho"}">${p.pct}%</span></td>
                <td>${p.telefone ? esc(p.telefone) : ""}${p.telefone && p.email ? "<br>" : ""}${p.email ? `<small>${esc(p.email)}</small>` : ""}${!p.telefone && !p.email ? '<span class="muted">—</span>' : ""}</td>
              </tr>`).join("")}</tbody></table></div>` : `<div class="empty-state small"><p>Nenhum professor encontrado neste curso com os filtros atuais.</p></div>`) : ""}
          </section>`;
        }).join("") || `<div class="empty-state"><p>Nenhum curso encontrado.</p></div>`}
      </div>`;
  }

  Views.register("professores", {
    title: () => ["Professores por Curso", "Lista de professores de cada curso, com titulação, disciplinas, unidade, próxima aula e contato"],
    render
  });

  Views.action("pf-toggle", (d) => { st.open.has(d.id) ? st.open.delete(d.id) : st.open.add(d.id); C().render(); });
  Views.action("pf-expand", () => { C().getCursosFiltrados().forEach((x) => st.open.add(x.id)); C().render(); });
  Views.action("pf-collapse", () => { st.open.clear(); st.q = ""; C().render(); });
  Views.action("pf-q", (d, el) => { st.q = el.value; C().render(); });
  Views.action("pf-fut", (d, el) => { st.soFuturas = el.checked; C().render(); });

  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-act='pf-toggle']")) { e.preventDefault(); e.target.click(); }
  });
})();
