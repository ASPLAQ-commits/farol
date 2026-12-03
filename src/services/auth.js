/* ==========================================================================
   Login por usuário (login + senha, um para cada pessoa).

   ATENÇÃO: nesta fase o login roda no navegador (usuários guardados no
   localStorage, senha com PBKDF2 + salt). Isso organiza o acesso e evita
   senha em texto puro, mas NÃO é segurança real: quem tem acesso ao
   navegador/DevTools pode burlar. A autenticação verdadeira entra com a
   migração para PHP (sessão no servidor).
   ========================================================================== */
window.FarolIDE = window.FarolIDE || {};

window.FarolIDE.Auth = (function () {
  const { Store } = window.FarolIDE;
  const SESSION_KEY = "farol_ide_session";
  const PERFIS = { admin: "Administrador", usuario: "Coordenação / Consulta" };

  const bytesToHex = (buf) =>
    [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hexToBytes = (hex) =>
    new Uint8Array((hex.match(/.{1,2}/g) || []).map((h) => parseInt(h, 16)));

  async function hashSenha(senha, saltHex) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("Este navegador/endereço não permite criptografia (use HTTPS ou localhost).");
    }
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: hexToBytes(saltHex), iterations: 150000, hash: "SHA-256" },
      key, 256
    );
    return bytesToHex(bits);
  }

  const novoSalt = () => bytesToHex(crypto.getRandomValues(new Uint8Array(16)));

  const hasUsers = () => Store.list("usuarios").length > 0;
  const findByLogin = (login) =>
    Store.list("usuarios").find((u) => u.login.toLowerCase() === String(login).trim().toLowerCase());

  async function saveUser({ id, nome, login, senha, perfil, unidadeId, ativo }) {
    login = String(login || "").trim();
    if (!nome || !login) throw new Error("Nome e login são obrigatórios.");
    const dup = findByLogin(login);
    if (dup && dup.id !== id) throw new Error("Já existe um usuário com este login.");

    const atual = id ? Store.list("usuarios").find((u) => u.id === id) : null;
    const user = Object.assign({}, atual || {}, {
      id, nome, login, perfil: perfil || "usuario", unidadeId: unidadeId || "", ativo: ativo !== false
    });

    if (senha) {
      if (senha.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres.");
      user.salt = novoSalt();
      user.hash = await hashSenha(senha, user.salt);
    } else if (!atual) {
      throw new Error("Defina uma senha para o novo usuário.");
    }

    // nunca deixar o sistema sem administrador ativo
    const outros = Store.list("usuarios").filter((u) => u.id !== user.id);
    const sobraAdmin = outros.some((u) => u.perfil === "admin" && u.ativo !== false) ||
      (user.perfil === "admin" && user.ativo !== false);
    if (!sobraAdmin) throw new Error("É preciso manter ao menos um administrador ativo.");

    return Store.upsert("usuarios", user);
  }

  function deleteUser(id) {
    const alvo = Store.list("usuarios").find((u) => u.id === id);
    if (!alvo) return;
    const outros = Store.list("usuarios").filter((u) => u.id !== id);
    if (!outros.some((u) => u.perfil === "admin" && u.ativo !== false)) {
      throw new Error("É preciso manter ao menos um administrador ativo.");
    }
    if (current() && current().id === id) throw new Error("Você não pode excluir o próprio usuário.");
    Store.remove("usuarios", id);
  }

  async function verificar(login, senha) {
    const u = findByLogin(login);
    // mesma carga de trabalho mesmo se o usuário não existir (evita revelar quais logins existem)
    const salt = u ? u.salt : "00".repeat(16);
    const h = await hashSenha(senha, salt);
    if (!u || u.ativo === false || h !== u.hash) return null;
    return u;
  }

  const current = () => {
    const id = sessionStorage.getItem(SESSION_KEY);
    return id ? Store.list("usuarios").find((u) => u.id === id && u.ativo !== false) || null : null;
  };

  function logout() {
    sessionStorage.removeItem(SESSION_KEY);
    location.reload();
  }

  /* ---------- tela de login / primeiro acesso ---------- */
  function requireLogin() {
    return new Promise((resolve) => {
      const u = current();
      if (u) { document.body.classList.remove("auth-locked"); return resolve(u); }

      const primeiro = !hasUsers();
      const el = document.createElement("div");
      el.className = "login-screen";
      el.innerHTML = `
        <form class="login-card" id="loginForm" autocomplete="on">
          <div class="login-brand">
            <img src="assets/img/logo-ide.png" alt="Faculdade IDE" />
          </div>
          <h1 class="login-title">Sistema de Gestão Acadêmica</h1>
          <p class="login-sub">${primeiro
            ? "Ainda não há usuários. Crie o administrador do sistema; depois você cadastra os demais em Administração → Usuários."
            : "Use o login e a senha que a coordenação cadastrou para você."}</p>
          ${primeiro ? `<label>Nome completo<input id="lgNome" required autocomplete="name" /></label>` : ""}
          <label>Login<input id="lgLogin" required autocomplete="username" autocapitalize="none" /></label>
          <label>Senha<input id="lgSenha" type="password" required minlength="${primeiro ? 6 : 1}" autocomplete="${primeiro ? "new-password" : "current-password"}" /></label>
          ${primeiro ? `<label>Confirmar senha<input id="lgSenha2" type="password" required minlength="6" autocomplete="new-password" /></label>` : ""}
          <div class="login-error" id="lgErro" role="alert"></div>
          <button class="btn btn-primary login-btn" type="submit">${primeiro ? "Criar administrador e entrar" : "Entrar"}</button>
        </form>`;
      document.body.appendChild(el);
      const $ = (id) => el.querySelector("#" + id);
      $("lgLogin").focus();

      el.querySelector("form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const erro = $("lgErro");
        const btn = el.querySelector("button[type=submit]");
        erro.textContent = "";
        btn.disabled = true;
        try {
          let user;
          if (primeiro) {
            if ($("lgSenha").value !== $("lgSenha2").value) throw new Error("As senhas não conferem.");
            user = await saveUser({
              nome: $("lgNome").value.trim(), login: $("lgLogin").value,
              senha: $("lgSenha").value, perfil: "admin", ativo: true
            });
          } else {
            user = await verificar($("lgLogin").value, $("lgSenha").value);
            if (!user) throw new Error("Login ou senha incorretos.");
          }
          sessionStorage.setItem(SESSION_KEY, user.id);
          document.body.classList.remove("auth-locked");
          el.remove();
          resolve(user);
        } catch (err) {
          erro.textContent = err.message || String(err);
          btn.disabled = false;
        }
      });
    });
  }

  return { PERFIS, requireLogin, current, logout, saveUser, deleteUser };
})();
