import { useFinanzas } from '@/lib/FinanzasContext'
import { cicloActual, resumenCicloBolsillo } from '@/lib/calculos'
import { gastoMesVsPromedio } from '@/lib/autonomia'
import { etiquetasPeriodo } from '@/lib/ciclo'
import { formatCOP } from '@/lib/format'
import {
  AYUDA_BOLSILLO,
  AYUDA_COINCIDEN,
  AYUDA_RESERVADO,
  TEXTO_COINCIDEN,
  etiquetaBolsillo,
  textoNoCoinciden,
} from '@/lib/textos'
import { Ayuda, EstadoVacio } from '@/components/ui'
import type { BolsilloRow } from '@/types/sheets'

export default function Bolsillos() {
  const {
    bolsillos,
    saldos,
    total,
    cuadre,
    movimientos,
    categorias,
    reservas,
    disponibleReal,
    config,
    cargando,
    error,
  } = useFinanzas()
  // Los bolsillos tipo "meta" se gestionan en la página Metas, no aquí.
  const activos = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  // Ciclo anclado al ingreso de pago principal (ver `cicloActual`), no al calendario.
  const ciclo = cicloActual(movimientos, new Date(), categorias, config)

  return (
    <section>
      <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
        Bolsillos
        <Ayuda texto={AYUDA_BOLSILLO} etiqueta="¿Qué es un bolsillo?" />
      </h1>

      {/* Resumen: total + cuadre */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 shadow-sm">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Saldo total
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{formatCOP(total)}</p>
        </div>
        {cuadre.cuadrado ? (
          <span className="rounded-lg bg-green-50 dark:bg-green-900/30 px-3 py-1.5 text-sm font-medium text-green-700 dark:text-green-400">
            {TEXTO_COINCIDEN}
          </span>
        ) : (
          <span className="rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-1.5 text-sm font-medium text-red-700 dark:text-red-400">
            {textoNoCoinciden(formatCOP(Math.abs(cuadre.diferencia)))}
            <Ayuda texto={AYUDA_COINCIDEN} etiqueta="¿Qué significa que no coincidan?" />
          </span>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}

      {cargando && !bolsillos.length ? (
        <div className="mt-6 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
          Cargando bolsillos…
        </div>
      ) : activos.length === 0 ? (
        <EstadoVacio
          titulo="Aún no tienes bolsillos"
          texto="Un bolsillo es como un sobre: apartas una parte de cada ingreso para algo. Crea el primero para repartir tu dinero."
          accion={{ to: '/ingreso', texto: 'Registrar un ingreso' }}
          configuracion="/configuracion#bolsillos"
        />
      ) : (
        <ul className="mt-6 space-y-3">
          {activos.map((b) => (
            <li
              key={b.id}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 shadow-sm"
            >
              <div className="flex items-center gap-4">
                <span
                  className="h-10 w-10 shrink-0 rounded-full"
                  style={{ backgroundColor: b.color }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {b.nombre}
                    </p>
                    <span className="rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {b.porcentaje}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 dark:text-slate-500">{etiquetaBolsillo(b.tipo)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {formatCOP(saldos.bolsillos[b.id] ?? 0)}
                  </p>
                  {(reservas[b.id] ?? 0) > 0 && (
                    <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                      Disponible {formatCOP(disponibleReal[b.id] ?? 0)}
                    </p>
                  )}
                </div>
              </div>

              {(reservas[b.id] ?? 0) > 0 && (
                <p className="mt-2 rounded-md bg-amber-50 dark:bg-amber-900/30 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400">
                  Reservado para pagos fijos: {formatCOP(reservas[b.id] ?? 0)}
                  <Ayuda texto={AYUDA_RESERVADO} etiqueta="¿Qué es lo reservado para pagos fijos?" />
                </p>
              )}

              {b.tipo === 'gasto' && (
                <Velocimetro
                  bolsillo={b}
                  movimientos={movimientos}
                  ciclo={ciclo}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Velocimetro({
  bolsillo,
  movimientos,
  ciclo,
}: {
  bolsillo: BolsilloRow
  movimientos: ReturnType<typeof useFinanzas>['movimientos']
  ciclo: ReturnType<typeof cicloActual>
}) {
  // Se etiqueta con el régimen del PROPIO ciclo, no con el de hoy.
  const etiquetas = etiquetasPeriodo(ciclo.frecuencia)
  const { ingresado, gastado } = resumenCicloBolsillo(
    movimientos,
    bolsillo.id,
    ciclo.inicio,
    ciclo.fin,
  )
  // Presupuesto del ciclo = lo que entró al bolsillo en el ciclo.
  const presupuesto = ingresado
  const pct =
    presupuesto > 0 ? Math.min(100, Math.round((gastado / presupuesto) * 100)) : 0
  const excedido = presupuesto > 0 && gastado > presupuesto
  // Sin ingreso en el ciclo (p. ej. ingresos variables): compara con el promedio.
  const comparacion =
    presupuesto > 0 ? null : gastoMesVsPromedio(movimientos, bolsillo.id, new Date())

  return (
    <div className="mt-4 border-t border-slate-100 dark:border-slate-700/50 pt-3">
      {comparacion ? (
        <>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Gasto de este mes</span>
            <span>
              {comparacion.promedio3Meses > 0
                ? `${Math.round((comparacion.mesActual / comparacion.promedio3Meses) * 100)}% del promedio`
                : 'sin historial'}
            </span>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700" role="progressbar" aria-valuenow={comparacion.promedio3Meses > 0 ? Math.min(100, Math.round((comparacion.mesActual / comparacion.promedio3Meses) * 100)) : 0} aria-valuemin={0} aria-valuemax={100} aria-label="Gasto de este mes frente al promedio">
            <div
              className={
                comparacion.promedio3Meses > 0 && comparacion.mesActual > comparacion.promedio3Meses
                  ? 'h-full bg-amber-500'
                  : 'h-full bg-brand-500'
              }
              style={{
                width: `${
                  comparacion.promedio3Meses > 0
                    ? Math.min(100, Math.round((comparacion.mesActual / comparacion.promedio3Meses) * 100))
                    : 0
                }%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {comparacion.mesesConGasto > 0 ? (
              <>
                Llevas {formatCOP(comparacion.mesActual)} este mes; tu promedio de los
                últimos 3 meses es {formatCOP(Math.round(comparacion.promedio3Meses))}.
              </>
            ) : (
              <>
                Llevas {formatCOP(comparacion.mesActual)} este mes. Aún no hay meses
                anteriores con gasto para comparar.
              </>
            )}
          </p>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Gasto {etiquetas.articulo === 'la' ? 'de la' : 'del'} {etiquetas.singular} ({ciclo.etiqueta})</span>
            <span>{`${pct}%`}</span>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700" role="progressbar" aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Gasto del ciclo">
            <div
              className={excedido ? 'h-full bg-red-500' : 'h-full bg-brand-500'}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Gastado {formatCOP(gastado)} de {formatCOP(presupuesto)} que ingresó
            {excedido && (
              <span className="font-medium text-red-600 dark:text-red-400"> · te pasaste</span>
            )}
          </p>
        </>
      )}
    </div>
  )
}
