// Cores do assistente (white-label): cada cliente escolhe, e o texto por cima se adapta.

export const corValida = (cor: string) => /^#[0-9a-f]{6}$/i.test(cor)

function luminancia(cor: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(cor.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Preto ou branco, o que tiver mais contraste (sempre acima de 4,5:1). */
export function textoSobre(cor: string) {
  const l = luminancia(cor)
  return 1.05 / (l + 0.05) > (l + 0.05) / 0.05 ? '#ffffff' : '#000000'
}
