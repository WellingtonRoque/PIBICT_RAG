import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, createRoutesFromElements, Navigate, Outlet, Route, RouterProvider, useLocation } from 'react-router'
import { api } from '@/api'
import { Carregando } from '@/components/Estados'
import { Layout } from '@/components/Layout'

// lazy: o código de cada tela só é baixado quando ela é aberta.
const Login = lazy(() => import('@/telas/admin/Login'))
const Painel = lazy(() => import('@/telas/admin/Painel'))
const Colecoes = lazy(() => import('@/telas/admin/Colecoes'))
const Conversas = lazy(() => import('@/telas/admin/Conversas'))
const Relatorios = lazy(() => import('@/telas/admin/Relatorios'))
const Colecao = lazy(() => import('@/telas/admin/Colecao'))
const Assistente = lazy(() => import('@/telas/admin/Assistente'))
const Testar = lazy(() => import('@/telas/admin/Testar'))

/** Sem login, manda para a tela de login e depois volta para a tela pedida. */
function ExigeLogin({ children }: { children: ReactNode }) {
  const local = useLocation()
  if (!api.estaLogado()) {
    return <Navigate to="/admin/login" replace state={{ destino: local.pathname + local.search }} />
  }
  return children
}

// O roteador "de dados" é o que permite bloquear a saída de uma tela (useBlocker, no AvisoSaida).
const roteador = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<Suspense fallback={<Carregando />}><Outlet /></Suspense>}>
      <Route path="/admin/login" element={<Login />} />
      <Route path="/admin" element={<ExigeLogin><Layout /></ExigeLogin>}>
        <Route index element={<Painel />} />
        <Route path="colecoes" element={<Colecoes />} />
        <Route path="colecoes/:id" element={<Colecao />} />
        <Route path="conversas" element={<Conversas />} />
        <Route path="relatorios" element={<Relatorios />} />
        <Route path="assistente" element={<Assistente />} />
        <Route path="testar" element={<Testar />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
      {/* O chat do usuário final ("/") é da Etapa 8; por enquanto abre o painel. */}
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Route>,
  ),
)

export default function App() {
  return <RouterProvider router={roteador} />
}
