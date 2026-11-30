import { Cabecalho } from '@/components/Cabecalho'
import { Vazio } from '@/components/Estados'

export function EmBreve({ titulo }: { titulo: string }) {
  return (
    <>
      <Cabecalho titulo={titulo} />
      <Vazio titulo="Tela em construção" texto="Esta tela chega na Rodada B." />
    </>
  )
}
