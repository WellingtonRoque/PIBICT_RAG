// Implementação falsa da API: lê as fixtures e guarda as mudanças só na memória
// (recarregar a página desfaz uploads e indexações).
import { dataLocal, isoLocal } from '@/lib/formatos'
import { acharAssistente, nomesDosAssistentes, responder, salvarAssistente } from './assistentes'
import * as sessao from './sessao'
import {
  ErroApi,
  type Api,
  type Colecao,
  type Conversa,
  type ConversaResumo,
  type Documento,
  type Fonte,
  type Ingestao,
  type Pagina,
  type PerguntaAgrupada,
  type Periodo,
  type PontoSerie,
  type Trecho,
  type UsoDocumento,
} from '../tipos'

const POR_PAGINA = 20

type DocumentoMock = Documento & { colecao_id: string }
type ColecaoMock = Omit<Colecao, 'documentos' | 'trechos' | 'ingestao_id'> & { ingestao_id?: string; cliente_id: string }
type ConversaMock = Conversa & { cliente_id: string; custo_brl: number; tokens_entrada: number; tokens_saida: number }

interface Estado {
  colecoes: ColecaoMock[]
  documentos: DocumentoMock[]
  trechos: Map<string, Trecho[]>
  conversas: ConversaMock[]
}

interface IngestaoMock {
  colecaoId: string
  inicio: number
  duracao: number
  alvos: DocumentoMock[]
  resultado: Ingestao | null
}

const ingestoes = new Map<string, IngestaoMock>()
let proximoId = 100
let carregado: Promise<Estado> | null = null

/** Carrega as fixtures uma única vez, e só quando alguma tela precisar delas. */
function estado(): Promise<Estado> {
  carregado ??= carregar()
  return carregado
}

async function carregar(): Promise<Estado> {
  const [colecoes, documentos, trechos, modelos, conversas] = await Promise.all([
    import('./fixtures/colecoes.json'),
    import('./fixtures/documentos.json'),
    import('./fixtures/trechos.json'),
    import('./fixtures/modelos.json'),
    import('./fixtures/conversas.json'),
  ])
  const porDocumento = new Map<string, Trecho[]>()
  for (const { documento_id, ...trecho } of trechos.default) {
    porDocumento.set(documento_id, [...(porDocumento.get(documento_id) ?? []), trecho])
  }
  const porModelo = new Map(modelos.default.map((m) => [m.id, m]))
  const agora = new Date()
  const montadas: ConversaMock[] = []
  for (const c of conversas.default) {
    // As datas são relativas a hoje; perguntas com hora ainda no futuro ficam de fora.
    const momento = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - c.dias_atras, 0, c.minuto)
    if (momento > agora) continue
    const modelo = porModelo.get(c.modelo)
    if (!modelo) continue
    montadas.push({
      id: c.id,
      cliente_id: c.cliente_id,
      data_hora: isoLocal(momento),
      pergunta: c.pergunta,
      resposta_resumo: modelo.resposta.length > 110 ? `${modelo.resposta.slice(0, 110).trimEnd()}…` : modelo.resposta,
      resposta: modelo.resposta,
      fontes: modelo.fontes as Fonte[],
      sem_resposta: modelo.sem_resposta,
      util: c.util,
      tokens: c.tokens_entrada + c.tokens_saida,
      tokens_entrada: c.tokens_entrada,
      tokens_saida: c.tokens_saida,
      custo_brl: c.custo_brl,
      tempo_ms: c.tempo_ms,
    })
  }
  montadas.sort((a, b) => b.data_hora.localeCompare(a.data_hora))
  return {
    colecoes: colecoes.default as ColecaoMock[],
    documentos: documentos.default as DocumentoMock[],
    trechos: porDocumento,
    conversas: montadas,
  }
}

/** Simula a rede. Na URL, ?simular=erro|vazio|carregando mostra esses estados em qualquer tela. */
async function rede(): Promise<{ vazio: boolean }> {
  const simular = new URLSearchParams(window.location.search).get('simular')
  if (simular === 'carregando') await new Promise(() => {})
  await new Promise((pronto) => setTimeout(pronto, 350))
  if (simular === 'erro') throw new ErroApi('simulado', 'Erro simulado para testar esta tela.')
  return { vazio: simular === 'vazio' }
}

