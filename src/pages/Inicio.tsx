import { Link } from 'react-router-dom'
import { useFinanzas, type ProximoPago } from '@/lib/FinanzasContext'
import type { EstadoPago } from '@/lib/calculos'
import { formatCOP, formatFecha } from '@/lib/format'
import { Ayuda } from '@/components/ui'
import { AYUDA_COINCIDEN, TEXTO_COINCIDEN, textoNoCoinciden } from '@/lib/textos'
import { patrimonioNeto } from '@/lib/deudas'
import AutonomiaCard from '@/components/AutonomiaCard'
import CicloActualCard from '@/components/CicloActualCard'
import PrimerosPasos from '@/components/onboarding/PrimerosPasos'
import AvisoArchivados from '@/components/AvisoArchivados'
import { useAuth } from '@/lib/AuthContext'
import { saludoInicio } from '@/lib/onboarding'
import { useOkMsg } from '@/lib/useOkMsg'

/** Página de inicio / dashboard mínimo. */
export default function Inicio() {
  const [okMsg] = useOkMsg()
  const {
    bolsillos,
    saldos,
    total,
    cuadre,
    proximosPagos,
    metas,
    prestamos,
    totalPorCobrar,
    deudas,
    totalPorPagar,
    cargando,
    error,
    movimientos,
  } = useFinanzas()
  const { usuario } = useAuth()
  const activos = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const metasActivas = metas.filter((m) => !m.progreso.cumplida).slice(0, 3)

  const prestamosPendientes = prestamos.filter((p) => p.estado !== 'pagado')
  const prestamosTop = prestamosPendientes.slice(0, 3)
  const deudasPendientes = deudas.filter((d) => d.estado !== 'pagada')
  const deudasTop = deudasPendientes.slice(0, 3)

  // Pagos que requieren atención (vencidos, hoy o dentro de 7 días).
  const pendientes = proximosPagos.filter((p) => p.diasRestantes <= 7)
  const totalPendiente = pendientes.reduce(
    (acc, p) => acc + (Number(p.gasto.monto) || 0),
    0,
  )

  return (
    <section>
      <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100">Mis Finanzas</h1>
      <p className="mt-1 text-slate-600 dark:text-slate-400">
        {saludoInicio(usuario?.nombre, movimientos.length > 0)}. Este es el resumen de tu dinero.
      </p>

      <PrimerosPasos />
      <AvisoArchivados />

      {okMsg && (
        <p className="mt-4 rounded-lg bg-green-50 dark:bg-green-900/30 px-3 py-2 text-sm font-medium text-green-700 dark:text-green-400" role="status">
          ✓ {okMsg}
        </p>
      )}

      {error && (
        <p className="mt-6 rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}

      {cargando && !bolsillos.length ? (
        <div className="mt-8 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
          Cargando…
        </div>
      ) : (
        <>
          {/* Patrimonio total */}
          <div className="mt-6 rounded-2xl bg-brand-500 p-6 text-white shadow-sm">
            <p className="text-sm text-brand-50">Patrimonio líquido</p>
            <p className="mt-1 text-3xl font-bold">{formatCOP(total)}</p>
            <p className="mt-2 text-xs text-brand-50">
              {cuadre.cuadrado
                ? TEXTO_COINCIDEN
                : textoNoCoinciden(formatCOP(Math.abs(cuadre.diferencia)))}
              {!cuadre.cuadrado && (
                <Ayuda texto={AYUDA_COINCIDEN} etiqueta="¿Qué significa que no coincidan?" />
              )}
            </p>
            {(totalPorCobrar > 0 || totalPorPagar > 0) && (
              <p className="mt-2 border-t border-white/20 pt-2 text-xs text-brand-50">
                Patrimonio neto ={' '}
                <strong>{formatCOP(patrimonioNeto(total, totalPorCobrar, totalPorPagar))}</strong>{' '}
                <span className="opacity-80">
                  (líquido + te deben − debes · dato informativo, no es tu saldo)
                </span>
              </p>
            )}
          </div>

          {/* Ciclo actual */}
          <CicloActualCard />

          {/* ¿Cuánto me alcanza? (ingresos variables, pago muy atrasado o activado) */}
          <AutonomiaCard />

          {/* Te deben (préstamos por cobrar) — NO forma parte del saldo real */}
          {prestamosPendientes.length > 0 && (
            <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">
                    Te deben
                  </p>
                  <p className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {formatCOP(totalPorCobrar)}
                  </p>
                  <span className="mt-1 inline-block rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    No incluido en tu saldo
                  </span>
                </div>
                <Link
                  to="/prestamos"
                  className="shrink-0 text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
                >
                  Ver todos
                </Link>
              </div>

              <ul className="mt-3 space-y-2">
                {prestamosTop.map(({ prestamo, pendiente, estado }) => {
                  const vencido = estado === 'vencido'
                  return (
                    <li
                      key={prestamo.id}
                      className={[
                        'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm',
                        vencido ? 'border-red-300 bg-red-50 dark:bg-red-900/30' : 'border-slate-100 dark:border-slate-700/50',
                      ].join(' ')}
                    >
                      <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-200">
                        {prestamo.persona}
                        {vencido && (
                          <span className="ml-2 rounded-full bg-red-100 dark:bg-red-900/40 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-400">
                            Vencido
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-semibold text-slate-900 dark:text-slate-100">
                        {formatCOP(pendiente)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {/* Debes (deudas por pagar) — NO está descontado del saldo real */}
          {deudasPendientes.length > 0 && (
            <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">
                    Debes
                  </p>
                  <p className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {formatCOP(totalPorPagar)}
                  </p>
                  <span className="mt-1 inline-block rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    No descontado de tu saldo
                  </span>
                </div>
                <Link
                  to="/deudas"
                  className="shrink-0 text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
                >
                  Ver todas
                </Link>
              </div>

              <ul className="mt-3 space-y-2">
                {deudasTop.map(({ deuda, pendiente, estado }) => {
                  const vencida = estado === 'vencida'
                  return (
                    <li
                      key={deuda.id}
                      className={[
                        'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm',
                        vencida ? 'border-red-300 bg-red-50 dark:bg-red-900/30' : 'border-slate-100 dark:border-slate-700/50',
                      ].join(' ')}
                    >
                      <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-200">
                        {deuda.acreedor}
                        {vencida && (
                          <span className="ml-2 rounded-full bg-red-100 dark:bg-red-900/40 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-400">
                            Vencida
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-semibold text-slate-900 dark:text-slate-100">
                        {formatCOP(pendiente)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {/* Indicador global de pagos próximos (≤ 7 días o vencidos) */}
          {pendientes.length > 0 && (
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-900/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
              Tienes <strong>{pendientes.length}</strong>{' '}
              {pendientes.length === 1 ? 'pago próximo' : 'pagos próximos'} por{' '}
              <strong>{formatCOP(totalPendiente)}</strong> en los próximos 7 días.
            </div>
          )}

          {/* Accesos rápidos */}
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Link
              to="/ingreso"
              className="rounded-xl bg-brand-500 px-4 py-4 text-center text-base font-semibold text-white shadow-sm hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
            >
              + Ingreso
            </Link>
            <Link
              to="/gasto"
              className="rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-4 py-4 text-center text-base font-semibold text-slate-700 dark:text-slate-300 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
            >
              + Gasto
            </Link>
          </div>

          {/* Bolsillos en filas compactas */}
          <h2 className="mb-2 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Bolsillos
          </h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-700/50 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
            {activos.map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className="h-6 w-6 shrink-0 rounded-full"
                  style={{ backgroundColor: b.color }}
                  aria-hidden="true"
                />
                <span className="flex-1 text-sm font-medium text-slate-800 dark:text-slate-200">
                  {b.nombre}
                </span>
                <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatCOP(saldos.bolsillos[b.id] ?? 0)}
                </span>
              </li>
            ))}
          </ul>

          {/* Metas (compacto) */}
          {metasActivas.length > 0 && (
            <>
              <div className="mb-2 mt-8 flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Metas
                </h2>
                <Link to="/metas" className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">
                  Ver todas
                </Link>
              </div>
              <ul className="space-y-2">
                {metasActivas.map((mc) => {
                  const color = mc.bolsillo?.color ?? '#6366f1'
                  return (
                    <li
                      key={mc.meta.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {mc.meta.nombre}
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-slate-500 dark:text-slate-400">
                          {formatCOP(mc.progreso.actual)} / {formatCOP(mc.progreso.objetivo)}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700" role="progressbar" aria-valuenow={Math.round(mc.progreso.porcentaje)} aria-valuemin={0} aria-valuemax={100} aria-label={`Progreso de ${mc.meta.nombre}`}>
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${mc.progreso.porcentaje}%`, backgroundColor: color }}
                        />
                      </div>
                      <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">
                        {mc.progreso.porcentaje.toFixed(0)}%
                      </p>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {/* Próximos pagos */}
          {proximosPagos.length > 0 && (
            <>
              <h2 className="mb-2 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Próximos pagos
              </h2>
              <ul className="space-y-2">
                {proximosPagos.map((p) => (
                  <FilaProximoPago key={p.gasto.id} pago={p} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}

function FilaProximoPago({ pago }: { pago: ProximoPago }) {
  const { gasto, estado, diasRestantes, proximoPago } = pago
  const resaltar = estado === 'vencido' || estado === 'vence_hoy'
  return (
    <li
      className={[
        'flex items-center justify-between gap-3 rounded-xl border p-4 shadow-sm',
        resaltar ? 'border-red-300 bg-red-50 dark:bg-red-900/30' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800',
      ].join(' ')}
    >
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-900 dark:text-slate-100">{gasto.nombre}</p>
        <div className="mt-1 flex items-center gap-2">
          <BadgePago estado={estado} dias={diasRestantes} fecha={proximoPago} />
          <span className="text-sm text-slate-500 dark:text-slate-400">{formatCOP(gasto.monto)}</span>
        </div>
      </div>
      <Link aria-label={`Registrar pago de ${gasto.nombre}`}
        to="/fijos"
        state={{ pagarId: gasto.id, volverA: '/' }}
        className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
      >
        Registrar pago
      </Link>
    </li>
  )
}

function BadgePago({
  estado,
  dias,
  fecha,
}: {
  estado: EstadoPago
  dias: number
  fecha: string
}) {
  const estilos: Record<EstadoPago, string> = {
    vencido: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400',
    vence_hoy: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400',
    proximo: 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400',
    futuro: 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400',
  }
  const texto =
    estado === 'vencido'
      ? 'Vencido'
      : estado === 'vence_hoy'
        ? 'Vence hoy'
        : estado === 'proximo'
          ? `En ${dias} ${dias === 1 ? 'día' : 'días'}`
          : formatFecha(fecha)
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${estilos[estado]}`}>
      {texto}
    </span>
  )
}
