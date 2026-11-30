import { BookOpen, ChartNoAxesColumn, FlaskConical, LayoutDashboard, LogOut, MessagesSquare, Moon, Settings2, Sun } from 'lucide-react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { api, clienteEscolhido, escolherCliente, simulador, usandoMock, type Papel } from '@/api'
import { useAvisoSaida } from '@/components/AvisoSaida'
import { Selecao } from '@/components/Campo'
import { Carregando, Erro, Vazio } from '@/components/Estados'
import { Button } from '@/components/ui/button'
import { NOME_PAPEL, SessaoContexto } from '@/lib/sessao'
import { useTema } from '@/lib/tema'
import { useConsulta } from '@/lib/useConsulta'

const MENU = [
  { para: '/admin', texto: 'Painel', icone: LayoutDashboard },
  { para: '/admin/colecoes', texto: 'Base de conhecimento', icone: BookOpen },
  { para: '/admin/conversas', texto: 'Conversas', icone: MessagesSquare },
  { para: '/admin/relatorios', texto: 'Relatórios', icone: ChartNoAxesColumn },
  { para: '/admin/assistente', texto: 'Assistente', icone: Settings2 },
  { para: '/admin/testar', texto: 'Testar', icone: FlaskConical, soEdicao: true },
]

/** Espaço reservado para a marca da plataforma. */
export function Marca() {
  return (
    <span className="flex items-center gap-2.5 font-heading font-bold">
      <span aria-hidden className="size-6 rounded-md border-2 border-dashed border-input" />
      Plataforma
    </span>
  )
}

export function SeloMock() {
  if (!usandoMock) return null
  return (
    <span className="rounded-md border border-aviso px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-aviso">
      Dados fictícios
    </span>
  )
}

