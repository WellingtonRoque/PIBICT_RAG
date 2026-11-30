import type { Ingestao } from '@/api'
import { dinheiro, plural } from '@/lib/formatos'

/** Barra de progresso da indexação e, no fim, o resumo com os avisos. */
export function Andamento({ ingestao, erro, ocupado }: { ingestao: Ingestao | null; erro: string; ocupado: boolean }) {
  if (erro) return <p role="alert" className="text-sm font-medium text-destructive">{erro}</p>
  if (ocupado) {
    const progresso = ingestao?.progresso
    return (
      <div className="max-w-md">
        <div
          role="progressbar"
          aria-label="Progresso da indexação"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progresso}
          className="h-2 overflow-hidden rounded-full bg-border"
        >
          <div className="h-full bg-primary transition-[width] duration-500" style={{ width: `${progresso ?? 5}%` }} />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Indexando…{progresso !== undefined && ` ${progresso}%`}
        </p>
      </div>
    )
  }
  if (ingestao?.status === 'erro') {
    return <p role="alert" className="text-sm font-medium text-destructive">A indexação falhou. {ingestao.avisos.join(' ')}</p>
  }
  if (!ingestao) return null
  return (
    <div role="status" className="text-sm">
      <p className="text-sucesso">
        Indexação concluída: {plural(ingestao.documentos, 'documento', 'documentos')}, {plural(ingestao.trechos, 'trecho', 'trechos')}, {ingestao.tempo_s} s
        {ingestao.custo_brl !== null && <>, {dinheiro(ingestao.custo_brl)}</>}.
      </p>
      {ingestao.avisos.map((aviso) => (
        <p key={aviso} className="text-aviso">Aviso: {aviso}</p>
      ))}
    </div>
  )
}
