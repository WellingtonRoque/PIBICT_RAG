import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Ajuda } from '@/components/Ajuda'

export interface Variacao {
  texto: string
  direcao: 'subiu' | 'desceu' | 'igual'
  /** Só quando subir ou descer é claramente bom ou ruim. */
  avaliacao?: 'boa' | 'ruim'
}

interface Props {
  rotulo: string
  valor: string
  detalhe?: string
  ajuda: string
  /** null = não há período anterior para comparar. */
  variacao: Variacao | null
}

const ICONES = { subiu: ArrowUp, desceu: ArrowDown, igual: Minus }
const CORES = { boa: 'text-sucesso', ruim: 'text-destructive' }

export function Metrica({ rotulo, valor, detalhe, ajuda, variacao }: Props) {
  const Icone = variacao && ICONES[variacao.direcao]
  return (
    <div className="flex-[1_1_145px] sm:flex-[1_1_205px] bg-background px-4 py-3.5">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {rotulo} <Ajuda sobre={rotulo} texto={ajuda} />
      </dt>
      <dd>
        <span className="block font-heading text-numero leading-tight font-semibold">{valor}</span>
        {detalhe && <span className="block text-xs text-muted-foreground">{detalhe}</span>}
        <span
          className={`mt-1 flex items-center gap-1 text-xs font-medium ${
            variacao?.avaliacao ? CORES[variacao.avaliacao] : 'text-muted-foreground'
          }`}
        >
          {Icone && <Icone aria-hidden className="size-3.5 shrink-0" />}
          {variacao ? (
            <>
              <span className="sr-only">{variacao.direcao} </span>
              {variacao.texto}
              <span className="sr-only"> em relação ao período anterior</span>
            </>
          ) : (
            'sem comparação'
          )}
        </span>
      </dd>
    </div>
  )
}

/** Faixa única de métricas, com linhas finas entre elas. */
export function FaixaMetricas({ children }: { children: ReactNode }) {
  return (
    // Com até 5 métricas (papéis sem custo), colunas mais estreitas para caber numa linha só.
    <dl className="flex flex-wrap gap-px overflow-hidden rounded-xl border bg-border [&:not(:has(>:nth-child(6)))>*]:basis-40">
      {children}
    </dl>
  )
}
