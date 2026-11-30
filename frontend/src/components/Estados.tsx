// Estados que se repetem em todas as telas: carregando, vazio e erro.
import { CircleAlert, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import type { Consulta } from '@/lib/useConsulta'

export function Carregando({ linhas = 4 }: { linhas?: number }) {
  return (
    <div role="status" className="space-y-3 py-4">
      <span className="sr-only">Carregando…</span>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded-sm bg-border" style={{ width: `${100 - (i % 3) * 18}%` }} />
      ))}
    </div>
  )
}

interface PropsVazio {
  titulo: string
  texto: ReactNode
  /** Botão com o próximo passo. */
  acao?: ReactNode
}

export function Vazio({ titulo, texto, acao }: PropsVazio) {
  return (
    <div className="rounded-xl border border-dashed border-input bg-muted px-5 py-10 text-center">
      <p className="font-heading text-lg font-semibold">{titulo}</p>
      <p className="mx-auto mt-1 max-w-[52ch] text-sm text-muted-foreground">{texto}</p>
      {acao && <div className="mt-4 flex flex-wrap justify-center gap-2">{acao}</div>}
    </div>
  )
}

export function Erro({ mensagem, tentar }: { mensagem: string; tentar?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-destructive px-5 py-4">
      <p className="flex items-center gap-2 font-semibold text-destructive">
        <CircleAlert aria-hidden className="size-4 shrink-0" /> Não foi possível carregar
      </p>
      <p className="mt-1 text-sm">{mensagem}</p>
      {tentar && (
        <Button variant="outline" className="mt-3" onClick={tentar}>
          <RotateCw aria-hidden /> Tentar de novo
        </Button>
      )}
    </div>
  )
}

/** Escolhe sozinho entre carregando, erro e o conteúdo com os dados. */
export function Resultado<T>(props: {
  consulta: Consulta<T>
  linhas?: number
  children: (dados: T) => ReactNode
}) {
  const { dados, erro, carregando, recarregar } = props.consulta
  if (carregando) return <Carregando linhas={props.linhas} />
  if (erro !== null) return <Erro mensagem={erro} tentar={recarregar} />
  return props.children(dados as T)
}
