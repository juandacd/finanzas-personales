import { Link } from 'react-router-dom'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP } from '@/lib/format'
import { useOkMsg } from '@/lib/useOkMsg'
import { EstadoVacio } from '@/components/ui'
import { etiquetaCuenta } from '@/lib/textos'
import AvisoArchivados from '@/components/AvisoArchivados'

export default function Cuentas() {
  const { cuentas, saldos, cargando, error } = useFinanzas()
  const [okMsg] = useOkMsg()
  const activas = cuentas.filter((c) => c.activo)

  return (
    <section>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Cuentas</h1>
        <Link
          to="/transferir"
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          Transferir / Retiro
        </Link>
      </div>

      <AvisoArchivados />

      {okMsg && (
        <p className="mt-4 rounded-lg bg-green-50 dark:bg-green-900/30 px-3 py-2 text-sm font-medium text-green-700 dark:text-green-400" role="status">
          ✓ {okMsg}
        </p>
      )}

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}

      {cargando && !cuentas.length ? (
        <div className="mt-6 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
          Cargando cuentas…
        </div>
      ) : activas.length === 0 ? (
        <EstadoVacio
          titulo="Aún no tienes cuentas"
          texto="Crea la cuenta donde guardas tu plata (banco, efectivo…) para empezar a registrar movimientos."
          configuracion="/configuracion#cuentas"
        />
      ) : (
        <ul className="mt-6 space-y-3">
          {activas.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm"
            >
              <div>
                <p className="font-medium text-slate-900 dark:text-slate-100">{c.nombre}</p>
                <p className="text-xs text-slate-400 dark:text-slate-500">{etiquetaCuenta(c.tipo)}</p>
              </div>
              <p className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                {formatCOP(saldos.cuentas[c.id] ?? 0)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
