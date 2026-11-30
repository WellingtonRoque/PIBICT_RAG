// Formatos do contrato (docs/api-admin.md). Um "interface" descreve os campos de um objeto;
// o TypeScript avisa, antes de rodar, se uma tela usar um campo que não existe.

export type StatusProcessamento = 'pendente' | 'processando' | 'indexado' | 'erro'
export type TipoColecao = 'mutavel' | 'estavel'

export type Papel = 'plataforma' | 'admin' | 'leitura'

export interface Cliente {
  id: string
  nome: string
  slug: string
}

export interface Usuario {
  nome: string
  email: string
  papel: Papel
  /** null: plataforma que ainda não escolheu um cliente. */
  cliente: { id: string; nome: string } | null
  assistentes: { slug: string; nome: string }[]
}

/** Datas no formato AAAA-MM-DD, com início e fim incluídos. */
export interface Periodo {
  inicio: string
  fim: string
}

export interface Resumo {
  perguntas: number
  tokens_entrada: number
  tokens_saida: number
  /** null quando o papel não vê custo. */
  custo_brl: number | null
  tempo_medio_ms: number
  taxa_sem_resposta: number
  satisfacao: number | null
}

export interface PontoSerie {
  data: string
  perguntas: number
  sem_resposta: number
  tokens_entrada: number
  tokens_saida: number
  custo_brl: number | null
}

export interface UsoDocumento {
  /** null: documento já removido. */
  documento_id: string | null
  titulo: string
  citacoes: number
  positivas: number
  negativas: number
}

export interface PerguntaAgrupada {
  pergunta: string
  total: number
  sem_resposta: number
  positivas: number
  negativas: number
  tokens: number
  custo_brl: number | null
  ultima_em: string
}

export interface FiltroPerguntas extends Periodo {
  filtro?: 'sem_resposta'
  pagina?: number
}

export interface Colecao {
  id: string
  nome: string
  tipo: TipoColecao
  documentos: number
  trechos: number
  atualizada_em: string | null
  status: StatusProcessamento
  /** Indexação em andamento; null quando não há. */
  ingestao_id: string | null
}

export interface Documento {
  id: string
  titulo: string
  arquivo: string
  fonte_url: string
  baixado_em: string
  paginas: number
  trechos: number
  status: StatusProcessamento
  erro: string | null
}

export interface NovoDocumento {
  arquivo: File
  titulo: string
  fonte_url: string
  baixado_em: string
  metadados: Record<string, string>
}

export interface Trecho {
  posicao: number
  pagina: number
  pagina_fim: number
  texto: string
}

export interface Ingestao {
  status: StatusProcessamento
  progresso: number
  documentos: number
  trechos: number
  tempo_s: number
  custo_brl: number | null
  avisos: string[]
}

export interface Fonte {
  documento: string
  pagina: number
  pagina_fim: number
  trecho: string
  url: string
}

export interface ConversaResumo {
  id: string
  data_hora: string
  pergunta: string
  resposta_resumo: string
  util: boolean | null
  sem_resposta: boolean
  tokens: number
  custo_brl: number | null
  tempo_ms: number
}

export interface Conversa extends ConversaResumo {
  resposta: string
  fontes: Fonte[]
}

/** Campos que o painel edita. O PUT preserva os demais (ex.: regras_prompt). */
export interface ConfigAssistente {
  nome: string
  boas_vindas: string
  perguntas_sugeridas: string[]
  sem_resposta: string
  cores: { primaria: string; destaque: string }
  colecoes: string[]
}

export interface PerguntaTeste {
  assistente: string
  /** Vazio na primeira pergunta; a resposta devolve o id. */
  sessao: string
  pergunta: string
}

export interface RespostaChat {
  resposta: string
  fontes: Fonte[]
  encontrou: boolean
  id_interacao: string
  sessao: string
  tempo_ms: number
}

export interface FiltroConversas extends Periodo {
  filtro?: 'sem_resposta' | 'negativas'
  busca?: string
  pagina?: number
}

/** <T> é um "tipo a preencher": Pagina<Trecho> é uma página de trechos. */
export interface Pagina<T> {
  itens: T[]
  total: number
  pagina: number
  por_pagina: number
}

/** Tudo o que as telas podem pedir. O mock e o real implementam exatamente estas funções. */
export interface Api {
  entrar(email: string, senha: string): Promise<void>
  sair(): Promise<void>
  estaLogado(): boolean
  usuario(): Promise<Usuario>
  clientes(): Promise<Cliente[]>
  resumo(periodo: Periodo): Promise<Resumo>
  serie(periodo: Periodo): Promise<PontoSerie[]>
  colecoes(): Promise<Colecao[]>
  criarColecao(nome: string, tipo: TipoColecao): Promise<Colecao>
  documentos(colecaoId: string): Promise<Documento[]>
  enviarDocumento(colecaoId: string, novo: NovoDocumento): Promise<Documento>
  removerDocumento(documentoId: string): Promise<void>
  indexar(colecaoId: string): Promise<{ ingestao_id: string }>
  ingestao(ingestaoId: string): Promise<Ingestao>
  trechos(documentoId: string, pagina: number): Promise<Pagina<Trecho>>
  conversas(filtro: FiltroConversas): Promise<Pagina<ConversaResumo>>
  conversa(id: string): Promise<Conversa>
  relatorioDocumentos(periodo: Periodo): Promise<UsoDocumento[]>
  assistente(slug: string): Promise<ConfigAssistente>
  salvarAssistente(slug: string, config: ConfigAssistente): Promise<ConfigAssistente>
  /** Pergunta da tela Testar (teste = true). `aoReceber` é chamada a cada pedaço de texto. */
  perguntarTeste(p: PerguntaTeste, aoReceber: (texto: string) => void, sinal: AbortSignal): Promise<RespostaChat>
  relatorioPerguntas(filtro: FiltroPerguntas): Promise<Pagina<PerguntaAgrupada>>
}

/** Erro com mensagem pronta para mostrar na tela. */
export class ErroApi extends Error {
  codigo: string
  constructor(codigo: string, mensagem: string) {
    super(mensagem)
    this.codigo = codigo
  }
}
