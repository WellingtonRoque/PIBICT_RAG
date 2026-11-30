import type { ReactNode } from 'react'
import { Vazio } from '@/components/Estados'
import { Selecao } from '@/components/Campo'
import { useSessao } from '@/lib/sessao'
import { useParametros } from '@/lib/useParametros'

/** Abre o primeiro assistente do cliente; com mais de um, mostra um seletor. */
export function EscolhaAssistente({ children }: { children: (slug: string) => ReactNode }) {
  const { assistentes } = useSessao().usuario
  const { busca, mudar } = useParametros()
  if (assistentes.length === 0) {
    return <Vazio titulo="Nenhum assistente" texto="Este cliente ainda não tem um assistente configurado." />
  }
  const atual = assistentes.find((a) => a.slug === busca.get('assistente')) ?? assistentes[0]
  return (
    <>
      {assistentes.length > 1 && (
        <Selecao aria-label="Assistente" className="mb-4" value={atual.slug} onChange={(e) => mudar({ assistente: e.target.value })}>
          {assistentes.map((a) => <option key={a.slug} value={a.slug}>{a.nome}</option>)}
        </Selecao>
      )}
      {children(atual.slug)}
    </>
  )
}
