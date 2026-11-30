// Implementação real (fetch). Segue docs/api-admin.md; só poderá ser testada na Etapa 7,
// quando o FastAPI existir. O cliente vem do usuário logado; só a plataforma escolhe.
import { clienteEscolhido } from './cliente'
import { ErroApi, type Api } from './tipos'

const BASE = import.meta.env.VITE_API_URL ?? ''

function consulta(parametros: object) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(parametros)) {
    if (valor !== undefined && valor !== '') busca.set(chave, String(valor))
  }
  return busca.toString()
}

async function pedir<T>(rota: string, opcoes: RequestInit = {}): Promise<T> {
  let resposta: Response
  try {
    // O token do Supabase (Authorization: Bearer) entra aqui na Etapa 7.
    const cabecalhos = new Headers(opcoes.headers)
    const cliente = clienteEscolhido()
    if (cliente) cabecalhos.set('X-Cliente-Id', cliente)
    resposta = await fetch(`${BASE}/api/admin${rota}`, { ...opcoes, headers: cabecalhos })
  } catch {
    throw new ErroApi('sem_conexao', 'Não foi possível falar com o servidor. Verifique a conexão.')
  }
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null)
    throw new ErroApi(
      corpo?.erro?.codigo ?? String(resposta.status),
      corpo?.erro?.mensagem ?? `O servidor respondeu com erro ${resposta.status}.`,
    )
  }
  return resposta.status === 204 ? (undefined as T) : resposta.json()
}

function comJson(metodo: string, corpo: unknown): RequestInit {
  return { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }
}

function loginPendente(): never {
  throw new ErroApi('login_pendente', 'O login do Supabase será ligado na Etapa 7.')
}

export const apiReal: Api = {
  entrar: async () => loginPendente(),
  sair: async () => loginPendente(),
  estaLogado: () => false,
  usuario: () => pedir('/me'),
  clientes: () => pedir('/plataforma/clientes'),
  resumo: (periodo) => pedir(`/metricas/resumo?${consulta(periodo)}`),
  serie: (periodo) => pedir(`/metricas/serie?${consulta({ ...periodo, agrupar: 'dia' })}`),
  colecoes: () => pedir('/colecoes'),
  criarColecao: (nome, tipo) => pedir('/colecoes', comJson('POST', { nome, tipo })),
  documentos: (colecaoId) => pedir(`/colecoes/${colecaoId}/documentos`),
  enviarDocumento: (colecaoId, novo) => {
    const formulario = new FormData()
    formulario.set('arquivo', novo.arquivo)
    formulario.set('titulo', novo.titulo)
    formulario.set('fonte_url', novo.fonte_url)
    formulario.set('baixado_em', novo.baixado_em)
    formulario.set('metadados', JSON.stringify(novo.metadados))
    return pedir(`/colecoes/${colecaoId}/documentos`, { method: 'POST', body: formulario })
  },
  removerDocumento: (documentoId) => pedir(`/documentos/${documentoId}`, { method: 'DELETE' }),
  indexar: (colecaoId) => pedir(`/colecoes/${colecaoId}/indexar`, { method: 'POST' }),
  ingestao: (ingestaoId) => pedir(`/ingestoes/${ingestaoId}`),
  trechos: (documentoId, pagina) => pedir(`/documentos/${documentoId}/trechos?${consulta({ pagina })}`),
  conversas: (filtro) => pedir(`/conversas?${consulta(filtro)}`),
  conversa: (id) => pedir(`/conversas/${id}`),
  relatorioDocumentos: (periodo) => pedir(`/relatorios/documentos?${consulta(periodo)}`),
  relatorioPerguntas: (filtro) => pedir(`/relatorios/perguntas?${consulta(filtro)}`),
}
