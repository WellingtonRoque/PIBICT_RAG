import { useEffect, useRef, useState } from 'react'
import { api, type Ingestao, type StatusProcessamento } from '@/api'

// Indexações em andamento (coleção → ingestão), para continuar acompanhando ao trocar de tela.
const ativas = new Map<string, string>()

/** Inicia e acompanha a indexação de uma coleção, perguntando o andamento a cada segundo. */
export function useIndexacao(colecaoId: string, status: StatusProcessamento, aoMudar: () => void) {
  const [ingestao, setIngestao] = useState<Ingestao | null>(null)
  const [erro, setErro] = useState('')
  const [iniciando, setIniciando] = useState(false)
  const [rodada, setRodada] = useState(0)
  const avisar = useRef(aoMudar)
  useEffect(() => {
    avisar.current = aoMudar
  })

  useEffect(() => {
    const id = ativas.get(colecaoId)
    if (!id && status !== 'processando') return
    let parar = false
    let espera: ReturnType<typeof setTimeout>
    async function perguntar() {
      try {
        if (id) {
          const atual = await api.ingestao(id)
          if (parar) return
          setIngestao(atual)
          if (atual.status === 'indexado' || atual.status === 'erro') {
            ativas.delete(colecaoId)
            avisar.current()
            return
          }
        } else {
          // Indexação iniciada em outro lugar: só dá para reler a situação da coleção.
          avisar.current()
        }
      } catch (e) {
        if (parar) return
        ativas.delete(colecaoId)
        setErro((e as Error).message)
        return
      }
      if (!parar) espera = setTimeout(perguntar, 1000)
    }
    // Sem id, espera antes da primeira releitura para não disparar duas em seguida.
    espera = setTimeout(perguntar, id ? 0 : 1000)
    return () => {
      parar = true
      clearTimeout(espera)
    }
  }, [colecaoId, status, rodada])

  async function indexar() {
    setErro('')
    setIngestao(null)
    setIniciando(true)
    try {
      const { ingestao_id } = await api.indexar(colecaoId)
      ativas.set(colecaoId, ingestao_id)
      setRodada((n) => n + 1)
      avisar.current()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setIniciando(false)
    }
  }

  return { ingestao, erro, indexar, ocupado: iniciando || status === 'processando' || ingestao?.status === 'processando' }
}
