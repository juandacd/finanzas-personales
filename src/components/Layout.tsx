import { Link, NavLink, Outlet } from 'react-router-dom'
import { navItems } from './navItems'
import { IconConfiguracion } from './icons'
import { useAuth } from '@/lib/AuthContext'
import { useTema } from '@/lib/useTema'

/** Icono sol para modo claro. */
function IconSol({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z"
        clipRule="evenodd"
      />
    </svg>
  )
}

/** Icono luna para modo oscuro. */
function IconLuna({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
    </svg>
  )
}

/** Botón de alternar tema. */
function BotonTema() {
  const { oscuro, alternar } = useTema()
  return (
    <button
      type="button"
      onClick={alternar}
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
      aria-label={oscuro ? 'Modo claro' : 'Modo oscuro'}
    >
      {oscuro ? <IconSol className="h-4 w-4" /> : <IconLuna className="h-4 w-4" />}
      <span className="hidden md:inline">{oscuro ? 'Modo claro' : 'Modo oscuro'}</span>
    </button>
  )
}

/** Encabezado superior para móvil con nombre del usuario y cerrar sesión. */
function MobileHeader() {
  const { usuario, logout } = useAuth()
  if (!usuario) return null

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/70 bg-white/80 px-4 py-3 backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/80 md:hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-sm font-bold text-white shadow-xs">
          $
        </span>
        <span className="truncate text-sm font-medium text-slate-600 dark:text-slate-400">
          {usuario.nombre}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Link
          to="/configuracion"
          aria-label="Ajustes"
          className="flex items-center rounded-lg px-2.5 py-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
        >
          <IconConfiguracion className="h-5 w-5" />
        </Link>
        <BotonTema />
        <button
          type="button"
          onClick={logout}
          className="shrink-0 rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 active:bg-slate-200 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:active:bg-slate-600"
        >
          Salir
        </button>
      </div>
    </header>
  )
}

/** Tarjeta con los datos del usuario y botón de cerrar sesión. */
function UsuarioBox() {
  const { usuario, logout } = useAuth()
  if (!usuario) return null

  return (
    <div className="border-t border-slate-200/70 p-3 dark:border-slate-700/70">
      <div className="flex items-center gap-3">
        {usuario.fotoUrl ? (
          <img
            src={usuario.fotoUrl}
            alt=""
            className="h-9 w-9 shrink-0 rounded-full ring-1 ring-slate-200 dark:ring-slate-600"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
            {usuario.nombre.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {usuario.nombre}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">{usuario.email}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={logout}
        className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200 dark:active:bg-slate-600"
      >
        Cerrar sesión
      </button>
    </div>
  )
}

/**
 * Layout base de la aplicación.
 * - En escritorio (md+): barra de navegación lateral fija a la izquierda.
 * - En móvil: barra de navegación inferior fija.
 */
export default function Layout() {
  return (
    <div className="min-h-full overflow-x-hidden bg-canvas text-slate-800 dark:bg-slate-900 dark:text-slate-200">
      {/* Navegación lateral (escritorio) — material translúcido con desenfoque */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:flex md:w-60 md:flex-col md:border-r md:border-slate-200/70 md:bg-white/80 md:backdrop-blur-xl dark:md:border-slate-700/70 dark:md:bg-slate-900/80">
        <div className="flex items-center gap-2.5 px-6 py-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-lg font-bold text-white shadow-xs">
            $
          </span>
          <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Mis Finanzas
          </span>
        </div>
        <nav className="flex-1 space-y-0.5 px-3 py-2">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                [
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
                  isActive
                    ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'
                    : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700/50 dark:hover:text-slate-200',
                ].join(' ')
              }
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="px-3 py-2">
          <BotonTema />
        </div>
        <UsuarioBox />
      </aside>

      {/* Contenido principal */}
      <div className="md:pl-60">
        {/* Encabezado (móvil): muestra el usuario, ya que la barra inferior
            está ocupada por la navegación. */}
        <MobileHeader />
        <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-10">
          <Outlet />
        </main>
      </div>

      {/* Navegación inferior (móvil): material translúcido + área segura.
          Scroll horizontal para que quepan todos los destinos. */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex overflow-x-auto border-t border-slate-200/70 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/85 md:hidden">
        {navItems.map(({ to, corto, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              [
                'flex shrink-0 basis-[19%] flex-col items-center gap-1 px-1 pb-2 pt-2.5 font-medium transition-colors',
                isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300',
              ].join(' ')
            }
          >
            <Icon className="h-[22px] w-[22px] shrink-0" />
            <span className="text-center text-[10px] leading-none">{corto}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
