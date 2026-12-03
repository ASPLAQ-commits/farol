window.GestaoAcademicaIDE = window.GestaoAcademicaIDE || {};
window.FarolIDE = window.GestaoAcademicaIDE;

window.FarolIDE.CONSTANTS = {
  // Senha para desbloquear funções administrativas (upload de fotos dos docentes)

  // Tabela oficial de remuneração por hora-aula (Carta-Convite Faculdade IDE)
  VALOR_HORA_TITULACAO: {
    Doutor: 110.0,       // R$ 2.200,00 por módulo de 20h
    Mestre: 100.0,       // R$ 2.000,00 por módulo de 20h
    Especialista: 90.0   // R$ 1.800,00 por módulo de 20h
  },

  // Régua oficial de alertas prévios (em dias antes do início do módulo)
  GATILHOS_ALERTA: [90, 60, 30, 20],
  PRAZO_LIMITE_DOCS_DIAS: 20,

  // Destinatários padrão do relatório executivo e cópias de cobrança
  EMAIL_COORD_GERAL: "CoordenacaoGeral@ide.edu.br",
  EMAIL_SUPERVISAO: "SupervisaoPos@ide.edu.br",

  // Diretório local onde estão armazenados os templates institucionais
  PASTA_ARQUIVOS: "assets/templates/",

  // Checklist obrigatório exigido no SLA de 20 dias antes da aula
  DOCUMENTOS_OBRIGATORIOS: [
    { key: "rgCpf", label: "RG e CPF" },
    { key: "diplomaGrad", label: "Diploma Graduação" },
    { key: "diplomaTitulacao", label: "Maior Titulação" },
    { key: "cartaConvite", label: "Carta-Convite Aceita" },
    { key: "planoEnsino", label: "Plano de Ensino (c/ Estudo de Caso)" },
    { key: "pptPadrao", label: "Slides (Template PPT M3)" },
    { key: "planilhaMateriais", label: "Planilha Materiais / Biblio EAD" }
  ],

  // Repositório oficial exibido na aba "Documentos & Templates"
  REPOSITORIO_ARQUIVOS: [
    {
      categoria: "Institucional & Docente",
      titulo: "Carta-Convite ao Professor (Pós-Graduação IDE)",
      arquivo: "Carta convite para professores de Curso de Pós-Graduação - Faculdade IDE.docx",
      descricao: "Regras de horários (Sáb/Dom 8h-12h e 13h-18h), sede Pina, remuneração por titulação e documentos obrigatórios."
    },
    {
      categoria: "Pedagógico",
      titulo: "Modelo de Plano de Ensino de Disciplina",
      arquivo: "Novo Modelo de Plano de Ensino de Disciplina de Curso de Pós-Graduação - Faculdade IDE.docx",
      descricao: "Estrutura padrão com ementa, objetivos, estudo de caso obrigatório, cronograma e critérios de avaliação (média ≥ 7,0)."
    },
    {
      categoria: "Operacional & Orçamento",
      titulo: "Planilha de Solicitação de Materiais (Aulas Práticas)",
      arquivo: "PLANILHA DE SOLICITAÇÃO DE MATERIAIS.xlsx",
      descricao: "Formulário obrigatório para requisição de insumos e equipamentos práticos sujeito ao teto orçamentário do curso."
    },
    {
      categoria: "Identidade Visual",
      titulo: "Template PPT Padrão — Faculdade IDE (Modelo 3)",
      arquivo: "Template de de PPT - IDE - Modelo 3.pptx",
      descricao: "Apresentação oficial com paleta institucional (Ciano/Azul-Marinho) para padronização das aulas."
    },
    {
      categoria: "Planejamento de Curso",
      titulo: "Projeto Pedagógico do Curso (PPC)",
      arquivo: "PPC_Pos_Graduacao_Saude_IDE.pdf",
      descricao: "Matriz curricular, carga horária total, ementário oficial e diretrizes de módulos presenciais e EAD."
    },
    {
      categoria: "Financeiro",
      titulo: "Projeto Orçamentário (PO)",
      arquivo: "Projeto_Orcamentario_Turmas_2026_2027.xlsx",
      descricao: "Teto de custos aprovado por curso (honorários docentes, logística e limite de insumos práticos)."
    },
    {
      categoria: "Conteúdo EAD",
      titulo: "Guia de Bibliografias de Apoio (Módulos EAD)",
      arquivo: "Bibliografias_Apoio_EAD_Saude.pdf",
      descricao: "Acervo de bibliografia básica, complementar e artigos científicos obrigatórios para disciplinas EAD."
    }
  ]
};

window.FarolIDE.INITIAL_DATA = {
  cursos: [],
  modulos: [],
  solicitacoesMateriais: [],
  logsAlertas: []
};