/** Conversas do cliente atual no período: o único caminho até as conversas. */
function noPeriodo(conversas: ConversaMock[], { inicio, fim }: Periodo) {
  const cliente = sessao.clienteAtual()
  return conversas.filter((c) => {
    if (c.cliente_id !== cliente) return false
    const dia = c.data_hora.slice(0, 10)
    return dia >= inicio && dia <= fim
  })
}

function soma(conversas: ConversaMock[], campo: 'tokens_entrada' | 'tokens_saida' | 'custo_brl' | 'tempo_ms') {
  return conversas.reduce((total, c) => total + c[campo], 0)
}

function paginar<T>(lista: T[], pagina = 1): Pagina<T> {
  const inicio = (pagina - 1) * POR_PAGINA
  return { itens: lista.slice(inicio, inicio + POR_PAGINA), total: lista.length, pagina, por_pagina: POR_PAGINA }
}

function semAcento(texto: string) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Custo só para quem pode ver, como o servidor fará. */
function custo(valor: number) {
  return sessao.veCusto() ? valor : null
}

/** Coleção do cliente atual; a de outro cliente é tratada como inexistente (404). */
function acharColecao(e: Estado, id: string) {
  const colecao = e.colecoes.find((c) => c.id === id && c.cliente_id === sessao.clienteAtual())
  if (!colecao) throw new ErroApi('nao_encontrada', 'Coleção não encontrada.')
  return colecao
}

function acharDocumento(e: Estado, id: string) {
  const doc = e.documentos.find((d) => d.id === id)
  if (!doc) throw new ErroApi('nao_encontrado', 'Documento não encontrado.')
  acharColecao(e, doc.colecao_id)
  return doc
}

/** Perguntas que só diferem em maiúsculas, acentos, pontuação ou espaços são a mesma. */
function agrupar(lista: ConversaMock[]): PerguntaAgrupada[] {
  const grupos = new Map<string, ConversaMock[]>()
  for (const c of lista) {
    const chave = semAcento(c.pergunta).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    grupos.set(chave, [...(grupos.get(chave) ?? []), c])
  }
  const itens = [...grupos.values()].map((g) => ({
    pergunta: g[0].pergunta,
    total: g.length,
    sem_resposta: g.filter((c) => c.sem_resposta).length,
    positivas: g.filter((c) => c.util === true).length,
    negativas: g.filter((c) => c.util === false).length,
    tokens: g.reduce((t, c) => t + c.tokens, 0),
    custo_brl: custo(soma(g, 'custo_brl')),
    ultima_em: g[0].data_hora, // a lista vem da mais nova para a mais antiga
  }))
  return itens.sort((a, b) => b.total - a.total || b.ultima_em.localeCompare(a.ultima_em))
}

function montarColecao(e: Estado, { cliente_id: _c, ...colecao }: ColecaoMock): Colecao {
  const docs = e.documentos.filter((d) => d.colecao_id === colecao.id)
  return { ...colecao, ingestao_id: colecao.ingestao_id ?? null, documentos: docs.length, trechos: docs.reduce((t, d) => t + d.trechos, 0) }
}

/** Tira o campo que só existe no mock. */
function semColecao({ colecao_id: _c, ...doc }: DocumentoMock): Documento {
  return doc
}

function resumirConversa(c: ConversaMock): ConversaResumo {
  const { resposta: _r, fontes: _f, tokens_entrada: _e, tokens_saida: _s, cliente_id: _c, ...resto } = c
  return { ...resto, custo_brl: custo(resto.custo_brl) }
}

/** Trechos inventados para um PDF enviado no mock (o arquivo não é lido de verdade). */
function trechosFicticios(doc: DocumentoMock): Trecho[] {
  return Array.from({ length: doc.paginas }, (_, i) => ({
    posicao: i,
    pagina: i + 1,
    pagina_fim: i + 1,
    texto: `Texto fictício da página ${i + 1} de “${doc.titulo}”. No mock, o PDF enviado não é lido; o texto real aparece aqui quando o back-end estiver ligado.`,
  }))
}

