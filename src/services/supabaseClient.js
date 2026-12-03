window.FarolIDE = window.FarolIDE || {};

window.FarolIDE.SupabaseService = (function () {
  const SUPABASE_URL = "https://lartrdxllbzamgmjvejo.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_9YKirg9KA3N-Uls_Ychc_w_UXjMRppy";

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

  const DOC_KEY_TO_COLUMN = {
    rgCpf: "rg_cpf",
    diplomaGrad: "diploma_grad",
    diplomaTitulacao: "diploma_titulacao",
    cartaConvite: "carta_convite",
    planoEnsino: "plano_ensino",
    pptPadrao: "ppt_padrao",
    planilhaMateriais: "planilha_materiais"
  };

  async function carregarDadosCompletos() {
    const [resCursos, resModulos, resMateriais, resLogs] = await Promise.all([
      client.from("cursos").select("*").eq("ativo", true).order("nome"),
      client.from("vw_farol_modulos").select("*").order("data_inicio"),
      client.from("solicitacoes_materiais").select("*").order("created_at", { ascending: false }),
      client.from("logs_alertas").select("*").order("enviado_em", { ascending: false }).limit(50)
    ]);

    if (resCursos.error) throw resCursos.error;
    if (resModulos.error) throw resModulos.error;
    if (resMateriais.error) throw resMateriais.error;
    if (resLogs.error) throw resLogs.error;

    const cursos = resCursos.data.map((c) => ({
      id: c.id,
      nome: c.nome,
      coordenador: c.coordenador,
      emailCoordenador: c.email_coordenador,
      tetoOrcamentario: Number(c.teto_orcamentario),
      tetoInsumosPraticos: Number(c.teto_insumos_praticos)
    }));

    const modulos = resModulos.data.map((m) => ({
      id: m.modulo_id,
      cursoId: m.curso_id,
      docenteId: m.docente_id,
      disciplina: m.disciplina,
      modalidade: m.modalidade,
      local: m.local,
      dataInicio: m.data_inicio,
      cargaHoraria: m.carga_horaria,
      professor: m.professor,
      titulacao: m.titulacao,
      telefone: m.telefone,
      email: m.email,
      fotoUrl: m.professor_foto_url || null,
      aulaPratica: m.aula_pratica,
      aderenciaPPC: m.aderencia_ppc,
      docs: {
        rgCpf: Boolean(m.rg_cpf),
        diplomaGrad: Boolean(m.diploma_grad),
        diplomaTitulacao: Boolean(m.diploma_titulacao),
        cartaConvite: Boolean(m.carta_convite),
        planoEnsino: Boolean(m.plano_ensino),
        pptPadrao: Boolean(m.ppt_padrao),
        planilhaMateriais: Boolean(m.planilha_materiais)
      }
    }));

    const solicitacoesMateriais = resMateriais.data.map((s) => ({
      id: s.id,
      cursoId: s.curso_id,
      moduloId: s.modulo_id,
      descricao: s.descricao,
      valor: Number(s.valor),
      previstoPPC: Boolean(s.previsto_ppc),
      status: s.status
    }));

    const logsAlertas = resLogs.data.map((l) => ({
      dataHora: new Date(l.enviado_em).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short"
      }),
      marco: l.marco,
      cursoId: l.curso_id || "TODOS",
      destinatario: l.destinatario,
      canais: l.canais,
      resumo: l.resumo
    }));

    return { cursos, modulos, solicitacoesMateriais, logsAlertas };
  }

  async function uploadFotoDocente(docenteId, file) {
    if (!file || !file.type.startsWith("image/")) {
      throw new Error("Selecione um arquivo de imagem válido (JPG, PNG ou WebP).");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("A imagem deve ter no máximo 5 MB.");
    }

    const ext = file.name.split(".").pop().toLowerCase() || "jpg";
    const filePath = `${docenteId}_${Date.now()}.${ext}`;

    const { error: uploadError } = await client.storage
      .from("fotos-docentes")
      .upload(filePath, file, { cacheControl: "3600", upsert: true });

    if (uploadError) throw uploadError;

    const { data: publicData } = client.storage
      .from("fotos-docentes")
      .getPublicUrl(filePath);

    const publicUrl = publicData.publicUrl;

    const { error: dbError } = await client
      .from("docentes")
      .update({ foto_url: publicUrl })
      .eq("id", docenteId);

    if (dbError) throw dbError;

    return publicUrl;
  }

  async function atualizarDocumentoModulo(moduloId, docKey, novoValor) {
    const coluna = DOC_KEY_TO_COLUMN[docKey];
    if (!coluna) throw new Error(`Documento inválido: ${docKey}`);

    const { error } = await client
      .from("documentos_modulo")
      .update({ [coluna]: novoValor, updated_at: new Date().toISOString() })
      .eq("modulo_id", moduloId);

    if (error) throw error;
  }

  async function criarSolicitacaoMaterial({ cursoId, moduloId, descricao, valor, previstoPPC }) {
    const { data, error } = await client
      .from("solicitacoes_materiais")
      .insert({
        curso_id: cursoId,
        modulo_id: moduloId,
        descricao,
        valor,
        previsto_ppc: previstoPPC
      })
      .select()
      .single();

    if (error) throw error;

    return {
      id: data.id,
      cursoId: data.curso_id,
      moduloId: data.modulo_id,
      descricao: data.descricao,
      valor: Number(data.valor),
      previstoPPC: Boolean(data.previsto_ppc),
      status: data.status
    };
  }

  async function registrarLogAlerta({ moduloId = null, cursoId = null, marco, destinatario, canais, resumo, mensagemCompleta = null }) {
    const { data, error } = await client
      .from("logs_alertas")
      .insert({
        modulo_id: moduloId,
        curso_id: cursoId === "TODOS" ? null : cursoId,
        marco,
        destinatario,
        canais,
        resumo,
        mensagem_completa: mensagemCompleta
      })
      .select()
      .single();

    if (error) throw error;

    return {
      dataHora: new Date(data.enviado_em).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short"
      }),
      marco: data.marco,
      cursoId: data.curso_id || "TODOS",
      destinatario: data.destinatario,
      canais: data.canais,
      resumo: data.resumo
    };
  }

  return {
    carregarDadosCompletos,
    uploadFotoDocente,
    atualizarDocumentoModulo,
    criarSolicitacaoMaterial,
    registrarLogAlerta
  };
})();