// Modo claro/escuro: começa pela preferência do sistema e lembra a escolha da pessoa.
import { useState } from 'react'

const CHAVE = 'tema'

export function aplicarTemaInicial() {
  let salvo: string | null = null
  try {
    salvo = localStorage.getItem(CHAVE)
  } catch {
    // Sem acesso ao armazenamento: segue o sistema.
  }
  const escuro = salvo ? salvo === 'escuro' : matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.toggle('dark', escuro)
}

export function useTema() {
  const [escuro, setEscuro] = useState(() => document.documentElement.classList.contains('dark'))
  function alternar() {
    document.documentElement.classList.toggle('dark', !escuro)
    try {
      localStorage.setItem(CHAVE, escuro ? 'claro' : 'escuro')
    } catch {
      // A escolha vale só nesta visita.
    }
    setEscuro(!escuro)
  }
  return { escuro, alternar }
}
