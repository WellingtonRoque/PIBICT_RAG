import { useState } from 'react'
import { useBlocker } from 'react-router'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { marcarAlteracoes, temAlteracoes } from '@/lib/alteracoes'

/** Pede confirmação antes de qualquer saída que perderia alterações. */
export function useAvisoSaida() {
  // Trocas de endereço: links do menu e o botão voltar do navegador.
  const bloqueio = useBlocker(({ currentLocation: de, nextLocation: para }) =>
    temAlteracoes() && de.pathname + de.search !== para.pathname + para.search,
  )
  // Ações que não mudam o endereço: trocar cliente, trocar papel, sair da conta.
  const [acao, setAcao] = useState<(() => void) | null>(null)

  function proteger(executar: () => void) {
    if (temAlteracoes()) setAcao(() => executar)
    else executar()
  }

  function ficar() {
    setAcao(null)
    if (bloqueio.state === 'blocked') bloqueio.reset()
  }

  function descartar() {
    marcarAlteracoes(false)
    setAcao(null)
    if (bloqueio.state === 'blocked') bloqueio.proceed()
    acao?.()
  }

  const aviso = (
    <Dialog open={acao !== null || bloqueio.state === 'blocked'} onOpenChange={(aberto) => !aberto && ficar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sair sem salvar?</DialogTitle>
          <DialogDescription>As alterações desta tela ainda não foram salvas e serão perdidas.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="destructive" onClick={descartar}>Descartar alterações</Button>
          <Button onClick={ficar}>Continuar editando</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
  return { proteger, aviso }
}
