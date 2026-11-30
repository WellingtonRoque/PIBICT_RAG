import { useEffect, type ReactNode } from 'react'

interface Props {
  titulo: string
  descricao?: ReactNode
  /** Botões e filtros da tela, à direita do título. */
  acoes?: ReactNode
}

export function Cabecalho({ titulo, descricao, acoes }: Props) {
  useEffect(() => {
    document.title = `${titulo} | Plataforma`
  }, [titulo])
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl leading-tight break-words">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-muted-foreground">{descricao}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-end gap-2">{acoes}</div>}
    </header>
  )
}
