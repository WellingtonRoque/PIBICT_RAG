import { useSearchParams } from 'react-router'
import type { Periodo } from '@/api'
import { hoje, somarDias } from '@/lib/formatos'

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
