/**
 * "¿Cuánto me alcanza?": funciones puras de autonomía financiera y de gasto
 * del mes frente a su promedio. Sin dependencias de React.
 */

import type {
  BolsilloRow,
  CuentaRow,
  GastoFijoRow,
  MovimientoRow,
} from '@/types/sheets'
import { aISO, desdeISO, diffDias, soloFecha, sumarDias, ymd } from './ciclo'
import type { MapaSaldos, SaldosCalculados } from './calculos'

/** Días de historial que se usan para el gasto promedio. */
export const DIAS_VENTANA_GASTO = 90

const fecha10 = (m: MovimientoRow): string => (m.fecha || '').slice(0, 10)

/** Gasto fijo normalizado a un mes (mensual ×1, quincenal ×2, semanal ×52/12, anual ÷12). */
export function montoMensualFijo(gf: Pick<GastoFijoRow, 'monto' | 'frecuencia'>): number {
  const monto = Number(gf.monto) || 0
  switch ((gf.frecuencia || '').trim().toLowerCase()) {
    case 'quincenal':
      return monto * 2
    case 'semanal':
      return (monto * 52) / 12
    case 'anual':
      return monto / 12
    default:
      return monto // mensual (y cualquier valor desconocido)
  }
}

/** Suma mensual de los gastos fijos activos. */
export function gastoFijoMensual(gastosFijos: GastoFijoRow[]): number {
  return gastosFijos
    .filter((g) => g.activo)
    .reduce((acc, g) => acc + montoMensualFijo(g), 0)
}

export interface EntradaAutonomia {
  movimientos: MovimientoRow[]
  cuentas: CuentaRow[]
  bolsillos: BolsilloRow[]
  saldos: SaldosCalculados
  /** Reservas por bolsillo para gastos fijos próximos (`reservasPorBolsillo`). */
  reservas: MapaSaldos
  gastosFijos: GastoFijoRow[]
  hoy: Date
  /** true = no descontar los saldos de los bolsillos de tipo 'meta'. */
  incluirMetas?: boolean
}

export interface Autonomia {
  /** Dinero disponible: cuentas activas − metas (si se excluyen) − reservas. */
  disponible: number
  /** Gasto mensual promedio (egresos de los últimos 90 días, a 30 días). */
  gastoMensualPromedio: number
  /** Gastos fijos activos normalizados a un mes. */
  comprometidoMensual: number
  /** Meses que alcanza al ritmo actual; null si no hay gastos registrados. */
  mesesRitmo: number | null
  /** Meses que alcanza cubriendo solo los fijos; null si no hay gastos fijos. */
  mesesFijos: number | null
  sinGastos: boolean
  /** Hay menos de 90 días de historial: el promedio es un estimado. */
  pocosDatos: boolean
  /** Días de historial usados (0–90). */
  diasDatos: number
}

/**
 * Calcula la autonomía. El promedio usa solo movimientos de tipo 'egreso' (se
 * excluyen transferencias, ajustes, préstamos e inversiones) de los últimos 90
 * días, escalados a 30; con menos historial se escala lo que exista.
 */
export function calcularAutonomia(e: EntradaAutonomia): Autonomia {
  const hoyStr = aISO(soloFecha(e.hoy))

  // Dinero disponible.
  const activas = e.cuentas.filter((c) => c.activo)
  let disponible = activas.reduce((acc, c) => acc + (e.saldos.cuentas[c.id] ?? 0), 0)
  if (!e.incluirMetas) {
    for (const b of e.bolsillos) {
      if (b.tipo === 'meta') disponible -= e.saldos.bolsillos[b.id] ?? 0
    }
  }
  disponible -= Object.values(e.reservas).reduce((a, v) => a + (Number(v) || 0), 0)

  // Gasto promedio de los últimos 90 días.
  const desdeVentana = aISO(sumarDias(desdeISO(hoyStr), -(DIAS_VENTANA_GASTO - 1)))
  let primera = ''
  let total = 0
  for (const m of e.movimientos) {
    const f = fecha10(m)
    if (!f || f > hoyStr) continue
    if (primera === '' || f < primera) primera = f
    if (m.tipo === 'egreso' && f >= desdeVentana) total += Number(m.monto) || 0
  }
  const diasDatos =
    primera === '' ? 0 : Math.min(DIAS_VENTANA_GASTO, diffDias(primera, hoyStr) + 1)
  const gastoMensualPromedio = diasDatos > 0 ? (total / diasDatos) * 30 : 0

  const comprometidoMensual = gastoFijoMensual(e.gastosFijos)
  const base = Math.max(0, disponible)

  return {
    disponible,
    gastoMensualPromedio,
    comprometidoMensual,
    mesesRitmo: gastoMensualPromedio > 0 ? base / gastoMensualPromedio : null,
    mesesFijos: comprometidoMensual > 0 ? base / comprometidoMensual : null,
    sinGastos: gastoMensualPromedio <= 0,
    pocosDatos: diasDatos < DIAS_VENTANA_GASTO,
    diasDatos,
  }
}

export interface GastoMesVsPromedio {
  /** Gasto del mes en curso (hasta hoy) del bolsillo. */
  mesActual: number
  /** Promedio mensual de los 3 meses calendario anteriores. */
  promedio3Meses: number
  /** Cuántos de esos 3 meses tienen gasto (0 = sin historial para comparar). */
  mesesConGasto: number
}

/** Gasto de un bolsillo este mes frente al promedio de los 3 meses anteriores. */
export function gastoMesVsPromedio(
  movimientos: MovimientoRow[],
  bolsilloId: string,
  hoy: Date,
): GastoMesVsPromedio {
  const a = hoy.getFullYear()
  const m = hoy.getMonth()
  const inicioMes = ymd(a, m, 1)
  const hoyStr = aISO(soloFecha(hoy))
  const previo = (k: number) => {
    const d = new Date(a, m - k, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }
  const mesesPrevios = [previo(1), previo(2), previo(3)]
  const porMes = new Map<string, number>()
  let mesActual = 0
  for (const mov of movimientos) {
    if (mov.tipo !== 'egreso' || mov.bolsillo_id !== bolsilloId) continue
    const f = fecha10(mov)
    const monto = Number(mov.monto) || 0
    if (f >= inicioMes && f <= hoyStr) mesActual += monto
    else if (mesesPrevios.includes(f.slice(0, 7))) {
      porMes.set(f.slice(0, 7), (porMes.get(f.slice(0, 7)) ?? 0) + monto)
    }
  }
  const suma = [...porMes.values()].reduce((x, y) => x + y, 0)
  return { mesActual, promedio3Meses: suma / 3, mesesConGasto: porMes.size }
}