function concluir(e: Estado, ing: IngestaoMock): Ingestao {
  const avisos: string[] = []
  for (const alvo of ing.alvos) {
    // O documento pode ter sido removido durante a indexação.
    const doc = e.documentos.find((d) => d.id === alvo.id)
    if (!doc) continue
    doc.status = 'indexado'
    if (!e.trechos.has(doc.id)) e.trechos.set(doc.id, trechosFicticios(doc))
    doc.trechos = e.trechos.get(doc.id)?.length ?? 0
    if (doc.arquivo === 'manual-candidato-2027-1.pdf') avisos.push(`${doc.arquivo}: páginas 1 e 16 sem texto (só imagem).`)
  }
  const colecao = e.colecoes.find((c) => c.id === ing.colecaoId)
  if (colecao) {
    colecao.status = 'indexado'
    colecao.ingestao_id = undefined
    colecao.atualizada_em = isoLocal(new Date())
  }
  const docs = e.documentos.filter((d) => ing.alvos.some((a) => a.id === d.id))
  return {
    status: 'indexado',
    progresso: 100,
    documentos: docs.length,
    trechos: docs.reduce((t, d) => t + d.trechos, 0),
    tempo_s: Math.round(ing.duracao / 1000),
    custo_brl: 0,
    avisos,
  }
}

