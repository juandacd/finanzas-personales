import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { deleteRowById, deleteRowsByIds, updateRowById } from '@/lib/sheets'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP, formatFecha } from '@/lib/format'
import { ETIQUETA_MOVIMIENTO } from '@/lib/textos'
import { Modal } from '@/components/ui'
import { movimientoEnlazado, nombreDestino, planBorrarPagoFijo } from '@/lib/enlaces'
import type { MovimientoRow, TipoMovimiento } from '@/types/sheets'

interface EstiloTipo {
  etiqueta: string
  icono: string
  color: string
  /** Signo aplicado al monto: 1 positivo (verde), -1 negativo (rojo), 0 neutro. */
  signo: 1 | -1 | 0
}

const ESTILOS: Record<TipoMovimiento, EstiloTipo> = {
  ingreso: { etiqueta: ETIQUETA_MOVIMIENTO.ingreso, icono: '↑', color: 'text-green-600 dark:text-green-400', signo: 1 },
  egreso: { etiqueta: ETIQUETA_MOVIMIENTO.egreso, icono: '↓', color: 'text-red-600 dark:text-red-400', signo: -1 },
  transferencia_cuenta: {
    etiqueta: ETIQUETA_MOVIMIENTO.transferencia_cuenta,
    icono: '↔',
    color: 'text-blue-600 dark:text-blue-400',
    signo: 0,
  },
  transferencia_bolsillo: {
    etiqueta: ETIQUETA_MOVIMIENTO.transferencia_bolsillo,
    icono: '⇄',
    color: 'text-purple-600 dark:text-purple-400',
    signo: 0,
  },
  ajuste: { etiqueta: ETIQUETA_MOVIMIENTO.ajuste, icono: '⚙', color: 'text-slate-500 dark:text-slate-400', signo: 0 },
  prestamo_otorgado: {
    etiqueta: ETIQUETA_MOVIMIENTO.prestamo_otorgado,
    icono: '↗',
    color: 'text-orange-600 dark:text-orange-400',
    signo: -1,
  },
  prestamo_devuelto: {
    etiqueta: ETIQUETA_MOVIMIENTO.prestamo_devuelto,
    icono: '↙',
    color: 'text-teal-600 dark:text-teal-400',
    signo: 1,
  },
  inversion_realizada: {
    etiqueta: ETIQUETA_MOVIMIENTO.inversion_realizada,
    icono: '↗',
    color: 'text-orange-600 dark:text-orange-400',
    signo: -1,
  },
  inversion_retorno: {
    etiqueta: ETIQUETA_MOVIMIENTO.inversion_retorno,
    icono: '↙',
    color: 'text-teal-600 dark:text-teal-400',
    signo: 1,
  },
  deuda_recibida: {
    etiqueta: ETIQUETA_MOVIMIENTO.deuda_recibida,
    icono: '↙',
    color: 'text-indigo-600 dark:text-indigo-400',
    signo: 1,
  },
  deuda_pagada: {
    etiqueta: ETIQUETA_MOVIMIENTO.deuda_pagada,
    icono: '↗',
    color: 'text-rose-600 dark:text-rose-400',
    signo: -1,
  },
}

