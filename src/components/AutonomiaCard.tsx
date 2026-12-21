import { useMemo, useState } from 'react'
import { useFinanzas } from '@/lib/FinanzasContext'
import { calcularAutonomia } from '@/lib/autonomia'
import { aISO, estadoPagoEsperado, regimenEn, soloFecha } from '@/lib/ciclo'
import { formatCOP } from '@/lib/format'

/** Escala de la barra: 6 meses = barra llena. */
const MESES_BARRA = 6

function textoMeses(m: number): string {
  const r = Math.round(m * 10) / 10
  return `${r.toLocaleString('es-CO', { maximumFractionDigits: 1 })} ${r === 1 ? 'mes' : 'meses'}`
}

function Barra({ meses }: { meses: number }) {
  const color =
    meses < 1 ? 'bg-red-500' : meses < 3 ? 'bg-amber-500' : 'bg-brand-500'
  return (
    <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700" role="progressbar" aria-valuenow={Math.round(Math.min(100, (meses / MESES_BARRA) * 100))} aria-valuemin={0} aria-valuemax={100} aria-label="Meses de gasto que cubre tu dinero">
      <div
        className={`h-full ${color}`}
        style={{ width: `${Math.min(100, (meses / MESES_BARRA) * 100)}%` }}
      />
    </div>
  )
}

/**
 * "¿Cuánto me alcanza?": se muestra con ingresos variables ('libre'), cuando el
 * pago esperado lleva más de 2 veces la tolerancia de atraso, o si el usuario lo
 * activa (Config `mostrar_autonomia`).
 */
export default function AutonomiaCard() {
  const {
    config,
    movimientos,
    categorias,
    cuentas,
    bolsillos,
    saldos,
    reservas,
    gastosFijos,
    frecuenciaPago,
    configValor,
  } = useFinanzas()
  const [incluirMetas, setIncluirMetas] = useState(false)

  const hoy = new Date()
  const hoyStr = aISO(soloFecha(hoy))
  const pago = estadoPagoEsperado(movimientos, hoy, categorias, config)
  const ventana = regimenEn(config, hoyStr).ventana
  const visible =
    frecuenciaPago === 'libre' ||
    pago.diasAtraso > 2 * ventana ||
    configValor('mostrar_autonomia') === 'true'

  const a = useMemo(
    () =>
      calcularAutonomia({
        movimientos,
        cuentas,
        bolsillos,
        saldos,
        reservas,
        gastosFijos,
        hoy: new Date(),
        incluirMetas,
      }),
    [movimientos, cuentas, bolsillos, saldos, reservas, gastosFijos, incluirMetas],
  )

  if (!visible) return null

  return (
    <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
      <p className="text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">
        ¿Cuánto me alcanza?
      </p>
      <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
        Dinero disponible:{' '}
        <strong className="text-slate-900 dark:text-slate-100">{formatCOP(a.disponible)}</strong>
      </p>

      <div className="mt-3">
        {a.sinGastos || a.mesesRitmo === null ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sin gastos registrados todavía: no hay un ritmo con el que calcular.
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Te alcanza para <strong>{textoMeses(a.mesesRitmo)}</strong> al ritmo actual
              <span className="text-slate-400 dark:text-slate-500">
                {' '}({formatCOP(Math.round(a.gastoMensualPromedio))} al mes)
              </span>
            </p>
            <Barra meses={a.mesesRitmo} />
            {a.pocosDatos && (
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                Estimado con pocos datos ({a.diasDatos} {a.diasDatos === 1 ? 'día' : 'días'} de
                historial).
              </p>
            )}
          </>
        )}
      </div>

      <div className="mt-3">
        {a.mesesFijos === null ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No tienes gastos fijos registrados.
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              <strong>{textoMeses(a.mesesFijos)}</strong> solo cubriendo gastos fijos
              <span className="text-slate-400 dark:text-slate-500">
                {' '}({formatCOP(Math.round(a.comprometidoMensual))} al mes)
              </span>
            </p>
            <Barra meses={a.mesesFijos} />
          </>
        )}
      </div>

      <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-h-[44px] sm:min-h-0">
        <input
          type="checkbox"
          checked={incluirMetas}
          onChange={(e) => setIncluirMetas(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-600"
        />
        Incluir el dinero de mis metas de ahorro
      </label>
    </div>
  )
}
