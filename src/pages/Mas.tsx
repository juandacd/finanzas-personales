import { Link } from 'react-router-dom'
import { itemsMas } from '@/components/navItems'

/** Página "Más" (móvil): el resto de los módulos como filas grandes. */
export default function Mas() {
  return (
    <section>
      <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Más</h1>
      <ul className="mt-4 space-y-2">
        {itemsMas.map(({ to, label, icon: Icon, descripcion }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex min-h-[64px] items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm hover:bg-slate-50 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 items-center justify-center"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-300">
                <Icon className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium text-slate-900 dark:text-slate-100">{label}</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">{descripcion}</span>
              </span>
              <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
