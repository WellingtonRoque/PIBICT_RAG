import { useSearchParams } from 'react-router'

/** Lê e muda os parâmetros da URL; valor vazio ou null remove o parâmetro. */
export function useParametros() {
  const [busca, setBusca] = useSearchParams()
  function mudar(novos: Record<string, string | null>, opcoes?: { replace?: boolean }) {
    setBusca((atual) => {
      const copia = new URLSearchParams(atual)
      for (const [chave, valor] of Object.entries(novos)) {
        if (valor) copia.set(chave, valor)
        else copia.delete(chave)
      }
      return copia
    }, opcoes)
  }
  return { busca, mudar, pagina: Math.max(1, Math.floor(Number(busca.get('pagina'))) || 1) }
}
