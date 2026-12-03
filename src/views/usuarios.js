/* ==========================================================================
   Administração → Usuários (login e senha para cada pessoa) + backup local
   ========================================================================== */
(function () {
  const { Views, Util, Store, Editor, Auth } = window.FarolIDE;
  const { esc } = Util;
  const C = () => window.FarolIDE.ctx;

  function editar(u) {
    const novo = !u;
    Editor.open({
      title: novo ? "Novo usuário" : `Editar usuário — ${u.nome}`,
      subtitle: "Cada pessoa deve ter o seu próprio login. Administradores veem o financeiro e podem editar todas as seções.",
      fields: [
        { key: "nome", label: "Nome completo", required: true, full: true },
        { key: "login", label: "Login", required: true, help: "Sem espaços. Ex.: maria.silva" },
        { key: "perfil", label: "Perfil", type: "select", options: [{ value: "usuario", label: "Coordenação / Consulta (sem financeiro, sem edição)" }, { value: "admin", label: "Administrador (financeiro + edição)" }] },
        { key: "unidadeId", label: "Restringir à unidade", type: "select", help: "Opcional: o usuário só enxerga os dados dessa unidade (coordenador local).", options: [{ value: "", label: "— Todas as unidades —" }].concat(Store.list("unidades").map((x) => ({ value: x.id, label: x.nome }))) },
        { key: "senha", label: novo ? "Senha" : "Nova senha", type: "password", required: novo, help: novo ? "Mínimo de 6 caracteres." : "Deixe em branco para manter a senha atual." },
        { key: "ativo", label: "Usuário ativo", type: "checkbox" }
      ],
      values: novo ? { perfil: "usuario", ativo: true } : u,
      onSave: async (v) => {
        await Auth.saveUser({ id: u && u.id, nome: v.nome, login: v.login.replace(/\s+/g, ""), senha: v.senha, perfil: v.perfil, unidadeId: v.unidadeId, ativo: v.ativo });
        C().render();
      },
      onDelete: novo ? null : () => { Auth.deleteUser(u.id); C().render(); },
      confirmDelete: "Excluir este usuário?"
    });
  }

  function render() {
    const lista = Store.list("usuarios").slice().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    const eu = C().user();
    return `
      <div class="card">
        <div class="card-header">
          <div><h3>Usuários do sistema</h3><small>Login e senha individuais, com perfil de acesso.</small></div>
          <button class="btn btn-cyan" data-act="usr-new">+ Novo usuário</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Nome</th><th>Login</th><th>Perfil</th><th>Unidade</th><th>Status</th><th></th></tr></thead>
          <tbody>${lista.map((u) => {
            const und = u.unidadeId ? Store.unidadePorId(u.unidadeId) : null;
            return `<tr>
              <td><strong>${esc(u.nome)}</strong>${eu && eu.id === u.id ? ' <span class="badge badge-info">você</span>' : ""}</td>
              <td>${esc(u.login)}</td>
              <td><span class="badge ${u.perfil === "admin" ? "badge-amarelo" : "badge-neutral"}">${esc(Auth.PERFIS[u.perfil] || u.perfil)}</span></td>
              <td>${und ? esc(und.nome) : '<span class="muted">Todas</span>'}</td>
              <td><span class="badge ${u.ativo === false ? "badge-vermelho" : "badge-verde"}">${u.ativo === false ? "Inativo" : "Ativo"}</span></td>
              <td><button class="btn btn-outline btn-sm" data-act="usr-edit" data-id="${esc(u.id)}">Editar</button></td>
            </tr>`;
          }).join("")}</tbody></table></div>
      </div>

      <div class="card">
        <div class="card-header"><div><h3>Backup dos dados locais</h3><small>Unidades, usuários, alunos, instituições e edições ficam guardados neste navegador até a migração para o servidor. Exporte um backup com frequência.</small></div>
          <div class="toolbar">
            <button class="btn btn-outline btn-sm" data-act="bk-export">Exportar backup (JSON)</button>
            <button class="btn btn-outline btn-sm" data-act="bk-import">Restaurar backup</button>
            <input type="file" id="bkFile" accept="application/json,.json" hidden data-change="bk-file" />
          </div>
        </div>
      </div>`;
  }

  Views.register("usuarios", {
    admin: true,
    title: () => ["Administração — Usuários", "Login e senha por pessoa, perfis de acesso e backup dos dados locais"],
    render
  });

  Views.action("usr-new", () => { if (C().isAdmin()) editar(null); });
  Views.action("usr-edit", (d) => { if (C().isAdmin()) editar(Store.list("usuarios").find((x) => x.id === d.id)); });
  Views.action("bk-export", () => {
    if (!C().isAdmin()) return;
    const blob = new Blob([Store.exportAll()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `farol-ide-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  Views.action("bk-import", () => { const i = document.getElementById("bkFile"); if (i) i.click(); });
  Views.action("bk-file", (d, el) => {
    const file = el.files && el.files[0];
    if (!file || !C().isAdmin()) return;
    if (!confirm("Restaurar este backup substitui TODOS os dados locais atuais (inclusive usuários). Continuar?")) { el.value = ""; return; }
    const r = new FileReader();
    r.onload = () => {
      try { Store.importAll(String(r.result)); alert("Backup restaurado. A página será recarregada; entre novamente."); sessionStorage.clear(); location.reload(); }
      catch (e) { alert("Arquivo inválido: " + e.message); }
    };
    r.readAsText(file);
  });
})();
