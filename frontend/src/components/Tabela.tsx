import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { numero } from '@/lib/formatos'

export interface Coluna<T> {
  titulo: string
  celula: (item: T) => ReactNode
  numerica?: boolean
  /** Classes extras, ex.: largura mínima. */
  classe?: string
  /** Título só para leitor de tela (ex.: coluna de botões). */
  tituloOculto?: boolean
}

interface Props<T> {
  legenda: string
  colunas: Coluna<T>[]
  itens: T[]
  chave: (item: T) => string
}

/** <T,> deixa a mesma tabela servir para qualquer tipo de item. */
export function Tabela<T>({ legenda, colunas, itens, chave }: Props<T>) {
  return (
    // relative: prende os textos só para leitor de tela dentro da área de rolagem.
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={legenda}>
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{legenda}</caption>
        <thead>
          <tr className="border-b border-input">
            {colunas.map((c) => (
              <th
                key={c.titulo}
                scope="col"
                className={`px-2.5 py-2 font-semibold whitespace-nowrap text-muted-foreground ${c.numerica ? 'text-right' : 'text-left'}`}
              >
                {c.tituloOculto ? <span className="sr-only">{c.titulo}</span> : c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {itens.map((item) => (
            <tr key={chave(item)} className="border-b last:border-b-0 hover:bg-muted">
              {colunas.map((c) => (
                <td
                  key={c.titulo}
                  className={`px-2.5 py-2.5 align-top ${c.numerica ? 'text-right whitespace-nowrap tabular-nums' : ''} ${c.classe ?? ''}`}
                >
                  {c.celula(item)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface PropsPaginacao {
  pagina: number
  porPagina: number
  total: number
  mudar: (pagina: number) => void
}

export function Paginacao({ pagina, porPagina, total, mudar }: PropsPaginacao) {
  const ultima = Math.max(1, Math.ceil(total / porPagina))
  const de = total === 0 ? 0 : (pagina - 1) * porPagina + 1
  return (
    <nav aria-label="Paginação" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="text-sm text-muted-foreground">
        {numero(de)}–{numero(Math.min(pagina * porPagina, total))} de {numero(total)}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" disabled={pagina <= 1} onClick={() => mudar(pagina - 1)}>
          <ChevronLeft aria-hidden /> Anterior
        </Button>
        <span className="text-sm whitespace-nowrap">
          Página {pagina} de {ultima}
        </span>
        <Button variant="outline" disabled={pagina >= ultima} onClick={() => mudar(pagina + 1)}>
          Próxima <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  )
}
