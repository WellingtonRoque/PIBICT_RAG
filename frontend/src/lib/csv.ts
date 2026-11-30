// CSV que abre direto no Excel em português: separador ";", vírgula decimal e UTF-8 com BOM.
type Valor = string | number | null

function celula(valor: Valor) {
  if (valor === null) return ''
  if (typeof valor === 'number') return String(valor).replace('.', ',')
  // Texto de usuário que comece como fórmula (=, +, -, @) seria executado pela planilha:
  // o apóstrofo na frente faz virar texto comum.
  const seguro = /^\s*[=+\-@]/.test(valor) || /^[\t\r\n]/.test(valor) ? `'${valor}` : valor
  return `"${seguro.replaceAll('"', '""')}"`
}

export function montarCsv(titulos: string[], linhas: Valor[][]) {
  return '﻿' + [titulos, ...linhas].map((linha) => linha.map(celula).join(';')).join('\r\n') + '\r\n'
}

export function baixarCsv(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
