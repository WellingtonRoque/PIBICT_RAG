// Cliente escolhido pelo papel "plataforma". Os outros papéis não usam isto:
// o servidor só aceita a escolha depois de conferir o papel.
const CHAVE = 'cliente-escolhido'

export function clienteEscolhido(): string | null {
  return sessionStorage.getItem(CHAVE)
}

export function escolherCliente(id: string | null) {
  if (id) sessionStorage.setItem(CHAVE, id)
  else sessionStorage.removeItem(CHAVE)
}
