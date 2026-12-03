/* ==========================================================================
   Alunos — cadastro (aguardando dados): cadastro manual e importação CSV
   ========================================================================== */
(function () {
  const { Views, Util, Store, Editor } = window.FarolIDE;
  const { esc, limpar } = Util;
  const C = () => window.FarolIDE.ctx;

  const SITUACOES = ["Ativo", "Concluinte", "Trancado", "Desistente"];
  const APTIDOES = ["Não avaliado", "Apto", "Pendente", "Não apto"];
  const f = { q: "", curso: "", unidade: "", situacao: "" };

  const nomeCurso = (id) => { const c = C().state.cursos.find((x) => x.id === id); return c ? c.nome : id || "—"; };
  const nomeUnidade = (id) => { const u = Store.unidadePorId(id); return u ? u.nome : "—"; };

  function campos() {
    const c = C();
    return [
      { key: "nome", label: "Nome completo", required: true, full: true },
      { key: "matricula", label: "Matrícula" },
      { key: "telefone", label: "Telefone", type: "tel" },
      { key: "email", label: "E-mail", type: "email", full: true },
      { key: "cursoId", label: "Curso", type: "select", options: [{ value: "", label: "— Selecione —" }].concat(c.state.cursos.map((x) => ({ value: x.id, label: `${x.id} — ${x.nome}` }))) },
      { key: "unidadeId", label: "Unidade", type: "select", options: [{ value: "", label: "— Selecione —" }].concat(Store.list("unidades").map((u) => ({ value: u.id, label: `${u.nome}/${u.uf}` }))) },
      { key: "turma", label: "Turma", help: "Ex.: T4. Usada na previsão de repasse às coordenações." },
      { key: "situacao", label: "Situação", type: "select", options: SITUACOES },
      { key: "aptidao", label: "Aptidão para a prática em serviços", type: "select", options: APTIDOES },
      { key: "observacoes", label: "Observações", type: "textarea", full: true }
    ];
  }

  function editar(a) {
    const novo = !a;
    Editor.open({
      title: novo ? "Novo aluno" : `Editar aluno — ${a.nome}`,
      fields: campos(),
      values: novo ? { situacao: "Ativo", aptidao: "Não avaliado" } : a,
      onSave: (v) => {
        if (!v.nome) return "Informe o nome do aluno.";
        Store.upsert("alunos", Object.assign({}, a || {}, v));
        C().render();
      },
      onDelete: novo ? null : () => { Store.remove("alunos", a.id); C().render(); },
      confirmDelete: "Excluir este aluno?"
    });
  }

  /* ---------- CSV ---------- */
  function parseCSV(texto) {
    const linhas = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
    if (!linhas.length) return [];
    const sep = (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ";" : ",";
    const parseLinha = (l) => {
      const out = []; let cur = ""; let q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"') q = true;
        else if (ch === sep) { out.push(cur); cur = ""; }
        else cur += ch;
      }
      out.push(cur);
      return out.map((s) => s.trim());
    };
    const cab = parseLinha(linhas[0]).map((h) => Store.norm(h));
    return linhas.slice(1).map((l) => {
      const cols = parseLinha(l);
      const o = {};
      cab.forEach((h, i) => { o[h] = cols[i] || ""; });
      return o;
    });
  }

  function importar(texto) {
    const c = C();
    const linhas = parseCSV(texto);
    let ok = 0, ign = 0;
    linhas.forEach((r) => {
      const nome = limpar(r.nome);
      if (!nome) { ign++; return; }
      const cursoTxt = Store.norm(r.curso);
      const curso = c.state.cursos.find((x) => Store.norm(x.id) === cursoTxt || Store.norm(x.nome) === cursoTxt);
      const und = Store.list("unidades").find((u) => Store.norm(u.nome) === Store.norm(r.unidade));
      const sit = SITUACOES.find((s) => Store.norm(s) === Store.norm(r.situacao)) || "Ativo";
      const apt = APTIDOES.find((s) => Store.norm(s) === Store.norm(r.aptidao)) || "Não avaliado";
      Store.upsert("alunos", {
        nome, matricula: limpar(r.matricula), email: limpar(r.email), telefone: limpar(r.telefone),
        cursoId: curso ? curso.id : "", unidadeId: und ? und.id : "", turma: limpar(r.turma), situacao: sit, aptidao: apt, observacoes: ""
      });
      ok++;
    });
    alert(`Importação concluída: ${ok} aluno(s) importado(s)${ign ? `, ${ign} linha(s) ignorada(s) (sem nome)` : ""}.`);
    c.render();
  }

  function baixarModelo() {
    const csv = "nome;matricula;email;telefone;curso;unidade;turma;situacao;aptidao\nMaria da Silva;2026001;maria@email.com;(81) 99999-0000;MBA-GSS;Recife;T4;Ativo;Não avaliado\n";
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "modelo-alunos.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function render() {
    const c = C();
    const admin = c.isAdmin();
    const todos = Store.list("alunos");
    const q = f.q.trim().toLowerCase();
    const lista = todos.filter((a) =>
      (!q || a.nome.toLowerCase().includes(q) || (a.matricula || "").toLowerCase().includes(q)) &&
      (!f.curso || a.cursoId === f.curso) && (!f.unidade || a.unidadeId === f.unidade) && (!f.situacao || a.situacao === f.situacao)
    ).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    const acoes = admin ? `
      <button class="btn btn-cyan btn-sm" data-act="alu-new">+ Novo aluno</button>
      <button class="btn btn-outline btn-sm" data-act="alu-import">Importar CSV</button>
      <button class="btn btn-outline btn-sm" data-act="alu-modelo">Modelo CSV</button>
      <input type="file" id="aluCsv" accept=".csv,text/csv" hidden data-change="alu-csv" />` : "";

    if (!todos.length) {
      return `
        <div class="card">
          <div class="card-header"><h3>Alunos</h3><div class="toolbar">${acoes}</div></div>
          <div class="empty-state">
            <div class="empty-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div>
            <h4>Aguardando os dados dos alunos</h4>
            <p>Esta área está pronta para receber os alunos por curso e unidade. Assim que a lista chegar, ${admin ? "use <strong>Importar CSV</strong> (baixe o modelo) ou <strong>Novo aluno</strong>." : "a coordenação fará o cadastro."}</p>
          </div>
        </div>`;
    }

    const cnt = (k, v) => todos.filter((a) => a[k] === v).length;
    return `
      <div class="kpi-grid">
        <div class="kpi-card navy"><div class="kpi-label">Alunos cadastrados</div><div class="kpi-value">${todos.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Ativos</div><div class="kpi-value">${cnt("situacao", "Ativo")}</div></div>
        <div class="kpi-card"><div class="kpi-label">Concluintes</div><div class="kpi-value">${cnt("situacao", "Concluinte")}</div></div>
        <div class="kpi-card"><div class="kpi-label">Aptos para a prática</div><div class="kpi-value">${cnt("aptidao", "Apto")}</div></div>
      </div>
      <div class="card">
        <div class="card-header"><h3>Alunos (${lista.length}${lista.length !== todos.length ? " de " + todos.length : ""})</h3><div class="toolbar">${acoes}</div></div>
        <div class="filter-bar">
          <input id="aluBusca" type="text" placeholder="Buscar por nome ou matrícula" value="${esc(f.q)}" data-input="alu-q" />
          <select data-change="alu-f" data-k="curso"><option value="">Todos os cursos</option>${c.state.cursos.map((x) => `<option value="${esc(x.id)}" ${f.curso === x.id ? "selected" : ""}>${esc(x.id)}</option>`).join("")}</select>
          <select data-change="alu-f" data-k="unidade"><option value="">Todas as unidades</option>${Store.list("unidades").map((u) => `<option value="${esc(u.id)}" ${f.unidade === u.id ? "selected" : ""}>${esc(u.nome)}</option>`).join("")}</select>
          <select data-change="alu-f" data-k="situacao"><option value="">Todas as situações</option>${SITUACOES.map((s) => `<option ${f.situacao === s ? "selected" : ""}>${s}</option>`).join("")}</select>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Aluno</th><th>Matrícula</th><th>Curso</th><th>Unidade</th><th>Turma</th><th>Situação</th><th>Aptidão prática</th><th>Contato</th>${admin ? "<th></th>" : ""}</tr></thead>
          <tbody>${lista.map((a) => `<tr>
            <td><strong>${esc(a.nome)}</strong></td>
            <td>${esc(a.matricula || "—")}</td>
            <td>${esc(nomeCurso(a.cursoId))}</td>
            <td>${esc(nomeUnidade(a.unidadeId))}</td>
            <td>${esc(a.turma || "—")}</td>
            <td><span class="badge badge-neutral">${esc(a.situacao || "—")}</span></td>
            <td><span class="badge ${a.aptidao === "Apto" ? "badge-verde" : a.aptidao === "Não apto" ? "badge-vermelho" : a.aptidao === "Pendente" ? "badge-amarelo" : "badge-neutral"}">${esc(a.aptidao || "Não avaliado")}</span></td>
            <td>${a.telefone ? esc(a.telefone) : ""}${a.telefone && a.email ? "<br>" : ""}${a.email ? `<small>${esc(a.email)}</small>` : ""}</td>
            ${admin ? `<td><button class="btn btn-outline btn-sm" data-act="alu-edit" data-id="${esc(a.id)}">Editar</button></td>` : ""}
          </tr>`).join("") || `<tr><td colspan="9" class="center muted">Nenhum aluno com esses filtros.</td></tr>`}</tbody>
        </table></div>
      </div>`;
  }

  Views.register("alunos", {
    title: () => ["Alunos", "Cadastro de alunos por curso e unidade, situação acadêmica e aptidão para a prática em serviços"],
    render
  });

  Views.action("alu-new", () => { if (C().isAdmin()) editar(null); });
  Views.action("alu-edit", (d) => { if (C().isAdmin()) editar(Store.list("alunos").find((a) => a.id === d.id)); });
  Views.action("alu-import", () => { const i = document.getElementById("aluCsv"); if (i) i.click(); });
  Views.action("alu-modelo", baixarModelo);
  Views.action("alu-csv", (d, el) => {
    const file = el.files && el.files[0];
    if (!file || !C().isAdmin()) return;
    const r = new FileReader();
    r.onload = () => importar(String(r.result));
    r.readAsText(file, "utf-8");
  });
  Views.action("alu-q", (d, el) => { f.q = el.value; C().render(); });
  Views.action("alu-f", (d, el) => { f[d.k] = el.value; C().render(); });

  window.FarolIDE.Alunos = { SITUACOES, APTIDOES };
})();
