import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import Layout from './components/Layout'
import Inicio from './pages/Inicio'

// Carga diferida: Inicio (la pantalla de entrada) va en el bundle principal; el
// resto de páginas se descarga al visitarlas por primera vez. Recharts queda en
// su propio chunk (ver manualChunks en vite.config.ts) y solo lo piden las
// páginas que grafican.
const Movimientos = lazy(() => import('./pages/Movimientos'))
const RegistrarIngreso = lazy(() => import('./pages/RegistrarIngreso'))
const RegistrarEgreso = lazy(() => import('./pages/RegistrarEgreso'))
const EditarMovimiento = lazy(() => import('./pages/EditarMovimiento'))
const TransferirCuenta = lazy(() => import('./pages/TransferirCuenta'))
const Bolsillos = lazy(() => import('./pages/Bolsillos'))
const Cuentas = lazy(() => import('./pages/Cuentas'))
const Fijos = lazy(() => import('./pages/Fijos'))
const Estadisticas = lazy(() => import('./pages/Estadisticas'))
const Metas = lazy(() => import('./pages/Metas'))
const Prestamos = lazy(() => import('./pages/Prestamos'))
const Deudas = lazy(() => import('./pages/Deudas'))
const Inversiones = lazy(() => import('./pages/Inversiones'))
const Configuracion = lazy(() => import('./pages/Configuracion'))
const Mas = lazy(() => import('./pages/Mas'))
const Diagnostico = lazy(() => import('./pages/Diagnostico'))
const NoEncontrado = lazy(() => import('./pages/NoEncontrado'))

/** Indicador ligero mientras llega el código de una página. */
function CargandoPagina() {
  return (
    <div className="flex items-center gap-3 py-10 text-sm text-slate-500 dark:text-slate-400">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
      Cargando…
    </div>
  )
}

/** Envuelve una página diferida en su Suspense. */
function pagina(Pagina: LazyExoticComponent<ComponentType>) {
  return (
    <Suspense fallback={<CargandoPagina />}>
      <Pagina />
    </Suspense>
  )
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Inicio /> },
      { path: 'movimientos', element: pagina(Movimientos) },
      { path: 'movimientos/:id/editar', element: pagina(EditarMovimiento) },
      { path: 'ingreso', element: pagina(RegistrarIngreso) },
      { path: 'gasto', element: pagina(RegistrarEgreso) },
      { path: 'transferir', element: pagina(TransferirCuenta) },
      { path: 'bolsillos', element: pagina(Bolsillos) },
      { path: 'cuentas', element: pagina(Cuentas) },
      { path: 'fijos', element: pagina(Fijos) },
      { path: 'estadisticas', element: pagina(Estadisticas) },
      { path: 'metas', element: pagina(Metas) },
      { path: 'prestamos', element: pagina(Prestamos) },
      { path: 'deudas', element: pagina(Deudas) },
      { path: 'inversiones', element: pagina(Inversiones) },
      { path: 'configuracion', element: pagina(Configuracion) },
      { path: 'mas', element: pagina(Mas) },
      { path: 'diagnostico', element: pagina(Diagnostico) },
      { path: '*', element: pagina(NoEncontrado) },
    ],
  },
])