export default function Movimientos() {
  const location = useLocation()
  const stateMsg = (location.state as { okMsg?: string } | null)?.okMsg ?? null
  const [okMsg, setOkMsg] = useState<string | null>(stateMsg)

  const {
    movimientos,
    bolsillos,
    gastosFijos,
    nombreDe,
    refrescar,
    quitarMovimientosLocal,
    cargando,
    error,
  } = useFinanzas()

  const [filtroTipo, setFiltroTipo] = useState<'' | TipoMovimiento>('')
  const [filtroBolsillo, setFiltroBolsillo] = useState('')
  const [confirmar, setConfirmar] = useState<MovimientoRow | null>(null)
  const [borrando, setBorrando] = useState(false)
  const [errorBorrar, setErrorBorrar] = useState<string | null>(null)

  const lista = useMemo(() => {
    return movimientos
      .filter((m) => (filtroTipo ? m.tipo === filtroTipo : true))
      .filter((m) =>
        filtroBolsillo
          ? m.bolsillo_id === filtroBolsillo ||
            m.bolsillo_destino_id === filtroBolsillo
          : true,
      )
      .slice()
      .sort((a, b) => {
        const fa = (a.fecha || '').slice(0, 10)
        const fb = (b.fecha || '').slice(0, 10)
        if (fa !== fb) return fa < fb ? 1 : -1
        return a.id < b.id ? 1 : -1
      })
  }, [movimientos, filtroTipo, filtroBolsillo])

  const grupoDe = (m: MovimientoRow): MovimientoRow[] =>
    m.grupo_id ? movimientos.filter((x) => x.grupo_id === m.grupo_id) : [m]

  // Pago de un gasto fijo: se puede borrar solo si el gasto fijo se deja coherente.
  const enlaceConfirmar = confirmar ? movimientoEnlazado(confirmar) : null
  const planPagoFijo =
    confirmar && enlaceConfirmar?.destino === '/fijos'
      ? planBorrarPagoFijo(
          gastosFijos.find((g) => g.id === confirmar.gasto_fijo_id),
          confirmar,
          movimientos,
        )
      : null

  async function borrar(soloEste: boolean) {
    if (!confirmar) return
    setBorrando(true)
    setErrorBorrar(null)
    try {
      let borrados: string[] = [confirmar.id]
      if (enlaceConfirmar?.enlazado) {
        // Defensa: los enlazados solo se borran desde su página, salvo el pago de
        // un gasto fijo, que restaura su último/próximo pago antes de borrarse.
        if (!planPagoFijo || planPagoFijo.accion === 'bloqueado') {
          setErrorBorrar(
            planPagoFijo?.accion === 'bloqueado'
              ? planPagoFijo.motivo
              : (enlaceConfirmar.motivo ?? 'Este movimiento no se puede borrar aquí.'),
          )
          return
        }
        if (planPagoFijo.accion === 'restaurar') {
          const gf = gastosFijos.find((g) => g.id === confirmar.gasto_fijo_id)
          if (gf) {
            await updateRowById('GastosFijos', gf.id, {
              ...gf,
              ultimo_pago: planPagoFijo.ultimo_pago,
              proximo_pago: planPagoFijo.proximo_pago,
            })
          }
        }
        await deleteRowById('Movimientos', confirmar.id)
      } else if (!soloEste && confirmar.grupo_id) {
        const ids = grupoDe(confirmar).map((m) => m.id)
        await deleteRowsByIds('Movimientos', ids)
        borrados = ids
      } else {
        await deleteRowById('Movimientos', confirmar.id)
      }
      // Solo tras el borrado exitoso: se quita de la lista al instante y se
      // reconcilia en segundo plano (incluye el gasto fijo restaurado, si hubo).
      quitarMovimientosLocal(borrados)
      setConfirmar(null)
      setOkMsg('Movimiento eliminado.')
      void refrescar({ enSegundoPlano: true })
    } catch (e) {
      setErrorBorrar(
        e instanceof Error ? e.message : 'No se pudo borrar el movimiento.',
      )
    } finally {
      setBorrando(false)
    }
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Movimientos</h1>
        <div className="flex gap-2">
          <Link
            to="/ingreso"
            className="rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
          >
            + Ingreso
          </Link>
          <Link
            to="/gasto"
            className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
          >
            + Gasto
          </Link>
        </div>
      </div>

      {okMsg && (
        <p className="mt-4 rounded-lg bg-green-50 dark:bg-green-900/30 px-3 py-2 text-sm font-medium text-green-700 dark:text-green-400" role="status">
          ✓ {okMsg}
        </p>
      )}

      {/* Filtros */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
        <select aria-label="Filtrar por tipo de movimiento"
          value={filtroTipo}
          onChange={(e) => setFiltroTipo(e.target.value as '' | TipoMovimiento)}
          className="min-w-0 rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-base sm:text-sm focus:border-brand-500 focus:outline-none dark:bg-slate-700 dark:text-slate-100"
        >
          <option value="">Todos los tipos</option>
          <option value="ingreso">Ingresos</option>
          <option value="egreso">Gastos</option>
          <option value="transferencia_cuenta">Transf. cuenta</option>
          <option value="transferencia_bolsillo">Transf. bolsillo</option>
          <option value="ajuste">Ajustes</option>
          <option value="deuda_recibida">Deudas recibidas</option>
          <option value="deuda_pagada">Pagos de deuda</option>
        </select>
        <select aria-label="Filtrar por bolsillo"
          value={filtroBolsillo}
          onChange={(e) => setFiltroBolsillo(e.target.value)}
          className="min-w-0 rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-base sm:text-sm focus:border-brand-500 focus:outline-none dark:bg-slate-700 dark:text-slate-100"
        >
          <option value="">Todos los bolsillos</option>
          {bolsillos.filter((b) => b.activo).map((b) => (
            <option key={b.id} value={b.id}>
              {b.nombre}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}

      {cargando && !movimientos.length ? (
        <div className="mt-6 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
          Cargando movimientos…
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {lista.map((m) => {
            const est = ESTILOS[m.tipo]
            const signo = est.signo
            const prefijo = signo > 0 ? '+' : signo < 0 ? '−' : ''
            const colorMonto =
              signo > 0
                ? 'text-green-600 dark:text-green-400'
                : signo < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-700 dark:text-slate-300'
            return (
              <li
                key={m.id}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-base font-bold ${est.color}`}>
                        {est.icono}
                      </span>
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {m.descripcion || nombreDe(m.categoria_id) || est.etiqueta}
                      </p>
                      {m.origen === 'complemento_pago' && (
                        <span className="shrink-0 rounded-full bg-brand-50 dark:bg-brand-900/30 px-2 py-0.5 text-[10px] font-medium text-brand-700 dark:text-brand-300">
                          Complemento
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {formatFecha((m.fecha || '').slice(0, 10))} · {est.etiqueta}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {descripcionMov(m, nombreDe)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`font-semibold ${colorMonto}`}>
                      {prefijo}
                      {formatCOP(m.monto)}
                    </p>
                    {(() => {
                      const enl = movimientoEnlazado(m)
                      // Los enlazados no se editan aquí; solo el pago de un gasto
                      // fijo se puede borrar (restaura el gasto fijo).
                      const puedeBorrar = !enl.enlazado || enl.destino === '/fijos'
                      return (
                        <>
                          {enl.enlazado && enl.destino && (
                            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                              Se gestiona en{' '}
                              <Link
                                to={enl.destino}
                                className="font-medium text-brand-600 dark:text-brand-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
                                title={enl.motivo}
                              >
                                {nombreDestino(enl.destino)} →
                              </Link>
                            </p>
                          )}
                          <div className="mt-1 flex justify-end gap-2 text-xs">
                            {!enl.enlazado && (
                              <Link
                                to={`/movimientos/${m.id}/editar`}
                                className="text-brand-600 dark:text-brand-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
                                aria-label={`Editar ${m.descripcion || ESTILOS[m.tipo].etiqueta} ${formatFecha((m.fecha || '').slice(0, 10))}`}
                              >
                                Editar
                              </Link>
                            )}
                            {puedeBorrar && (
                              <button
                                type="button"
                                onClick={() => {
                                  setErrorBorrar(null)
                                  setConfirmar(m)
                                }}
                                className="text-red-600 dark:text-red-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
                                aria-label={`Borrar ${m.descripcion || ESTILOS[m.tipo].etiqueta} ${formatFecha((m.fecha || '').slice(0, 10))}`}
                              >
                                Borrar
                              </button>
                            )}
                          </div>
                        </>
                      )
                    })()}
                  </div>
                </div>
              </li>
            )
          })}

          {lista.length === 0 && (
            <li className="rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-8 text-center text-sm text-slate-400 dark:text-slate-500">
              No hay movimientos que coincidan.
            </li>
          )}
        </ul>
      )}

      {/* Modal de confirmación de borrado */}
      {confirmar && (
        <Modal titulo="Borrar movimiento" ancho="sm" onCerrar={() => { if (!borrando) setConfirmar(null) }}>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              {confirmar.descripcion || ESTILOS[confirmar.tipo].etiqueta} ·{' '}
              {formatCOP(confirmar.monto)}
            </p>

            {confirmar.grupo_id && grupoDe(confirmar).length > 1 ? (
              <>
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                  Este movimiento es parte de un ingreso repartido en{' '}
                  {grupoDe(confirmar).length} bolsillos. ¿Qué quieres borrar?
                </p>
                {errorBorrar && (
                  <p className="mt-3 rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">
                    {errorBorrar}
                  </p>
                )}
                <div className="mt-5 space-y-2">
                  <button
                    type="button"
                    onClick={() => borrar(false)}
                    disabled={borrando}
                    className="w-full rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0"
                  >
                    Borrar todo el grupo ({grupoDe(confirmar).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => borrar(true)}
                    disabled={borrando}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0"
                  >
                    Solo esta porción
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmar(null)}
                    disabled={borrando}
                    className="w-full px-4 py-2 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0"
                  >
                    Cancelar
                  </button>
                </div>
              </>
            ) : (
              <>
                {planPagoFijo?.accion === 'restaurar' && (
                  <p className="mt-4 rounded-lg bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                    Es el pago de un gasto fijo. Al borrarlo, el gasto fijo vuelve a
                    quedar pendiente de pago desde el{' '}
                    <strong>{formatFecha(planPagoFijo.proximo_pago)}</strong>.
                  </p>
                )}
                {planPagoFijo?.accion === 'bloqueado' && (
                  <p className="mt-4 rounded-lg bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                    {planPagoFijo.motivo}
                  </p>
                )}
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                  Esta acción no se puede deshacer.
                </p>
                {errorBorrar && (
                  <p className="mt-3 rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">
                    {errorBorrar}
                  </p>
                )}
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmar(null)}
                    disabled={borrando}
                    className="px-4 py-2 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => borrar(true)}
                    disabled={borrando || planPagoFijo?.accion === 'bloqueado'}
                    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
                  >
                    {borrando ? 'Borrando…' : 'Borrar'}
                  </button>
                </div>
              </>
            )}
        </Modal>
      )}
    </section>
  )
}

/** Texto secundario: bolsillo(s), cuenta(s) y categoría de un movimiento. */
function descripcionMov(
  m: MovimientoRow,
  nombreDe: (id: string) => string,
): string {
  const partes: string[] = []
  switch (m.tipo) {
    case 'transferencia_cuenta':
      partes.push(`${nombreDe(m.cuenta_id)} → ${nombreDe(m.cuenta_destino_id)}`)
      break
    case 'transferencia_bolsillo':
      partes.push(
        `${nombreDe(m.bolsillo_id)} → ${nombreDe(m.bolsillo_destino_id)}`,
      )
      break
    default:
      if (m.bolsillo_id) partes.push(nombreDe(m.bolsillo_id))
      if (m.cuenta_id) partes.push(nombreDe(m.cuenta_id))
      if (m.categoria_id) partes.push(nombreDe(m.categoria_id))
  }
  return partes.filter(Boolean).join(' · ')
}
