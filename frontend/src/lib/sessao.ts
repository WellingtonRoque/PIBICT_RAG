// Um "contexto" do React deixa um dado disponível para todas as telas sem passar de mão em mão.
import { createContext, useContext } from 'react'
import type { Papel, Usuario } from '@/api'

export const SessaoContexto = createContext<Usuario | null>(null)

export const NOME_PAPEL: Record<Papel, string> = {
  plataforma: 'Plataforma',
  admin: 'Admin do cliente',
  leitura: 'Leitura',
}

/** Esconder botões é só conforto: quem garante as permissões é o servidor. */
export function useSessao() {
  const usuario = useContext(SessaoContexto)
  if (!usuario) throw new Error('useSessao só funciona dentro do Layout.')
  return {
    usuario,
    veCusto: usuario.papel === 'plataforma',
    podeEditar: usuario.papel !== 'leitura',
  }
}
