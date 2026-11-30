// Datas e números no padrão brasileiro. Funções puras, usadas por todas as telas.
import type { Periodo } from '@/api'

const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const curto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const reaisFinos = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 3 })
const porcento = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

export const numero = (n: number) => inteiro.format(n)
export const numeroCurto = (n: number) => (n < 10_000 ? inteiro.format(n) : curto.format(n))
export const dinheiro = (n: number) => reais.format(n)
/** Três casas: para valores de centavos, como o custo por pergunta. */
export const dinheiroFino = (n: number) => reaisFinos.format(n)
export const percentual = (fracao: number) => porcento.format(fracao)
export const umaCasa = (n: number) => decimal.format(n)
export const segundos = (ms: number) => `${decimal.format(ms / 1000)} s`

/** "AAAA-MM-DD" vira Date no fuso local (new Date(texto) usaria UTC e erraria o dia). */
export function dataLocal(iso: string) {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  return new Date(ano, mes - 1, dia)
}

/** Date vira ISO 8601 com o fuso local, ex.: 2026-11-30T14:05:00-03:00. */
export function isoLocal(d: Date) {
  const dois = (n: number) => String(n).padStart(2, '0')
  const fuso = -d.getTimezoneOffset()
  const sinal = fuso >= 0 ? '+' : '-'
  const abs = Math.abs(fuso)
  return (
    `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}` +
    `T${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}` +
    `${sinal}${dois(Math.floor(abs / 60))}:${dois(abs % 60)}`
  )
}

export const hoje = () => isoLocal(new Date()).slice(0, 10)

export function somarDias(iso: string, dias: number) {
  const d = dataLocal(iso)
  d.setDate(d.getDate() + dias)
  return isoLocal(d).slice(0, 10)
}

export function diasNoPeriodo({ inicio, fim }: Periodo) {
  return Math.round((dataLocal(fim).getTime() - dataLocal(inicio).getTime()) / 86_400_000) + 1
}

/** O período sem o dia de hoje, que ainda não terminou; null se não sobrar nenhum dia. */
export function diasCompletos(p: Periodo): Periodo | null {
  const ontem = somarDias(hoje(), -1)
  const fim = p.fim > ontem ? ontem : p.fim
  return p.inicio <= fim ? { inicio: p.inicio, fim } : null
}

/** Período do mesmo tamanho, imediatamente antes. */
export function periodoAnterior(p: Periodo): Periodo {
  const dias = diasNoPeriodo(p)
  return { inicio: somarDias(p.inicio, -dias), fim: somarDias(p.inicio, -1) }
}

export const data = (iso: string) => dataLocal(iso).toLocaleDateString('pt-BR')
export const diaMes = (iso: string) => dataLocal(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const paginas = (inicio: number, fim: number) => (inicio === fim ? `p. ${inicio}` : `p. ${inicio}–${fim}`)

export const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`
