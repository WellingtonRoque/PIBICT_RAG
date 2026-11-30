// Janela do chat com as cores do assistente. Usada na pré-visualização e na tela Testar.
import { SendHorizontal, Square } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import type { ConfigAssistente, Fonte } from '@/api'
import { Citacao } from '@/components/Citacao'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { textoSobre } from '@/lib/cores'
import { plural, segundos } from '@/lib/formatos'

export interface Mensagem {
  id: number
  autor: 'usuario' | 'assistente'
  texto: string
  estado: 'escrevendo' | 'pronta' | 'parada' | 'erro'
  fontes?: Fonte[]
  encontrou?: boolean
  tempo_ms?: number
}

interface Props {
  config: ConfigAssistente
  mensagens: Mensagem[]
  escrevendo?: boolean
  enviar?: (texto: string) => void
  parar?: () => void
  /** Pré-visualização: mostra tudo de uma vez, sem rolar até o fim. */
  previa?: boolean
  className?: string
}

export function JanelaChat({ config, mensagens, escrevendo = false, enviar, parar, previa = false, className = '' }: Props) {
  const [texto, setTexto] = useState('')
  const rolagem = useRef<HTMLDivElement>(null)
  const { primaria, destaque } = config.cores
  const cores: CSSProperties = { backgroundColor: primaria, color: textoSobre(primaria) }

  useEffect(() => {
    const area = rolagem.current
    if (area && !previa) area.scrollTop = area.scrollHeight
  }, [mensagens, previa])

  function aoEnviar(e: FormEvent) {
    e.preventDefault()
    const pergunta = texto.trim()
    if (!pergunta || escrevendo) return
    enviar?.(pergunta)
    setTexto('')
  }

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden rounded-xl border bg-background ${className}`}>
      <p style={cores} className="px-4 py-3 font-heading font-semibold break-words">{config.nome || 'Assistente'}</p>

      <div ref={rolagem} role="log" aria-label="Conversa" aria-busy={escrevendo} tabIndex={0} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <p className="w-fit max-w-[85%] rounded-xl bg-muted px-3 py-2 break-words">{config.boas_vindas}</p>
        {(previa || mensagens.length === 0) && config.perguntas_sugeridas.length > 0 && (
          <ul aria-label="Perguntas sugeridas" className="flex flex-wrap gap-2">
            {config.perguntas_sugeridas.filter((p) => p.trim()).map((p, i) => (
              <li key={i} className="max-w-full">
                <button
                  type="button"
                  onClick={() => enviar?.(p)}
                  className="max-w-full rounded-full border-2 px-3 py-1 text-left text-sm break-words hover:bg-muted"
                  style={{ borderColor: primaria }}
                >
                  {p}
                </button>
              </li>
            ))}
          </ul>
        )}
        {mensagens.map((m) =>
          m.autor === 'usuario' ? (
            <p key={m.id} style={cores} className="ml-auto w-fit max-w-[85%] rounded-xl px-3 py-2 break-words">
              <span className="sr-only">Você: </span>{m.texto}
            </p>
          ) : (
            <Resposta key={m.id} mensagem={m} destaque={destaque} />
          ),
        )}
      </div>

      <form onSubmit={aoEnviar} className="flex gap-2 border-t p-3">
        <Input aria-label="Sua pergunta" placeholder="Digite sua pergunta" maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} />
        {escrevendo ? (
          <Button type="button" variant="outline" size="icon" aria-label="Parar resposta" onClick={parar}><Square aria-hidden /></Button>
        ) : (
          <Button type="submit" size="icon" aria-label="Enviar" style={cores}><SendHorizontal aria-hidden /></Button>
        )}
      </form>
    </div>
  )
}

function Resposta({ mensagem: m, destaque }: { mensagem: Mensagem; destaque: string }) {
  const fontes = m.fontes ?? []
  return (
    <div className="max-w-[85%] space-y-3">
      <div className="w-fit rounded-xl bg-muted px-3 py-2">
        <span className="sr-only">Assistente: </span>
        <span className="break-words whitespace-pre-line">{m.texto}</span>
        {m.estado === 'escrevendo' && <span aria-hidden className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-foreground align-text-bottom" />}
        {m.estado === 'escrevendo' && !m.texto && <span className="sr-only">Escrevendo…</span>}
        {m.estado === 'erro' && <span className="block text-sm font-medium text-destructive">Não foi possível responder. Tente de novo.</span>}
        {m.estado === 'parada' && <span className="block text-xs text-muted-foreground">Resposta interrompida.</span>}
      </div>
      {fontes.map((f) => <Citacao key={`${f.url}|${f.trecho}`} fonte={f} destaque={destaque} />)}
      {m.estado === 'pronta' && m.tempo_ms !== undefined && (
        <p className="text-xs text-muted-foreground">
          {m.encontrou ? plural(fontes.length, 'fonte citada', 'fontes citadas') : 'Sem resposta nos documentos'} · {segundos(m.tempo_ms)}
        </p>
      )}
    </div>
  )
}
