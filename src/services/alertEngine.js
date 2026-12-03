window.FarolIDE = window.FarolIDE || {};

window.FarolIDE.AlertEngine = (function () {
  const { CONSTANTS } = window.FarolIDE;

  function calcularDiasRestantes(dataInicioStr, dataBaseStr) {
    const inicio = new Date(`${dataInicioStr}T00:00:00`);
    const base = new Date(`${dataBaseStr}T00:00:00`);
    const diffMs = inicio - base;
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  }

  function calcularHonorarioModulo(modulo) {
    const valorHora = CONSTANTS.VALOR_HORA_TITULACAO[modulo.titulacao] || 90.0;
    return valorHora * modulo.cargaHoraria;
  }

  function analisarComplianceModulo(modulo, dataBaseStr) {
    const diasRestantes = calcularDiasRestantes(modulo.dataInicio, dataBaseStr);
    const totalDocs = CONSTANTS.DOCUMENTOS_OBRIGATORIOS.length;
    const docsEntregues = CONSTANTS.DOCUMENTOS_OBRIGATORIOS.filter(
      (doc) => modulo.docs[doc.key]
    );
    const docsPendentes = CONSTANTS.DOCUMENTOS_OBRIGATORIOS.filter(
      (doc) => !modulo.docs[doc.key]
    );

    const completo = docsPendentes.length === 0;

    // Determinação da janela de alerta (90, 60, 30, 20 dias)
    let marcoAlerta = "No Prazo (>90d)";
    if (diasRestantes <= 20 && diasRestantes >= 0) marcoAlerta = "D-20 (Limite SLA)";
    else if (diasRestantes < 0) marcoAlerta = "Módulo Iniciado/Passado";
    else if (diasRestantes <= 30) marcoAlerta = "D-30 (Reta Final)";
    else if (diasRestantes <= 60) marcoAlerta = "D-60 (Preventivo)";
    else if (diasRestantes <= 90) marcoAlerta = "D-90 (Mobilização)";

    // Regra do Semáforo (Verde, Amarelo, Vermelho)
    let semaforo = "verde";
    let motivo = "Documentação 100% validada";

    if (!completo) {
      if (diasRestantes <= CONSTANTS.PRAZO_LIMITE_DOCS_DIAS) {
        semaforo = "vermelho";
        motivo = `SLA D-20 estourado (${docsPendentes.length} pendência(s))`;
      } else if (diasRestantes <= 30) {
        semaforo = "amarelo";
        motivo = `Atenção: faltam ${diasRestantes}d para aula (${docsPendentes.length} pendente(s))`;
      } else {
        semaforo = "amarelo";
        motivo = `Aguardando envio docente (${docsEntregues.length}/${totalDocs})`;
      }
    }

    return {
      diasRestantes,
      docsEntreguesCount: docsEntregues.length,
      totalDocs,
      docsPendentes,
      completo,
      marcoAlerta,
      semaforo,
      motivo
    };
  }

  function calcularResumoFinanceiroCurso(curso, modulos, solicitacoes) {
    const modulosCurso = modulos.filter((m) => m.cursoId === curso.id);
    const custoDocente = modulosCurso.reduce(
      (acc, m) => acc + calcularHonorarioModulo(m),
      0
    );

    const insumosAprovados = solicitacoes
      .filter((s) => s.cursoId === curso.id && s.status === "Aprovado")
      .reduce((acc, s) => acc + s.valor, 0);

    const insumosBloqueados = solicitacoes
      .filter((s) => s.cursoId === curso.id && s.status !== "Aprovado")
      .reduce((acc, s) => acc + s.valor, 0);

    const totalComprometido = custoDocente + insumosAprovados;
    const saldoGeral = curso.tetoOrcamentario - totalComprometido;
    const saldoInsumos = curso.tetoInsumosPraticos - insumosAprovados;
    const percentualUso = Math.min(
      100,
      Math.round((totalComprometido / curso.tetoOrcamentario) * 100)
    );

    return {
      custoDocente,
      insumosAprovados,
      insumosBloqueados,
      totalComprometido,
      saldoGeral,
      saldoInsumos,
      percentualUso
    };
  }

  // Presencial só ocorre Sáb/Dom (Carta-Convite)
  function validarCalendario(modulo) {
    const dia = new Date(`${modulo.dataInicio}T00:00:00`).getDay();
    return modulo.modalidade === "Presencial" && dia !== 0 && dia !== 6
      ? "Presencial fora de Sáb/Dom"
      : "";
  }

  // Trava: item fora do projeto orçamentário ou acima dos tetos (insumos e geral)
  function avaliarSolicitacao(fin, valor, previstoPPC) {
    if (!previstoPPC) return "Bloqueado (Fora do Projeto Orçamentário)";
    if (valor > fin.saldoInsumos || valor > fin.saldoGeral) return "Bloqueado (Excede Teto)";
    return "Aprovado";
  }

  // Relatório de andamento para Coordenação Geral e Supervisão
  function gerarRelatorioCoordenacao(cursos, modulos, solicitacoes, dataBase, incluirFinanceiro = true) {
    const linhas = cursos.map((c) => {
      const mods = modulos.filter((m) => m.cursoId === c.id);
      const an = mods.map((m) => analisarComplianceModulo(m, dataBase));
      const f = calcularResumoFinanceiroCurso(c, modulos, solicitacoes);
      const cont = (s) => an.filter((a) => a.semaforo === s).length;
      const crit = mods
        .filter((m, i) => an[i].semaforo === "vermelho")
        .map((m) => `   - ${m.disciplina} (${m.professor})`)
        .join("\n");
      return `${c.nome}\n - Módulos: ${mods.length} | Verde ${cont("verde")} | Amarelo ${cont("amarelo")} | Vermelho ${cont("vermelho")}${incluirFinanceiro ? `\n - Orçamento: ${f.percentualUso}% do teto | Saldo insumos: R$ ${f.saldoInsumos.toFixed(2)} | Bloqueios: R$ ${f.insumosBloqueados.toFixed(2)}` : ""}${crit ? "\n - Críticos:\n" + crit : ""}`;
    });
    return `Relatório de andamento — Data base ${dataBase.split("-").reverse().join("/")}\n\n${linhas.join("\n\n")}`;
  }

  function gerarMensagensNotificacao(modulo, curso, analise) {
    const listaPendentes =
      analise.docsPendentes.length > 0
        ? analise.docsPendentes.map((d) => `• ${d.label}`).join("\n")
        : "• Nenhuma pendência (100% concluído)";

    const dataFormatada = modulo.dataInicio.split("-").reverse().join("/");

    const whatsapp = `Olá, *${modulo.professor}*! Tudo bem?\n\nAqui é da Coordenação de Pós-Graduação em Saúde da *Faculdade IDE*.\n\nEstamos acompanhando o cronograma do curso *${curso.nome}* (Marco: *${analise.marcoAlerta}*).\n📚 *Disciplina:* ${modulo.disciplina} (${modulo.modalidade})\n📅 *Data da Aula:* ${dataFormatada} (Faltam ${analise.diasRestantes} dias)\n\nLembramos que o envio completo dos materiais deve ocorrer com no mínimo *20 dias de antecedência*.\n\n*Status atual:*\n${listaPendentes}\n\nQualquer dúvida sobre o Plano de Ensino, Template PPT Modelo 3 ou Solicitação de Materiais Práticos, estamos à disposição!`;

    const email = `Assunto: [Faculdade IDE | ${analise.marcoAlerta}] Cronograma e Documentação Docente - ${modulo.disciplina}\nPara: ${modulo.email}\nCc: ${CONSTANTS.EMAIL_COORD_GERAL}; ${CONSTANTS.EMAIL_SUPERVISAO}\n\nPrezado(a) Prof(a). ${modulo.professor},\n\nConforme o planejamento pedagógico da ${curso.nome}, registramos que faltam ${analise.diasRestantes} dias para o início da disciplina "${modulo.disciplina}" (${modulo.modalidade}), agendada para ${dataFormatada}.\n\nPara cumprimento do prazo institucional de 20 dias prévios (SLA Faculdade IDE) e liberação regular dos honorários no dia 30/31 subsequente, solicitamos a regularização dos itens abaixo:\n\n${listaPendentes}\n\nAnexos padrão disponíveis no Farol de Gestão:\n- Carta-Convite ao Professor\n- Modelo de Plano de Ensino (com Estudo de Caso obrigatório)\n- Template PPT Padrão (Modelo 3)\n- Planilha de Solicitação de Materiais (sujeita ao teto orçamentário do curso)\n\nAtenciosamente,\n${curso.coordenador}\nCoordenação de Curso — Faculdade IDE`;

    return { whatsapp, email };
  }

  return {
    calcularDiasRestantes,
    calcularHonorarioModulo,
    analisarComplianceModulo,
    calcularResumoFinanceiroCurso,
    gerarMensagensNotificacao,
    validarCalendario,
    avaliarSolicitacao,
    gerarRelatorioCoordenacao
  };
})();