export const apiMock: Api = {
  async entrar(email, senha) {
    await rede()
    // Login simulado: qualquer e-mail e senha preenchidos entram.
    if (!email.trim() || !senha) throw new ErroApi('login_invalido', 'Preencha o e-mail e a senha.')
    sessao.entrar()
  },
  async sair() {
    sessao.sair()
  },
  estaLogado: sessao.estaLogado,

  // Sem rede(): o layout continua funcionando quando se simula um erro na tela.
  async usuario() {
    const { nome, email, papel } = sessao.usuarioLogado()
    const cliente = sessao.dadosDoCliente()
    return {
      nome,
      email,
      papel,
      cliente: cliente ? { id: cliente.id, nome: cliente.nome } : null,
      assistentes: cliente ? nomesDosAssistentes(cliente.id) : [],
    }
  },
  clientes: async () => sessao.listarClientes(),

  async resumo(periodo) {
    const { vazio } = await rede()
    const lista = vazio ? [] : noPeriodo((await estado()).conversas, periodo)
    const avaliadas = lista.filter((c) => c.util !== null)
    const n = lista.length
    return {
      perguntas: n,
      tokens_entrada: soma(lista, 'tokens_entrada'),
      tokens_saida: soma(lista, 'tokens_saida'),
      custo_brl: custo(soma(lista, 'custo_brl')),
      tempo_medio_ms: n ? Math.round(soma(lista, 'tempo_ms') / n) : 0,
      taxa_sem_resposta: n ? lista.filter((c) => c.sem_resposta).length / n : 0,
      satisfacao: avaliadas.length ? avaliadas.filter((c) => c.util).length / avaliadas.length : null,
    }
  },

  async serie(periodo) {
    const { vazio } = await rede()
    const lista = vazio ? [] : noPeriodo((await estado()).conversas, periodo)
    const pontos: PontoSerie[] = []
    const dia = dataLocal(periodo.inicio)
    for (; isoLocal(dia).slice(0, 10) <= periodo.fim; dia.setDate(dia.getDate() + 1)) {
      const data = isoLocal(dia).slice(0, 10)
      const doDia = lista.filter((c) => c.data_hora.startsWith(data))
      pontos.push({
        data,
        perguntas: doDia.length,
        sem_resposta: doDia.filter((c) => c.sem_resposta).length,
        tokens_entrada: soma(doDia, 'tokens_entrada'),
        tokens_saida: soma(doDia, 'tokens_saida'),
        custo_brl: custo(soma(doDia, 'custo_brl')),
      })
    }
    return pontos
  },

  async colecoes() {
    const { vazio } = await rede()
    if (vazio) return []
    const e = await estado()
    const cliente = sessao.clienteAtual()
    return e.colecoes.filter((c) => c.cliente_id === cliente).map((c) => montarColecao(e, c))
  },

  async criarColecao(nome, tipo) {
    await rede()
    sessao.exigirEdicao()
    const e = await estado()
    const cliente_id = sessao.clienteAtual()
    if (e.colecoes.some((c) => c.cliente_id === cliente_id && c.nome === nome)) {
      throw new ErroApi('colecao_existente', 'Já existe uma coleção com esse nome.')
    }
    const nova: ColecaoMock = { id: `col-${proximoId++}`, cliente_id, nome, tipo, atualizada_em: null, status: 'pendente' }
    e.colecoes.push(nova)
    return montarColecao(e, nova)
  },

  async documentos(colecaoId) {
    const { vazio } = await rede()
    if (vazio) return []
    const e = await estado()
    // Coleção de outro cliente: lista vazia, sem revelar que existe.
    if (!e.colecoes.some((c) => c.id === colecaoId && c.cliente_id === sessao.clienteAtual())) return []
    return e.documentos.filter((d) => d.colecao_id === colecaoId).map(semColecao)
  },

  async enviarDocumento(colecaoId, novo) {
    await rede()
    sessao.exigirEdicao()
    const e = await estado()
    const colecao = acharColecao(e, colecaoId)
    if (e.documentos.some((d) => d.colecao_id === colecaoId && d.arquivo === novo.arquivo.name)) {
      throw new ErroApi('documento_existente', `Já existe um documento com o arquivo ${novo.arquivo.name}.`)
    }
    const doc: DocumentoMock = {
      id: `doc-${proximoId++}`,
      colecao_id: colecaoId,
      titulo: novo.titulo,
      arquivo: novo.arquivo.name,
      fonte_url: novo.fonte_url,
      baixado_em: novo.baixado_em,
      paginas: Math.min(40, Math.max(1, Math.round(novo.arquivo.size / 60_000))),
      trechos: 0,
      status: 'pendente',
      erro: null,
    }
    e.documentos.push(doc)
    if (colecao.status !== 'processando') colecao.status = 'pendente'
    return semColecao(doc)
  },

  async removerDocumento(documentoId) {
    await rede()
    sessao.exigirEdicao()
    const e = await estado()
    const colecao = acharColecao(e, acharDocumento(e, documentoId).colecao_id)
    e.documentos = e.documentos.filter((d) => d.id !== documentoId)
    e.trechos.delete(documentoId)
    const restantes = e.documentos.filter((d) => d.colecao_id === colecao.id)
    if (colecao.status === 'pendente' && restantes.length && restantes.every((d) => d.status === 'indexado')) {
      colecao.status = 'indexado'
    }
    if (!restantes.length) colecao.status = 'pendente'
  },

  async indexar(colecaoId) {
    await rede()
    sessao.exigirEdicao()
    const e = await estado()
    const colecao = acharColecao(e, colecaoId)
    const alvos = e.documentos.filter((d) => d.colecao_id === colecaoId)
    if (!alvos.length) throw new ErroApi('colecao_vazia', 'Envie um documento antes de indexar.')
    if (colecao.status === 'processando') throw new ErroApi('em_andamento', 'Esta coleção já está sendo indexada.')
    colecao.status = 'processando'
    for (const doc of alvos) doc.status = 'processando'
    const ingestao_id = `ing-${proximoId++}`
    colecao.ingestao_id = ingestao_id
    const ing: IngestaoMock = { colecaoId, inicio: Date.now(), duracao: 6000, alvos: [...alvos], resultado: null }
    ingestoes.set(ingestao_id, ing)
    setTimeout(() => (ing.resultado = concluir(e, ing)), ing.duracao)
    return { ingestao_id }
  },

  async ingestao(ingestaoId) {
    const e = await estado()
    const ing = ingestoes.get(ingestaoId)
    if (!ing) throw new ErroApi('nao_encontrada', 'Indexação não encontrada.')
    acharColecao(e, ing.colecaoId)
    if (ing.resultado) return { ...ing.resultado, custo_brl: custo(0) }
    const parte = Math.min(0.99, (Date.now() - ing.inicio) / ing.duracao)
    return {
      status: 'processando',
      progresso: Math.round(parte * 100),
      documentos: Math.floor(parte * ing.alvos.length),
      trechos: 0,
      tempo_s: Math.round((Date.now() - ing.inicio) / 1000),
      custo_brl: custo(0),
      avisos: [],
    }
  },

  async trechos(documentoId, pagina) {
    await rede()
    const e = await estado()
    return paginar(e.trechos.get(acharDocumento(e, documentoId).id) ?? [], pagina)
  },

  async conversas({ filtro, busca, pagina, ...periodo }) {
    const { vazio } = await rede()
    let lista = vazio ? [] : noPeriodo((await estado()).conversas, periodo)
    if (filtro === 'sem_resposta') lista = lista.filter((c) => c.sem_resposta)
    if (filtro === 'negativas') lista = lista.filter((c) => c.util === false)
    if (busca?.trim()) {
      const termo = semAcento(busca.trim())
      lista = lista.filter((c) => semAcento(`${c.pergunta} ${c.resposta}`).includes(termo))
    }
    return paginar(lista.map(resumirConversa), pagina)
  },

  async conversa(id) {
    await rede()
    const cliente = sessao.clienteAtual()
    const achada = (await estado()).conversas.find((c) => c.id === id && c.cliente_id === cliente)
    if (!achada) throw new ErroApi('nao_encontrada', 'Conversa não encontrada.')
    return { ...resumirConversa(achada), resposta: achada.resposta, fontes: achada.fontes }
  },

  async assistente(slug) {
    await rede()
    return acharAssistente(slug, sessao.clienteAtual())
  },

  async salvarAssistente(slug, config) {
    await rede()
    sessao.exigirEdicao()
    const cliente = sessao.clienteAtual()
    const doCliente = (await estado()).colecoes.filter((c) => c.cliente_id === cliente).map((c) => c.nome)
    return salvarAssistente(slug, cliente, config, doCliente)
  },

  // Não grava nada: pergunta de teste fica fora das métricas e das conversas.
  async perguntarTeste({ assistente, sessao: idSessao, pergunta }, aoReceber, sinal) {
    const inicio = Date.now()
    await rede()
    sessao.exigirEdicao()
    const cliente = sessao.clienteAtual()
    const config = acharAssistente(assistente, cliente)
    const e = await estado()
    // Só vale fonte de documento indexado nas coleções escolhidas para o assistente.
    const consultaveis = new Set(
      e.documentos
        .filter((d) => {
          const colecao = e.colecoes.find((c) => c.id === d.colecao_id)
          return colecao?.cliente_id === cliente && config.colecoes.includes(colecao.nome) && d.status === 'indexado'
        })
        .map((d) => d.titulo),
    )
    const achada = responder(pergunta, e.conversas.filter((c) => c.cliente_id === cliente))
    const fontes = (achada?.fontes ?? []).filter((f) => consultaveis.has(f.documento))
    const resposta = achada && fontes.length > 0 ? achada.resposta : config.sem_resposta
    for (const pedaco of resposta.split(/(?<=\s)/)) {
      await new Promise((pronto) => setTimeout(pronto, 30))
      sinal.throwIfAborted()
      aoReceber(pedaco)
    }
    return {
      resposta,
      fontes,
      encontrou: fontes.length > 0,
      id_interacao: `teste-${proximoId++}`,
      sessao: idSessao || `sessao-${proximoId++}`,
      tempo_ms: Date.now() - inicio,
    }
  },

  async relatorioDocumentos(periodo) {
    const { vazio } = await rede()
    if (vazio) return []
    const e = await estado()
    const cliente = sessao.clienteAtual()
    const uso = new Map<string, UsoDocumento>()
    for (const d of e.documentos) {
      const colecao = e.colecoes.find((c) => c.id === d.colecao_id)
      if (colecao?.cliente_id !== cliente) continue
      uso.set(d.titulo, { documento_id: d.id, titulo: d.titulo, citacoes: 0, positivas: 0, negativas: 0 })
    }
    for (const c of noPeriodo(e.conversas, periodo)) {
      for (const titulo of new Set(c.fontes.map((f) => f.documento))) {
        const item = uso.get(titulo) ?? { documento_id: null, titulo, citacoes: 0, positivas: 0, negativas: 0 }
        item.citacoes++
        if (c.util === true) item.positivas++
        if (c.util === false) item.negativas++
        uso.set(titulo, item)
      }
    }
    return [...uso.values()].sort((a, b) => b.citacoes - a.citacoes)
  },

  async relatorioPerguntas({ filtro, pagina, ...periodo }) {
    const { vazio } = await rede()
    const lista = vazio ? [] : noPeriodo((await estado()).conversas, periodo)
    return paginar(agrupar(filtro === 'sem_resposta' ? lista.filter((c) => c.sem_resposta) : lista), pagina)
  },
}
