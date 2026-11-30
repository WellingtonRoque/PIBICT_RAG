// Diz se a tela aberta tem alterações não salvas. O Layout consulta antes de deixar sair.
let pendentes = false

export const temAlteracoes = () => pendentes

export function marcarAlteracoes(tem: boolean) {
  pendentes = tem
}
