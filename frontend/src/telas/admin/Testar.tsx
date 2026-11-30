import { RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, type ConfigAssistente } from '@/api'
import { Cabecalho } from '@/components/Cabecalho'
import { EscolhaAssistente } from '@/components/EscolhaAssistente'
import { Resultado, Vazio } from '@/components/Estados'
import { JanelaChat, type Mensagem } from '@/components/JanelaChat'
import { Button } from '@/components/ui/button'
import { useSessao } from '@/lib/sessao'
import { useConsulta } from '@/lib/useConsulta'

export default function Testar() {
  const { podeEditar } = useSessao()
  return (
    <>
      <Cabecalho titulo="Testar" descricao="Converse com o assistente. Perguntas de teste não entram nas métricas nem nas conversas." />
      {podeEditar ? (
        <EscolhaAssistente>{(slug) => <Carregar key={slug} slug={slug} />}</EscolhaAssistente>
      ) : (
        <Vazio titulo="Tela não disponível" texto="Seu papel permite só consultar, e cada teste gasta tokens." />
      )}
    </>
  )
}

function Carregar({ slug }: { slug: string }) {
  const consulta = useConsulta(() => api.assistente(slug), slug)
  return <Resultado consulta={consulta}>{(config) => <Conversa slug={slug} config={config} />}</Resultado>
}

function Conversa({ slug, config }: { slug: string; config: ConfigAssistente }) {
  const [mensagens, setMensagens] = useState<Mensagem[]>([])
  const [escrevendo, setEscrevendo] = useState(false)
  // useRef guarda valores que não precisam redesenhar a tela.
  const sessao = useRef('')
  const proximoId = useRef(1)
  const cancelar = useRef<AbortController | null>(null)

  // Ao sair da tela, interrompe a resposta em andamento.
  useEffect(() => () => cancelar.current?.abort(), [])

  async function enviar(pergunta: string) {
    const controle = new AbortController()
    cancelar.current = controle
    const id = proximoId.current
    proximoId.current += 2
    setEscrevendo(true)
    setMensagens((m) => [
      ...m,
      { id, autor: 'usuario', texto: pergunta, estado: 'pronta' },
      { id: id + 1, autor: 'assistente', texto: '', estado: 'escrevendo' },
    ])
    const atualizar = (mudanca: (m: Mensagem) => Partial<Mensagem>) =>
      setMensagens((lista) => lista.map((m) => (m.id === id + 1 ? { ...m, ...mudanca(m) } : m)))

    try {
      const final = await api.perguntarTeste(
        { assistente: slug, sessao: sessao.current, pergunta },
        (pedaco) => atualizar((m) => ({ texto: m.texto + pedaco })),
        controle.signal,
      )
      if (controle.signal.aborted) return
      sessao.current = final.sessao
      const { resposta, fontes, encontrou, tempo_ms } = final
      atualizar(() => ({ texto: resposta, fontes, encontrou, tempo_ms, estado: 'pronta' }))
    } catch {
      atualizar(() => ({ estado: controle.signal.aborted ? 'parada' : 'erro' }))
    } finally {
      // Só o pedido atual libera o campo (um cancelado pode terminar depois).
      if (cancelar.current === controle) setEscrevendo(false)
    }
  }

  function recomecar() {
    cancelar.current?.abort()
    cancelar.current = null
    sessao.current = ''
    setEscrevendo(false)
    setMensagens([])
  }

  return (
    <div className="max-w-3xl">
      <div className="mb-3 flex justify-end">
        <Button variant="outline" onClick={recomecar} disabled={mensagens.length === 0}>
          <RotateCcw aria-hidden /> Nova conversa
        </Button>
      </div>
      <JanelaChat
        className="h-[max(360px,calc(100dvh-260px))]"
        config={config}
        mensagens={mensagens}
        escrevendo={escrevendo}
        enviar={enviar}
        parar={() => cancelar.current?.abort()}
      />
    </div>
  )
}
