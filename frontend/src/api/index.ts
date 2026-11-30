// Único ponto de entrada das telas: import { api } from '@/api'
import { apiMock } from './mock'
import { papelSimulado, simularPapel } from './mock/sessao'
import { apiReal } from './real'
import type { Api } from './tipos'

// Sem a variável, usa o mock: assim o projeto abre sem configuração, sempre com o selo na tela.
// Na Etapa 7, definir VITE_USE_MOCK=false.
export const usandoMock = import.meta.env.VITE_USE_MOCK !== 'false'

export const api: Api = usandoMock ? apiMock : apiReal

/** Troca de papel para testes: só existe no mock. */
export const simulador = usandoMock ? { papel: papelSimulado, mudar: simularPapel } : null

export { clienteEscolhido, escolherCliente } from './cliente'
export * from './tipos'
