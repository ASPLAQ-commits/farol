/* ==========================================================================
   Store local (navegador) — camada de dados das funcionalidades novas.
   Guarda: unidades, usuários, instituições, professores de prática, alunos,
   edições (overrides) de cursos/módulos/docentes/documentos e itens criados
   localmente (cursos e módulos novos).

   IMPORTANTE: tudo aqui fica no localStorage DESTE navegador. Na migração
   para PHP + MySQL, esta camada é a que será trocada por chamadas à API
   (fetch). As telas não conhecem o localStorage; só falam com o Store.
   ========================================================================== */
window.FarolIDE = window.FarolIDE || {};

window.FarolIDE.Store = (function () {
  const KEY = "farol_ide_store_v3";

  const norm = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .trim();

  const uid = (prefix) =>
    `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

  function seedUnidades() {
    const base = (id, nome, uf, aliases, endereco = "") => ({
      id, nome, uf, endereco, aliases,
      coordenadorNome: "", coordenadorEmail: "", coordenadorTelefone: "",
      ativa: true
    });
    return [
      base("und_recife", "Recife", "PE", "recife, pina", "Sede Pina"),
      base("und_fortaleza", "Fortaleza", "CE", "fortaleza"),
      base("und_salvador", "Salvador", "BA", "salvador"),
      base("und_petrolina", "Petrolina", "PE", "petrolina"),
      base("und_saoluis", "São Luís", "MA", "sao luis")
    ];
  }

  function defaults() {
    return {
      unidades: seedUnidades(),
      usuarios: [],
      instituicoes: [],
      profsPratica: [],
      alunos: [],
      turmas: [],
      config: {},
      extrasCursos: [],
      extrasModulos: [],
      ovCursos: {},
      ovModulos: {},
      ovDocentes: {},
      ovRepo: {}
    };
  }

  let db = load();

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
      return Object.assign(defaults(), raw);
    } catch (e) {
      console.warn("Store: dados locais inválidos, reiniciando.", e);
      return defaults();
    }
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
      return true;
    } catch (e) {
      alert("Não foi possível salvar no navegador (armazenamento cheio ou bloqueado).\n" + e.message);
      return false;
    }
  }

  /* ---------- coleções genéricas ---------- */
  const PREFIX = {
    unidades: "und", usuarios: "usr", instituicoes: "ins",
    profsPratica: "pp", alunos: "alu", turmas: "trm", extrasCursos: "cur", extrasModulos: "loc"
  };

  const list = (coll) => db[coll];

  function upsert(coll, item) {
    const arr = db[coll];
    if (!item.id) item.id = uid(PREFIX[coll] || "id");
    const i = arr.findIndex((x) => x.id === item.id);
    if (i >= 0) arr[i] = item;
    else arr.push(item);
    persist();
    return item;
  }

  function remove(coll, id) {
    db[coll] = db[coll].filter((x) => x.id !== id);
    persist();
  }

  /* ---------- configurações simples (chave → valor) ---------- */
  const getConfig = (k, padrao) => (db.config && db.config[k] !== undefined ? db.config[k] : padrao);
  function setConfig(k, v) { db.config = db.config || {}; db.config[k] = v; persist(); }

  /* ---------- overrides de edição (itens vindos do banco remoto) ---------- */
  function setOverride(kind, key, patch) {
    db[kind][key] = Object.assign({}, db[kind][key] || {}, patch);
    persist();
  }
  const getOverride = (kind, key) => db[kind][key] || null;
  function clearOverride(kind, key) {
    delete db[kind][key];
    persist();
  }

  /* Aplica edições e itens locais sobre o estado carregado do Supabase.
     Chamado uma vez a cada sincronização. Muta o estado in-place. */
  function applyToState(state) {
    state.cursos.forEach((c) => Object.assign(c, db.ovCursos[c.id] || {}));
    state.modulos.forEach((m) => {
      Object.assign(m, db.ovDocentes[m.docenteId] || db.ovDocentes[m.professor] || {});
      Object.assign(m, db.ovModulos[m.id] || {});
    });
    db.extrasCursos.forEach((c) => { c._local = true; state.cursos.push(c); });
    db.extrasModulos.forEach((m) => { m._local = true; state.modulos.push(m); });
    state.cursos.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
    return state;
  }

  /* ---------- unidade de um módulo ---------- */
  function unidadeDoModulo(m) {
    if (m.unidadeId !== undefined && m.unidadeId !== null && m.unidadeId !== "") return m.unidadeId;
    const loc = norm(m.local);
    if (!loc) return null;
    for (const u of db.unidades) {
      const aliases = norm(u.aliases || u.nome).split(",").map((s) => s.trim()).filter(Boolean);
      if (aliases.some((a) => loc.includes(a))) return u.id;
    }
    return null;
  }

  const unidadePorId = (id) => db.unidades.find((u) => u.id === id) || null;

  /* ---------- exportação / importação (backup manual) ---------- */
  const exportAll = () => JSON.stringify(db, null, 2);
  function importAll(json) {
    const obj = JSON.parse(json);
    db = Object.assign(defaults(), obj);
    persist();
  }

  return {
    norm, uid, list, upsert, remove, persist,
    setOverride, getOverride, clearOverride, applyToState, getConfig, setConfig,
    unidadeDoModulo, unidadePorId,
    exportAll, importAll
  };
})();
