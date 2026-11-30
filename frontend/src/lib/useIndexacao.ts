import { useEffect, useRef, useState } from 'react'
import { api, type Colecao, type Ingestao } from '@/api'

/** Inicia e acompanha a indexação de uma coleção, perguntando o andamento a cada segundo. */
export function useIndexacao(colecao: Colecao, aoMudar: () => void) {
  const [ingestao, setIngestao] = useState<Ingestao | null>(null)
  const [erro, setErro] = useState('')
  const [iniciando, setIniciando] = useState(false)
  const avisar = useRef(aoMudar)
  useEffect(() => {
    avisar.current = aoMudar
  })

  // A coleção diz qual indexação está em andamento: funciona ao trocar de tela ou recarregar.
  const id = colecao.ingestao_id
  useEffect(() => {
    if (!id) return
    let parar = false
    let espera: ReturnType<typeof setTimeout> | undefined
    async function perguntar(ingestaoId: string) {
      try {
        const atual = await api.ingestao(ingestaoId)
        if (parar) return
        setIngestao(atual)
        if (atual.status === 'indexado' || atual.status === 'erro') {
          avisar.current()
          return
        }
      } catch (e) {
        if (!parar) setErro((e as Error).message)
        return
      }
      espera = setTimeout(() => perguntar(ingestaoId), 1000)
    }
    perguntar(id)
    return () => {
      parar = true
      clearTimeout(espera)
    }
  }, [id])

  async function indexar() {
    setErro('')
    setIngestao(null)
    setIniciando(true)
    try {
      await api.indexar(colecao.id)
      avisar.current() // relê a coleção, que passa a ter o ingestao_id
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setIniciando(false)
    }
  }

  return { ingestao, erro, indexar, ocupado: iniciando || colecao.status === 'processando' || ingestao?.status === 'processando' }
}
