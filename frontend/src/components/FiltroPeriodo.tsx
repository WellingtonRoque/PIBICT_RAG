import { useSearchParams } from 'react-router'
import type { Periodo } from '@/api'
import { Campo, Selecao } from '@/components/Campo'
import { Input } from '@/components/ui/input'
import { hoje, somarDias } from '@/lib/formatos'

const ATALHOS = [7, 14, 30]
const DATA = /^\d{4}-\d{2}-\d{2}$/

/** O período fica na URL (?inicio=&fim=): dá para recarregar, voltar e mandar o link. */
export function usePeriodo() {
  const [busca, setBusca] = useSearchParams()
  const fimHoje = hoje()
  const inicio = busca.get('inicio') ?? ''
  const fim = busca.get('fim') ?? ''
  const valido = DATA.test(inicio) && DATA.test(fim) && inicio <= fim
  const periodo: Periodo = valido ? { inicio, fim } : { inicio: somarDias(fimHoje, -29), fim: fimHoje }

  function mudar(novo: Periodo) {
    setBusca((atual) => {
      const copia = new URLSearchParams(atual)
      copia.set('inicio', novo.inicio)
      copia.set('fim', novo.fim)
      copia.delete('pagina')
      return copia
    }, { replace: true })
  }
  return { periodo, mudar }
}

export function FiltroPeriodo({ periodo, mudar }: { periodo: Periodo; mudar: (p: Periodo) => void }) {
  const fimHoje = hoje()
  const atalho = ATALHOS.find((d) => periodo.fim === fimHoje && periodo.inicio === somarDias(fimHoje, 1 - d))

  // Se uma data ultrapassar a outra, as duas andam juntas: o período nunca fica inválido.
  const mudarInicio = (inicio: string) =>
    inicio && inicio <= fimHoje && mudar({ inicio, fim: inicio > periodo.fim ? inicio : periodo.fim })
  const mudarFim = (fim: string) =>
    fim && fim <= fimHoje && mudar({ inicio: fim < periodo.inicio ? fim : periodo.inicio, fim })

  return (
    <div className="flex flex-wrap items-end gap-2">
      <Campo rotulo="Período">
        {(a) => (
          <Selecao
            {...a}
            value={atalho ?? 'outro'}
            onChange={(e) => {
              const dias = Number(e.target.value)
              if (dias) mudar({ inicio: somarDias(fimHoje, 1 - dias), fim: fimHoje })
            }}
          >
            {ATALHOS.map((d) => (
              <option key={d} value={d}>Últimos {d} dias</option>
            ))}
            <option value="outro" disabled>Datas escolhidas</option>
          </Selecao>
        )}
      </Campo>
      <Campo rotulo="De">
        {(a) => <Input {...a} type="date" className="w-37" max={fimHoje} value={periodo.inicio} onChange={(e) => mudarInicio(e.target.value)} />}
      </Campo>
      <Campo rotulo="Até">
        {(a) => <Input {...a} type="date" className="w-37" max={fimHoje} value={periodo.fim} onChange={(e) => mudarFim(e.target.value)} />}
      </Campo>
    </div>
  )
}
