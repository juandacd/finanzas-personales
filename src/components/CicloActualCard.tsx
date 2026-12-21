import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useFinanzas } from '@/lib/FinanzasContext'
import { filtrarPorPeriodo, ritmoGastoCiclo, totalesPeriodo } from '@/lib/calculos'
import { aISO, diffDias, estadoPagoEsperado, etiquetasPeriodo, soloFecha, sumarDias } from '@/lib/ciclo'
import { formatCOP } from '@/lib/format'
import { Ayuda } from '@/components/ui'
import { AYUDA_CICLO } from '@/lib/textos'

/** Tarjeta "Ciclo actual" del dashboard. */
export default function CicloActualCard() {
  const { ciclo, frecuenciaPago, movimientos, bolsillos, categorias, config } =
    useFinanzas()
  const esLibre = frecuenciaPago === 'libre'
  // El ciclo en curso puede haber empezado bajo otro régimen: se nombra con el suyo.
  const etiquetas = etiquetasPeriodo(ciclo.frecuencia)

  const datos = useMemo(() => {
    const hoy = new Date()
    const hoyStr = aISO(soloFecha(hoy))
    const hasta = hoyStr < ciclo.fin ? hoyStr : ciclo.fin
    const tot = totalesPeriodo(filtrarPorPeriodo(movimientos, ciclo.inicio, hasta))
    const ritmo = ritmoGastoCiclo(movimientos, bolsillos, hoy, categorias, config)
    const pago = estadoPagoEsperado(movimientos, hoy, categorias, config)
    const diasRestantes = Math.max(0, diffDias(hoyStr, ciclo.fin))
    const ultimos7 = totalesPeriodo(
      filtrarPorPeriodo(movimientos, aISO(sumarDias(hoy, -6)), hoyStr),
    )
    return { tot, ritmo, pago, diasRestantes, ultimos7 }
  }, [ciclo, movimientos, bolsillos, categorias, config])

  const { tot, ritmo, pago, diasRestantes, ultimos7 } = datos
  const esperando = pago.estado === 'en_tolerancia' || pago.estado === 'atrasado'
  const fechaEsperadaTxt = pago.fechaEsperada
    ? (() => {
        const [y, m, d] = pago.fechaEsperada.split('-').map(Number)
        return new Date(y, m - 1, d).toLocaleDateString('es-CO', {
          day: 'numeric',
          month: 'long',
        })
      })()
    : ''
  const titulo = esLibre ? 'Este mes' : `${etiquetas.singular.charAt(0).toUpperCase()}${etiquetas.singular.slice(1)} actual`
  const promedioDia =
    ritmo.diasTranscurridos > 0 ? Math.round(ritmo.gastado / ritmo.diasTranscurridos) : 0

  return (
    <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Ciclo actual <Ayuda texto={AYUDA_CICLO} etiqueta="¿Qué es un ciclo?" />
          </p>
          <p className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
            {titulo} · {ciclo.etiqueta}
          </p>
        </div>
        <span
          className={[
            'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium',
            esperando
              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400'
              : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400',
          ].join(' ')}
        >
          {esperando
            ? 'Esperando tu pago'
            : diasRestantes === 0
              ? 'Último día'
              : `${diasRestantes} ${diasRestantes === 1 ? 'día' : 'días'} restantes`}
        </span>
      </div>

      {esperando && (
        <div
          className={[
            'mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm',
            pago.estado === 'atrasado'
              ? 'border border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
              : 'bg-slate-50 text-slate-600 dark:bg-slate-700/50 dark:text-slate-300',
          ].join(' ')}
        >
          <p>
            {pago.estado === 'atrasado'
              ? `Tu pago lleva ${pago.diasAtraso} ${pago.diasAtraso === 1 ? 'día' : 'días'} de atraso (se esperaba el ${fechaEsperadaTxt}).`
              : `Tu pago esperado era el ${fechaEsperadaTxt}; suele tardar unos días.`}
          </p>
          <Link
            to="/ingreso"
            state={{ pagoPrincipal: true }}
            className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
          >
            Ya me pagaron
          </Link>
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-xs text-slate-400 dark:text-slate-500">Ingresos recibidos</p>
          <p className="font-semibold text-green-700 dark:text-green-400">{formatCOP(tot.ingresos)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400 dark:text-slate-500">Gastado</p>
          <p className="font-semibold text-slate-900 dark:text-slate-100">{formatCOP(tot.egresos)}</p>
        </div>
      </div>

      <div className="mt-3 border-t border-slate-100 dark:border-slate-700/50 pt-3 text-sm text-slate-600 dark:text-slate-400">
        <p>
          Gasto diario promedio: <strong className="text-slate-900 dark:text-slate-100">{formatCOP(promedioDia)}</strong>
        </p>
        <p className="mt-0.5">
          Proyección a fin de {etiquetas.singular}:{' '}
          <strong className="text-slate-900 dark:text-slate-100">{formatCOP(ritmo.proyeccionFinCiclo)}</strong>
        </p>
        {esLibre && (
          <p className="mt-0.5">
            Últimos 7 días (ingresos − gastos):{' '}
            <strong
              className={ultimos7.neto < 0 ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400'}
            >
              {formatCOP(ultimos7.neto)}
            </strong>
          </p>
        )}
      </div>
    </div>
  )
}
