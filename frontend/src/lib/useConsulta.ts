// Um "hook" é uma função do React que guarda estado. Este busca dados na API e conta
// para a tela se ainda está carregando, se deu erro ou se os dados chegaram.
import { useCallback, useEffect, useState } from 'react'

export interface Consulta<T> {
  dados: T | null
  erro: string | null
  carregando: boolean
  recarregar: () => void
}

/** `chave` identifica a busca: quando ela muda (ex.: outro período), busca de novo. */
export function useConsulta<T>(buscar: () => Promise<T>, chave: string): Consulta<T> {
  const [estado, setEstado] = useState<{ chave: string; dados: T | null; erro: string | null }>()
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    let cancelada = false // ignora respostas antigas que chegarem depois
    buscar()
      .then((dados) => !cancelada && setEstado({ chave, dados, erro: null }))
      .catch((e: Error) => !cancelada && setEstado({ chave, dados: null, erro: e.message }))
    return () => {
      cancelada = true
    }
    // `buscar` muda a cada renderização; quem manda é a chave.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [chave, tentativa])

  const recarregar = useCallback(() => setTentativa((n) => n + 1), [])
  const atual = estado?.chave === chave ? estado : undefined
  return { dados: atual?.dados ?? null, erro: atual?.erro ?? null, carregando: !atual, recarregar }
}
