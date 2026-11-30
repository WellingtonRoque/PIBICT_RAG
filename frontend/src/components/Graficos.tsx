import { useId, type ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { data, diaMes, hoje } from '@/lib/formatos'

export interface Ponto {
  data: string
  valor: number
}

interface Props {
  titulo: string
  tipo: 'colunas' | 'linha'
  /** Token de cor, ex.: "--grafico-custo". */
  cor: string
  pontos: Ponto[]
  formatar: (valor: number) => string
}

const FONTE = { fill: 'var(--muted-foreground)', fontSize: 12 }

export function Grafico({ titulo, tipo, cor, pontos, formatar }: Props) {
  const id = useId()
  const tinta = `var(${cor})`
  const diaAtual = hoje()
  const total = pontos.reduce((t, p) => t + p.valor, 0)
  const maior = pontos.reduce((m, p) => (p.valor > m.valor ? p : m), pontos[0])
  const parcial = pontos.find((p) => p.data === diaAtual)

  // O dia atual ainda não terminou: vai em outra série, desenhada mais clara ou tracejada.
  // Na linha, a série parcial começa no dia anterior para o tracejado se ligar ao resto.
  const desenho = pontos.map((p, i) => {
    const eHoje = p.data === diaAtual
    const ligaEmHoje = tipo === 'linha' && pontos[i + 1]?.data === diaAtual
    return { ...p, completo: eHoje ? null : p.valor, parcial: eHoje || ligaEmHoje ? p.valor : null }
  })

  const comuns: ReactNode[] = [
    <CartesianGrid key="grade" vertical={false} stroke="var(--border)" />,
    <XAxis key="x" dataKey="data" tickFormatter={diaMes} tick={FONTE} tickLine={false} axisLine={{ stroke: 'var(--border)' }} minTickGap={28} />,
    <YAxis key="y" tickFormatter={formatar} tick={FONTE} tickLine={false} axisLine={false} width={60} allowDecimals={tipo === 'linha'} />,
    <Tooltip
      key="dica"
      cursor={tipo === 'colunas' ? { fill: 'var(--muted)' } : { stroke: 'var(--input)' }}
      isAnimationActive={false}
      content={({ active, payload }) => {
        const ponto = payload?.[0]?.payload as Ponto | undefined
        if (!active || !ponto) return null
        return (
          <div className="rounded-lg border bg-popover px-3 py-2 text-sm shadow-md">
            <p className="text-xs text-muted-foreground">
              {data(ponto.data)}{ponto.data === diaAtual && ' (hoje, parcial)'}
            </p>
            <p className="font-semibold tabular-nums">{formatar(ponto.valor)}</p>
          </div>
        )
      }}
    />,
  ]
  const margem = { top: 8, right: 8, bottom: 0, left: 0 }
  const pontoUnico = pontos.length === 1 ? { r: 4, fill: tinta, fillOpacity: 1 } : false

  return (
    <figure aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} className="min-w-0">
      <h2 id={`${id}-t`} className="text-lg">{titulo}</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Total {formatar(total)}
        {maior && total > 0 && <> · maior em {diaMes(maior.data)}: {formatar(maior.valor)}</>}
        {parcial && <> · hoje é parcial</>}
      </p>
      <p id={`${id}-d`} className="sr-only">{descrever(pontos, parcial, formatar)}</p>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          {tipo === 'colunas' ? (
            <BarChart data={desenho} margin={margem} barCategoryGap={2} accessibilityLayer>
              {comuns}
              <Bar dataKey="completo" stackId="dia" fill={tinta} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
              <Bar dataKey="parcial" stackId="dia" fill={tinta} fillOpacity={0.35} stroke={tinta} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            </BarChart>
          ) : (
            <AreaChart data={desenho} margin={margem} accessibilityLayer>
              {comuns}
              <Area dataKey="completo" type="linear" stroke={tinta} strokeWidth={2} fill={tinta} fillOpacity={0.1} dot={pontoUnico} isAnimationActive={false} />
              <Area dataKey="parcial" type="linear" stroke={tinta} strokeWidth={2} strokeDasharray="5 4" fill={tinta} fillOpacity={0.04} dot={pontoUnico} isAnimationActive={false} />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </figure>
  )
}

/** Resumo em texto para leitor de tela. Os valores dia a dia ficam em Relatórios. */
function descrever(pontos: Ponto[], parcial: Ponto | undefined, formatar: (v: number) => string) {
  const completos = pontos.filter((p) => p !== parcial)
  const partes: string[] = []
  if (completos.length > 0) {
    const soma = completos.reduce((t, p) => t + p.valor, 0)
    const maior = completos.reduce((m, p) => (p.valor > m.valor ? p : m))
    const menor = completos.reduce((m, p) => (p.valor < m.valor ? p : m))
    partes.push(
      `De ${data(completos[0].data)} a ${data(completos[completos.length - 1].data)}, dias completos:`,
      `média de ${formatar(soma / completos.length)} por dia;`,
      `maior valor em ${data(maior.data)}, ${formatar(maior.valor)};`,
      `menor valor em ${data(menor.data)}, ${formatar(menor.valor)}.`,
    )
  }
  if (parcial) partes.push(`Hoje, ainda parcial: ${formatar(parcial.valor)}.`)
  partes.push('Os valores de cada dia estão em Relatórios.')
  return partes.join(' ')
}
