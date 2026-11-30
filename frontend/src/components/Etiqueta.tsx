import { CircleCheck, CircleHelp, ThumbsDown } from 'lucide-react'
import type { ConversaResumo } from '@/api'

/** Situação da pergunta. "Sem resposta" vem antes: explica a avaliação negativa. */
export function Etiqueta({ conversa }: { conversa: Pick<ConversaResumo, 'sem_resposta' | 'util'> }) {
  const { texto, cor, icone: Icone } = conversa.sem_resposta
    ? { texto: 'Sem resposta', cor: 'text-aviso', icone: CircleHelp }
    : conversa.util === false
      ? { texto: 'Avaliação negativa', cor: 'text-destructive', icone: ThumbsDown }
      : { texto: 'Respondida', cor: 'text-sucesso', icone: CircleCheck }
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${cor}`}>
      <Icone aria-hidden className="size-3.5 shrink-0" /> {texto}
    </span>
  )
}
