// Situação sempre com ícone e texto, nunca só pela cor.
import { CircleAlert, CircleCheck, Clock, LoaderCircle } from 'lucide-react'
import type { StatusProcessamento } from '@/api'

const SITUACOES = {
  pendente: { texto: 'Pendente', icone: Clock, cor: 'text-aviso' },
  processando: { texto: 'Processando', icone: LoaderCircle, cor: 'text-primary' },
  indexado: { texto: 'Indexado', icone: CircleCheck, cor: 'text-sucesso' },
  erro: { texto: 'Erro', icone: CircleAlert, cor: 'text-destructive' },
}

export function Situacao({ status, detalhe }: { status: StatusProcessamento; detalhe?: string | null }) {
  const { texto, icone: Icone, cor } = SITUACOES[status]
  return (
    <span className={`inline-flex ${detalhe ? 'flex-wrap' : 'whitespace-nowrap'} items-center gap-x-1.5 text-xs font-semibold ${cor}`}>
      <Icone aria-hidden className={`size-4 shrink-0 ${status === 'processando' ? 'animate-spin' : ''}`} />
      <span className="whitespace-nowrap">{texto}</span>
      {detalhe && <span className="w-full font-normal">{detalhe}</span>}
    </span>
  )
}
