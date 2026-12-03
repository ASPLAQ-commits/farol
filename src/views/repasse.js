/* ==========================================================================
   Repasse às Coordenações — previsão de valor por turma, conforme a
   quantidade de alunos (tabela de faixas). Somente no modo administrativo.
   ========================================================================== */
(function () {
  const { Views, Util, Store, Editor } = window.FarolIDE;
  const { esc } = Util;
  const C = () => window.FarolIDE.ctx;

  // Tabela de referência (planilha "MBA - Gestão em Saúde - T4"). Valores editáveis pelo admin.
  const FAIXAS_PADRAO = [
    { min: 0, max: 14, valor: 500 }, { min: 15, max: 19, valor: 1000 }, { min: 20, max: 24, valor: 1500 },
    { min: 25, max: 29, valor: 2000 }, { min: 30, max: 34, valor: 2500 }, { min: 35, max: 39, valor: 3000 },
    { min: 40, max: 44, valor: 3500 }, { min: 45, max: 49, valor: 4000 }
  ];
  const faixas = () => {
    const v = Store.getConfig("repasseFaixas", null);
    return FAIXAS_PADRAO.map((f, i) => Object.assign({}, f, v && Number(v[i]) >= 0 && v[i] !== "" && v[i] !== null ? { valor: Number(v[i]) } : {}));
  };
  const rotulo = (f, i, arr) => (i === 0 ? `até ${f.max} alunos` : `de ${f.min} a ${f.max} alunos`);
  const brl = (n) => C().formatBRL(n);

  function faixaDe(n) {
    const fs = faixas();
    if (n <= 0) return { f: null, i: -1, acima: false };
    const i = fs.findIndex((f) => n >= f.min && n <= f.max);
    if (i >= 0) return { f: fs[i], i, acima: false };
    return { f: fs[fs.length - 1], i: fs.length - 1, acima: true }; // acima da última faixa: mantém o teto
  }

  const chave = (cursoId, unidadeId, turma) => [cursoId || "", unidadeId || "", Store.norm(turma)].join("|");

  /* Turmas = cadastradas manualmente + as que surgem dos alunos (curso + unidade + turma) */
  function turmas() {
    const c = C();
    const cursosOk = new Set(c.getCursosFiltrados().map((x) => x.id));
    const uSel = c.selectedUnidadeId;
    const mapa = {};
    Store.list("turmas").forEach((t) => { mapa[chave(t.cursoId, t.unidadeId, t.nome)] = Object.assign({ cadastrada: true, matriculados: 0 }, t); });
    Store.list("alunos").forEach((a) => {
      if (!a.turma || a.situacao === "Desistente") return;
      const k = chave(a.cursoId, a.unidadeId, a.turma);
      const t = (mapa[k] = mapa[k] || { cadastrada: false, cursoId: a.cursoId, unidadeId: a.unidadeId, nome: a.turma, alunosPrevistos: 0, matriculados: 0 });
      t.matriculados++;
    });
    return Object.values(mapa)
      .filter((t) => cursosOk.has(t.cursoId) && (uSel === "TODAS" || (uSel === "__none" ? !t.unidadeId : t.unidadeId === uSel)))
      .map((t) => {
        t.n = t.matriculados > 0 ? t.matriculados : Number(t.alunosPrevistos) || 0;
        t.fonte = t.matriculados > 0 ? "Matriculados" : t.n > 0 ? "Previsto" : "—";
        const r = faixaDe(t.n);
        t.faixa = r.f; t.faixaIdx = r.i; t.acima = r.acima;
        t.valor = r.f ? r.f.valor : 0;
        const fs = faixas();
        const prox = r.i >= 0 && r.i < fs.length - 1 ? fs[r.i + 1] : r.i < 0 ? fs[0] : null;
        t.faltam = prox ? prox.min - t.n : 0;
        t.ganho = prox ? prox.valor - t.valor : 0;
        return t;
      })
      .sort((a, b) => b.valor - a.valor || String(a.cursoId).localeCompare(String(b.cursoId)));
  }

  function resumo() {
    const ts = turmas().filter((t) => t.n > 0);
    return { total: ts.reduce((s, t) => s + t.valor, 0), turmas: ts.length, alunos: ts.reduce((s, t) => s + t.n, 0) };
  }

  function kpiHtml() {
    const r = resumo();
    return `<div class="kpi-card navy"><div class="kpi-label">Repasse previsto às coordenações</div><div class="kpi-value">${brl(r.total)}</div><div class="kpi-sub">${r.turmas} turma(s) • ${r.alunos} aluno(s)</div></div>`;
  }

  const nomeCurso = (id) => { const x = C().state.cursos.find((k) => k.id === id); return x ? x.nome : id || "—"; };
  const nomeUnid = (id) => { const u = Store.unidadePorId(id); return u ? u.nome : "—"; };

  function editarTurma(t) {
    if (!C().isAdmin()) return;
    const novo = !t || !t.cadastrada;
    const c = C();
    Editor.open({
      title: novo ? "Nova turma" : `Editar turma — ${t.nome}`,
      subtitle: "Informe os alunos previstos enquanto os dados dos alunos não chegam. Quando houver alunos cadastrados com esta turma, a contagem passa a ser automática.",
      fields: [
        { key: "cursoId", label: "Curso", type: "select", required: true, full: true, options: c.state.cursos.map((x) => ({ value: x.id, label: `${x.id} — ${x.nome}` })) },
        { key: "unidadeId", label: "Unidade", type: "select", options: [{ value: "", label: "— Sem unidade —" }].concat(Store.list("unidades").map((u) => ({ value: u.id, label: u.nome }))) },
        { key: "nome", label: "Turma", required: true, help: "Ex.: T4" },
        { key: "alunosPrevistos", label: "Alunos previstos", type: "number", min: 0 }
      ],
      values: t ? Object.assign({}, t) : { cursoId: c.state.cursos[0] ? c.state.cursos[0].id : "", alunosPrevistos: 0 },
      onSave: (v) => {
        if (!v.cursoId || !v.nome) return "Informe curso e turma.";
        const dup = Store.list("turmas").find((x) => x.id !== (t && t.id) && chave(x.cursoId, x.unidadeId, x.nome) === chave(v.cursoId, v.unidadeId, v.nome));
        if (dup) return "Já existe uma turma com esse curso, unidade e nome.";
        Store.upsert("turmas", { id: t && t.cadastrada ? t.id : undefined, cursoId: v.cursoId, unidadeId: v.unidadeId || "", nome: v.nome, alunosPrevistos: Number(v.alunosPrevistos) || 0 });
        c.render();
      },
      onDelete: t && t.cadastrada ? () => { Store.remove("turmas", t.id); c.render(); } : null,
      confirmDelete: "Excluir esta turma?"
    });
  }

  function editarFaixas() {
    if (!C().isAdmin()) return;
    const fs = faixas();
    const values = {};
    fs.forEach((f, i) => { values["f" + i] = f.valor; });
    Editor.open({
      title: "Tabela de valores por quantidade de alunos",
      subtitle: "Valor de repasse para cada faixa. As faixas de alunos seguem a planilha original (5 em 5).",
      fields: fs.map((f, i) => ({ key: "f" + i, label: `R$ — ${rotulo(f, i)}`, type: "number", min: 0, step: "0.01" })),
      values,
      onSave: (v) => {
        Store.setConfig("repasseFaixas", fs.map((f, i) => (v["f" + i] === null || v["f" + i] === "" || v["f" + i] === undefined ? f.valor : Number(v["f" + i]))));
        C().render();
      },
      onDelete: () => { Store.setConfig("repasseFaixas", null); C().render(); },
      deleteLabel: "Restaurar tabela original",
      confirmDelete: "Restaurar os valores da planilha original?"
    });
  }

  function render() {
    const c = C();
    if (!c.isAdmin()) return `<div class="card"><div class="empty-state"><h4>Área restrita ao modo administrativo</h4></div></div>`;
    const ts = turmas();
    const r = resumo();
    const fs = faixas();
    const emUso = {};
    ts.forEach((t) => { if (t.faixaIdx >= 0) emUso[t.faixaIdx] = (emUso[t.faixaIdx] || 0) + 1; });
    const media = r.turmas ? Math.round(r.alunos / r.turmas) : 0;
    const maxVal = fs[fs.length - 1].valor || 1;

    return `
      <div class="kpi-grid">
        <div class="kpi-card navy"><div class="kpi-label">Repasse previsto (total)</div><div class="kpi-value">${brl(r.total)}</div><div class="kpi-sub">soma das turmas com alunos informados</div></div>
        <div class="kpi-card"><div class="kpi-label">Turmas contabilizadas</div><div class="kpi-value">${r.turmas}</div><div class="kpi-sub">${ts.length - r.turmas} sem alunos informados</div></div>
        <div class="kpi-card"><div class="kpi-label">Alunos considerados</div><div class="kpi-value">${r.alunos}</div><div class="kpi-sub">média de ${media} por turma</div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div><h3>Previsão de repasse por turma</h3><small>Atualiza conforme as turmas se formam: alunos cadastrados com a turma têm prioridade; sem eles, vale a previsão informada. Respeita os filtros de curso e unidade.</small></div>
          <button class="btn btn-cyan btn-sm" data-act="trm-new">+ Nova turma</button>
        </div>
        ${ts.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Curso</th><th>Unidade</th><th>Turma</th><th>Alunos</th><th>Faixa</th><th>Repasse previsto</th><th>Próxima faixa</th><th></th></tr></thead>
          <tbody>${ts.map((t) => `<tr>
            <td><strong>${esc(t.cursoId)}</strong><br><small>${esc(nomeCurso(t.cursoId))}</small></td>
            <td>${esc(nomeUnid(t.unidadeId))}</td>
            <td>${esc(t.nome)}</td>
            <td><strong>${t.n}</strong> <span class="badge ${t.fonte === "Matriculados" ? "badge-verde" : "badge-neutral"}">${t.fonte}</span></td>
            <td>${t.faixa ? esc(rotulo(t.faixa, t.faixaIdx)) + (t.acima ? '<br><small>acima da tabela: mantida a última faixa</small>' : "") : '<span class="muted">—</span>'}</td>
            <td style="min-width:150px"><strong>${t.faixa ? brl(t.valor) : "—"}</strong>${t.faixa ? `<div class="progress-track" style="margin:6px 0 0"><div class="progress-fill" style="width:${Math.round((t.valor / maxVal) * 100)}%"></div></div>` : ""}</td>
            <td>${t.faixa && t.faltam > 0 ? `faltam <strong>${t.faltam}</strong> aluno(s) para <strong>+${brl(t.ganho)}</strong>` : t.faixa ? '<span class="muted">Faixa máxima</span>' : t.faltam > 0 ? `faltam <strong>${t.faltam}</strong> para a 1ª faixa` : ""}</td>
            <td><button class="btn btn-outline btn-sm" data-act="trm-edit" data-k="${esc(chave(t.cursoId, t.unidadeId, t.nome))}">Editar</button></td>
          </tr>`).join("")}</tbody></table></div>`
        : `<div class="empty-state"><h4>Nenhuma turma ainda</h4><p>Cadastre uma turma com a quantidade de alunos prevista ou informe a turma ao cadastrar os alunos. O valor aparece aqui automaticamente.</p><button class="btn btn-cyan" data-act="trm-new">+ Nova turma</button></div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <div><h3>Tabela de referência</h3><small>Valor de repasse por quantidade de alunos na turma.</small></div>
          <button class="btn btn-outline btn-sm" data-act="faixas-edit">Editar valores</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Valor (R$)</th><th>Quantidade de alunos</th><th>Turmas nesta faixa</th></tr></thead>
          <tbody>${fs.map((f, i) => `<tr class="${emUso[i] ? "faixa-uso" : ""}"><td><strong>${brl(f.valor)}</strong></td><td>${esc(rotulo(f, i)).replace(/^./, (x) => x.toUpperCase())}</td><td>${emUso[i] || '<span class="muted">—</span>'}</td></tr>`).join("")}</tbody>
        </table></div>
        <small class="note">A tabela veio da planilha do MBA Gestão em Saúde (T4) e foi aplicada a todas as turmas. Acima de 49 alunos mantém-se o valor da última faixa; confirme a regra com a coordenação.</small>
      </div>`;
  }

  Views.register("repasse", {
    admin: true,
    title: () => ["Repasse às Coordenações", "Previsão do valor por turma, conforme a quantidade de alunos"],
    render
  });
  Views.action("trm-new", () => editarTurma(null));
  Views.action("trm-edit", (d) => editarTurma(turmas().find((t) => chave(t.cursoId, t.unidadeId, t.nome) === d.k)));
  Views.action("faixas-edit", editarFaixas);

  window.FarolIDE.Repasse = { resumo, kpiHtml };
})();