export function BotaoTema() {
  const { escuro, alternar } = useTema()
  return (
    <Button variant="ghost" size="icon" onClick={alternar} aria-label={escuro ? 'Usar modo claro' : 'Usar modo escuro'}>
      {escuro ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  )
}

/** Usuário e, para a plataforma, a lista de clientes (escolhe o primeiro se ainda não houver escolha). */
async function carregarSessao() {
  const usuario = await api.usuario()
  if (usuario.papel !== 'plataforma') return { usuario, clientes: [] }
  const clientes = await api.clientes()
  if (usuario.cliente || clientes.length === 0) return { usuario, clientes }
  escolherCliente(clientes[0].id)
  return { usuario: await api.usuario(), clientes }
}

export function Layout() {
  const navegar = useNavigate()
  const { pathname } = useLocation()
  const consulta = useConsulta(carregarSessao, 'sessao')
  const sessao = consulta.dados
  const usuario = sessao?.usuario
  const [, redesenhar] = useState(0)
  // Entre a troca de papel ou cliente e a resposta do servidor, não mostra dados do anterior.
  const trocando =
    !usuario ||
    (simulador !== null && simulador.papel() !== usuario.papel) ||
    (usuario.papel === 'plataforma' && (usuario.cliente?.id ?? null) !== clienteEscolhido())
  const conteudo = useRef<HTMLElement>(null)
  const menu = useRef<HTMLElement>(null)
  const primeira = useRef(pathname)
  const { proteger, aviso } = useAvisoSaida()

  // No menu horizontal (telas estreitas), deixa o item atual visível.
  useEffect(() => {
    menu.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [pathname, usuario?.papel])

  // Ao trocar de tela, leva o foco (e o leitor de tela) para o conteúdo novo.
  useEffect(() => {
    if (primeira.current === pathname) return
    primeira.current = pathname
    conteudo.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [pathname])

  function aoTrocar() {
    redesenhar((n) => n + 1)
    consulta.recarregar()
    // A coleção aberta é do cliente anterior: volta para a lista.
    if (pathname.startsWith('/admin/colecoes/')) navegar('/admin/colecoes', { replace: true })
  }

  async function sair() {
    await api.sair()
    navegar('/admin/login', { replace: true })
  }

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[232px_minmax(0,1fr)]">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Pular para o conteúdo
      </a>

      <div className="flex flex-col lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:px-3 lg:py-5">
        <div className="flex items-center justify-between px-4 py-2 lg:px-2.5 lg:pb-6">
          <Marca />
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => proteger(sair)} aria-label="Sair">
            <LogOut aria-hidden />
          </Button>
        </div>
        <nav ref={menu} aria-label="Menu principal" className="overflow-x-auto px-2 pb-2 lg:px-0">
          <ul className="flex gap-1 lg:flex-col">
            {MENU.filter((item) => !item.soEdicao || (usuario && usuario.papel !== 'leitura')).map(({ para, texto, icone: Icone }) => (
              <li key={para} className="p-0.5">
                <NavLink
                  to={para}
                  end={para === '/admin'}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-lg px-2.5 py-2 whitespace-nowrap ${
                      isActive
                        ? 'bg-secondary font-semibold text-foreground'
                        : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                    }`
                  }
                >
                  <Icone aria-hidden className="size-4 shrink-0" /> {texto}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto hidden border-t px-2.5 pt-3 text-sm lg:block">
          <p className="truncate font-semibold">{usuario?.nome ?? '…'}</p>
          <p className="truncate text-xs text-muted-foreground">{usuario && `${NOME_PAPEL[usuario.papel]} · ${usuario.cliente?.nome ?? 'nenhum cliente'}`}</p>
          <Button variant="ghost" size="sm" className="mt-2 -ml-2" onClick={() => proteger(sair)}>
            <LogOut aria-hidden /> Sair
          </Button>
        </div>
      </div>

      <main
        id="conteudo"
        ref={conteudo}
        tabIndex={-1}
        className="min-w-0 border-y bg-background px-4 pt-3 pb-10 outline-none lg:m-2 lg:ml-0 lg:rounded-2xl lg:border-x lg:px-7"
      >
        <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
          {usuario?.papel === 'plataforma' && sessao && sessao.clientes.length > 0 && (
            <label className="mr-auto flex items-center gap-2 text-sm">
              <span className="font-medium">Cliente</span>
              <Selecao
                aria-label="Cliente"
                className="max-w-60"
                value={clienteEscolhido() ?? ''}
                onChange={(e) => {
                  const id = e.target.value
                  proteger(() => {
                    escolherCliente(id)
                    aoTrocar()
                  })
                }}
              >
                {sessao.clientes.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </Selecao>
            </label>
          )}
          {simulador && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              Papel de teste
              <Selecao
                aria-label="Papel de teste"
                value={simulador.papel()}
                onChange={(e) => {
                  const papel = e.target.value as Papel
                  proteger(() => {
                    simulador?.mudar(papel)
                    aoTrocar()
                  })
                }}
              >
                {Object.entries(NOME_PAPEL).map(([papel, nome]) => (
                  <option key={papel} value={papel}>{nome}</option>
                ))}
              </Selecao>
            </label>
          )}
          <SeloMock />
          <BotaoTema />
        </div>
        {consulta.erro !== null ? (
          <Erro mensagem={consulta.erro} tentar={consulta.recarregar} />
        ) : trocando || !usuario ? (
          <Carregando />
        ) : usuario.cliente === null ? (
          <Vazio titulo="Nenhum cliente cadastrado" texto="Quando houver um cliente, ele aparece no seletor do topo." />
        ) : (
          <SessaoContexto value={usuario}>
            <Suspense fallback={<Carregando />}>
              {/* A chave faz a tela recomeçar do zero ao trocar de papel ou de cliente. */}
              <Outlet key={`${usuario.papel}|${usuario.cliente.id}`} />
            </Suspense>
          </SessaoContexto>
        )}
      </main>
      {aviso}
    </div>
  )
}
