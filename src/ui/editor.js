/* ==========================================================================
   Editor genérico (modal de formulário montado a partir de um "schema")
   + utilitários de texto seguro (esc / limpar).
   ========================================================================== */
window.FarolIDE = window.FarolIDE || {};

window.FarolIDE.Util = (function () {
  const esc = (v) =>
    String(v === undefined || v === null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  // Texto digitado por usuários: remove marcações e aspas que quebrariam o HTML.
  const limpar = (s) => String(s || "").replace(/[<>]/g, "").replace(/"/g, "'").trim();

  // Reduz uma imagem para um quadrado pequeno (JPEG em data URL) — usado em fotos de docentes locais.
  function imagemParaDataUrl(file, lado = 200) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) return reject(new Error("Selecione um arquivo de imagem válido."));
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = c.height = lado;
        const min = Math.min(img.width, img.height);
        c.getContext("2d").drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, lado, lado);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não foi possível ler a imagem.")); };
      img.src = url;
    });
  }

  return { esc, limpar, imagemParaDataUrl };
})();

window.FarolIDE.Editor = (function () {
  const { esc, limpar } = window.FarolIDE.Util;
  let el = null;
  let current = null;

  function ensureModal() {
    if (el) return el;
    el = document.createElement("div");
    el.className = "modal-backdrop hidden";
    el.id = "editModal";
    el.innerHTML = `
      <div class="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="editTitle">
        <div class="modal-header">
          <h3 id="editTitle"></h3>
          <button type="button" class="modal-close" data-edit-close aria-label="Fechar">&times;</button>
        </div>
        <form class="modal-body" id="editForm" novalidate>
          <p class="edit-sub" id="editSub"></p>
          <div class="edit-grid" id="editFields"></div>
          <div class="edit-error" id="editError" role="alert"></div>
          <div class="modal-footer edit-footer">
            <button type="button" class="btn btn-outline btn-danger-outline" id="editDelete" hidden>Excluir</button>
            <span class="spacer"></span>
            <button type="button" class="btn btn-outline" data-edit-close>Cancelar</button>
            <button type="submit" class="btn btn-primary" id="editSave">Salvar</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(el);

    el.addEventListener("click", (e) => {
      if (e.target === el || e.target.closest("[data-edit-close]")) close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !el.classList.contains("hidden")) close();
    });
    el.querySelector("#editForm").addEventListener("submit", onSubmit);
    el.querySelector("#editDelete").addEventListener("click", onDelete);
    return el;
  }

  function fieldHtml(f, value) {
    const id = "ef_" + f.key;
    const req = f.required ? "required" : "";
    const dis = f.disabled ? "disabled" : "";
    const span = f.full || f.type === "textarea" ? " full" : "";
    let input;
    switch (f.type) {
      case "textarea":
        input = `<textarea id="${id}" rows="3" ${req} ${dis} placeholder="${esc(f.placeholder || "")}">${esc(value)}</textarea>`;
        break;
      case "select":
        input = `<select id="${id}" ${req} ${dis}>${(f.options || [])
          .map((o) => {
            const ov = typeof o === "object" ? o.value : o;
            const ol = typeof o === "object" ? o.label : o;
            return `<option value="${esc(ov)}" ${String(value) === String(ov) ? "selected" : ""}>${esc(ol)}</option>`;
          }).join("")}</select>`;
        break;
      case "checkbox":
        return `<div class="form-group${span} check"><label class="check-row"><input type="checkbox" id="${id}" ${value ? "checked" : ""} ${dis} /> <span>${esc(f.label)}</span></label>${f.help ? `<small>${esc(f.help)}</small>` : ""}</div>`;
      default: {
        const t = ["number", "date", "email", "password", "tel", "url"].includes(f.type) ? f.type : "text";
        const extra = t === "number" ? `step="${f.step || "any"}" ${f.min !== undefined ? `min="${f.min}"` : ""}` : "";
        input = `<input type="${t}" id="${id}" value="${t === "password" ? "" : esc(value)}" ${extra} ${req} ${dis} placeholder="${esc(f.placeholder || "")}" ${t === "password" ? 'autocomplete="new-password"' : ""} />`;
      }
    }
    return `<div class="form-group${span}"><label for="${id}">${esc(f.label)}${f.required ? " *" : ""}</label>${input}${f.help ? `<small>${esc(f.help)}</small>` : ""}</div>`;
  }

  function open(cfg) {
    ensureModal();
    current = cfg;
    const values = cfg.values || {};
    el.querySelector("#editTitle").textContent = cfg.title || "Editar";
    el.querySelector("#editSub").textContent = cfg.subtitle || "";
    el.querySelector("#editSub").hidden = !cfg.subtitle;
    el.querySelector("#editFields").innerHTML = cfg.fields
      .map((f) => fieldHtml(f, values[f.key] === undefined ? (f.default ?? "") : values[f.key]))
      .join("");
    el.querySelector("#editError").textContent = "";
    el.querySelector("#editSave").textContent = cfg.saveLabel || "Salvar";
    const del = el.querySelector("#editDelete");
    del.hidden = !cfg.onDelete;
    del.textContent = cfg.deleteLabel || "Excluir";
    el.classList.remove("hidden");
    const first = el.querySelector("#editFields input:not([disabled]), #editFields select:not([disabled])");
    if (first) first.focus();
  }

  function close() {
    if (el) el.classList.add("hidden");
    current = null;
  }

  function collect() {
    const out = {};
    current.fields.forEach((f) => {
      const node = el.querySelector("#ef_" + f.key);
      if (!node) return;
      if (f.type === "checkbox") out[f.key] = node.checked;
      else if (f.type === "number") out[f.key] = node.value === "" ? null : parseFloat(node.value);
      else if (f.type === "password") out[f.key] = node.value;
      else out[f.key] = limpar(node.value);
    });
    return out;
  }

  async function onSubmit(e) {
    e.preventDefault();
    const form = el.querySelector("#editForm");
    const erro = el.querySelector("#editError");
    erro.textContent = "";
    if (!form.reportValidity()) return;
    const btn = el.querySelector("#editSave");
    btn.disabled = true;
    try {
      const msg = await current.onSave(collect());
      if (typeof msg === "string" && msg) { erro.textContent = msg; }
      else close();
    } catch (err) {
      erro.textContent = err.message || String(err);
    } finally {
      btn.disabled = false;
    }
  }

  async function onDelete() {
    if (!current || !current.onDelete) return;
    if (!confirm(current.confirmDelete || "Excluir este registro? Esta ação não pode ser desfeita.")) return;
    try {
      const msg = await current.onDelete();
      if (typeof msg === "string" && msg) el.querySelector("#editError").textContent = msg;
      else close();
    } catch (err) {
      el.querySelector("#editError").textContent = err.message || String(err);
    }
  }

  return { open, close };
})();

/* ---------- registro de telas e ações (delegação de eventos) ---------- */
window.FarolIDE.Views = (function () {
  const views = {};
  const actions = {};
  return {
    views,
    actions,
    register(name, def) { views[name] = def; },
    action(name, fn) { actions[name] = fn; }
  };
})();
