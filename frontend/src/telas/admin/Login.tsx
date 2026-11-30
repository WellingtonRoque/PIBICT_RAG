import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { api, usandoMock } from '@/api'
import { Campo } from '@/components/Campo'
import { BotaoTema, Marca, SeloMock } from '@/components/Layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function Login() {
  const navegar = useNavigate()
  const local = useLocation()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    document.title = 'Entrar | Plataforma'
  }, [])

  const destino = (local.state as { destino?: string } | null)?.destino ?? '/admin'
  if (api.estaLogado()) return <Navigate to={destino} replace />

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    setEnviando(true)
    try {
      await api.entrar(email, senha)
      navegar(destino, { replace: true })
    } catch (falha) {
      setErro((falha as Error).message)
      setEnviando(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center justify-between">
          <Marca />
          <div className="flex items-center gap-2">
            <SeloMock />
            <BotaoTema />
          </div>
        </div>
        <form onSubmit={enviar} noValidate className="space-y-4 rounded-2xl border bg-background p-7">
          <h1 className="text-2xl leading-tight">Entrar no painel</h1>
          <Campo rotulo="E-mail">
            {(atributos) => (
              <Input {...atributos} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            )}
          </Campo>
          <Campo rotulo="Senha">
            {(atributos) => (
              <Input {...atributos} type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            )}
          </Campo>
          <p role="alert" className="text-sm font-medium text-destructive empty:hidden">{erro}</p>
          <Button type="submit" className="w-full" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </Button>
          {usandoMock && (
            <p className="text-xs text-muted-foreground">
              Login simulado: qualquer e-mail e senha entram. Não use sua senha verdadeira.
            </p>
          )}
        </form>
      </div>
    </main>
  )
}
