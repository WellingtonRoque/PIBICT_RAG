// Assistentes do mock: configuração e escolha da resposta na tela Testar.
import { ErroApi, type ConfigAssistente, type Fonte } from '../tipos'
import fixtures from './fixtures/assistentes.json'

const assistentes = structuredClone(fixtures) as { slug: string; cliente_id: string; config: ConfigAssistente }[]

function achar(slug: string, clienteId: string) {
  const assistente = assistentes.find((a) => a.slug === slug && a.cliente_id === clienteId)
  if (!assistente) throw new ErroApi('nao_encontrado', 'Assistente não encontrado.')
  return assistente
}

export const nomesDosAssistentes = (clienteId: string) =>
  assistentes.filter((a) => a.cliente_id === clienteId).map((a) => ({ slug: a.slug, nome: a.config.nome }))

// Cópia: a tela não pode alterar o que está "gravado" sem salvar.
export const acharAssistente = (slug: string, clienteId: string) => structuredClone(achar(slug, clienteId).config)

export function salvarAssistente(slug: string, clienteId: string, config: ConfigAssistente, colecoesDoCliente: string[]) {
  const assistente = achar(slug, clienteId)
  if (config.colecoes.some((nome) => !colecoesDoCliente.includes(nome))) {
    throw new ErroApi('colecao_invalida', 'Uma das coleções não existe mais.')
  }
  assistente.config = structuredClone(config)
  return acharAssistente(slug, clienteId)
}

const COMUNS = new Set('que qual quais quem como para por com uma uns umas dos das nos nas posso tem preciso fazer ser vai meu minha'.split(' '))

/** Palavras sem acento, cortadas em 5 letras para juntar variações (inscrição, inscrições). */
function palavras(texto: string) {
  const limpo = texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  return new Set((limpo.match(/[a-z0-9]{3,}/g) ?? []).filter((p) => !COMUNS.has(p)).map((p) => p.slice(0, 5)))
}

interface Candidata {
  pergunta: string
  resposta: string
  fontes: Fonte[]
}

/** Imita a busca: devolve a conversa com mais palavras em comum, ou null se nenhuma se parece. */
export function responder(pergunta: string, candidatas: Candidata[]): Candidata | null {
  const buscadas = palavras(pergunta)
  let melhor: Candidata | null = null
  let maior = 0.45 // semelhança mínima, de 0 a 1
  for (const c of candidatas) {
    const dela = palavras(c.pergunta)
    const comuns = [...buscadas].filter((p) => dela.has(p)).length
    const semelhanca = (2 * comuns) / (buscadas.size + dela.size || 1)
    if (semelhanca > maior) {
      maior = semelhanca
      melhor = c
    }
  }
  return melhor
}
