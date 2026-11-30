// Quem está "logado" no mock. O papel é trocado pelo seletor de teste no topo da tela.
import { clienteEscolhido, escolherCliente } from '../cliente'
import { ErroApi, type Papel } from '../tipos'
import clientes from './fixtures/clientes.json'
import usuarios from './fixtures/usuarios.json'

const CHAVE_LOGIN = 'mock-logado'
const CHAVE_PAPEL = 'mock-papel'

export function papelSimulado(): Papel {
  const salvo = sessionStorage.getItem(CHAVE_PAPEL)
  return usuarios.some((u) => u.papel === salvo) ? (salvo as Papel) : 'plataforma'
}

export function simularPapel(papel: Papel) {
  sessionStorage.setItem(CHAVE_PAPEL, papel)
  escolherCliente(null) // só a plataforma escolhe cliente
}

export const estaLogado = () => sessionStorage.getItem(CHAVE_LOGIN) === 'sim'

export function entrar() {
  sessionStorage.setItem(CHAVE_LOGIN, 'sim')
}

export function sair() {
  sessionStorage.removeItem(CHAVE_LOGIN)
  escolherCliente(null)
}

export function usuarioLogado() {
  const usuario = usuarios.find((u) => u.papel === papelSimulado())
  if (!usuario || !estaLogado()) throw new ErroApi('nao_autenticado', 'Entre de novo para continuar.')
  return { ...usuario, papel: usuario.papel as Papel }
}

/** Mesma regra do contrato: só a plataforma escolhe; os outros usam o próprio cliente. */
function clienteOuNulo(): string | null {
  const usuario = usuarioLogado()
  const escolhido = clienteEscolhido()
  if (usuario.papel === 'plataforma') return clientes.some((c) => c.id === escolhido) ? escolhido : null
  if (escolhido) throw new ErroApi('sem_permissao', 'Seu papel não permite escolher o cliente.')
  return usuario.cliente_id
}

export function clienteAtual(): string {
  const id = clienteOuNulo()
  if (!id) throw new ErroApi('escolha_cliente', 'Escolha um cliente no topo da página.')
  return id
}

export const dadosDoCliente = () => clientes.find((c) => c.id === clienteOuNulo())

export function listarClientes() {
  if (usuarioLogado().papel !== 'plataforma') throw new ErroApi('sem_permissao', 'Só a plataforma vê todos os clientes.')
  return clientes.map(({ id, nome, slug }) => ({ id, nome, slug }))
}

export const veCusto = () => usuarioLogado().papel === 'plataforma'

export function exigirEdicao() {
  if (usuarioLogado().papel === 'leitura') throw new ErroApi('sem_permissao', 'Seu papel permite só consultar.')
}
