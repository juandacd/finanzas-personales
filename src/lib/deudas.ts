/**
 * Módulo de deudas (dinero que YO debo): funciones puras.
 *
 * Un movimiento 'deuda_recibida' SUMA al bolsillo y a la cuenta (me prestaron);
 * 'deuda_pagada' RESTA (abono a capital). Ninguno es ingreso ni gasto: la parte
 * de intereses de un abono sí es un gasto real y se registra aparte como egreso.
 */

import type { DeudaRow, EstadoDeuda, MovimientoRow } from '@/types/sheets'
import { aISO, soloFecha } from './ciclo'

export type EstadoDeudaCalc = 'pagada' | 'vencida' | 'parcial' | 'pendiente'

/** Monto que aún falta por pagar de una deuda (nunca negativo). */
export function montoPendienteDeuda(d: Pick<DeudaRow, 'monto' | 'monto_pagado'>): number {
  const monto = Number(d.monto) || 0
  const pagado = Number(d.monto_pagado) || 0
  return Math.max(0, monto - pagado)
}

/**
 * Estado calculado (mismas reglas que los préstamos):
 * - "pagada": monto_pagado >= monto.
 * - "vencida": la fecha de vencimiento ya pasó y no está pagada.
 * - "parcial": se ha pagado algo (0 < monto_pagado < monto).
 * - "pendiente": el resto de los casos.
 */
export function estadoDeuda(
  d: Pick<DeudaRow, 'monto' | 'monto_pagado' | 'fecha_vencimiento'>,
  hoy: Date,
): EstadoDeudaCalc {
  const monto = Number(d.monto) || 0
  const pagado = Number(d.monto_pagado) || 0
  if (pagado >= monto && monto > 0) return 'pagada'

  const fecha = d.fecha_vencimiento?.trim() ? d.fecha_vencimiento.slice(0, 10) : ''
  if (fecha && fecha < aISO(soloFecha(hoy))) return 'vencida'

  if (pagado > 0 && pagado < monto) return 'parcial'
  return 'pendiente'
}

/** Total por pagar: suma de lo pendiente de las deudas no pagadas. */
export function totalPorPagar(deudas: DeudaRow[]): number {
  return deudas.reduce((acc, d) => {
    const monto = Number(d.monto) || 0
    const pagado = Number(d.monto_pagado) || 0
    return pagado >= monto && monto > 0 ? acc : acc + montoPendienteDeuda(d)
  }, 0)
}

/**
 * Separa un pago en capital (reduce la deuda) e intereses (gasto real).
 * Lanza un Error si algún valor es negativo o no numérico, o si los intereses
 * superan lo pagado.
 */
export function abonoConIntereses(
  montoPagado: number,
  intereses: number,
): { capital: number; intereses: number } {
  if (!Number.isFinite(montoPagado) || !Number.isFinite(intereses)) {
    throw new Error('El monto y los intereses deben ser números.')
  }
  if (montoPagado < 0 || intereses < 0) {
    throw new Error('El monto y los intereses no pueden ser negativos.')
  }
  if (intereses > montoPagado) {
    throw new Error('Los intereses no pueden ser mayores que el monto pagado.')
  }
  return { capital: montoPagado - intereses, intereses }
}

/**
 * Patrimonio neto informativo = líquido + me deben − yo debo. Es solo un dato:
 * nunca se mezcla con los saldos ni con el cuadre.
 */
export function patrimonioNeto(
  totalLiquido: number,
  totalPorCobrar: number,
  totalPorPagarDeudas: number,
): number {
  return totalLiquido + totalPorCobrar - totalPorPagarDeudas
}

/** Estado a guardar en la hoja a partir de lo pagado (capital) y el monto. */
export function estadoGuardadoDeuda(pagado: number, monto: number): EstadoDeuda {
  if (pagado >= monto && monto > 0) return 'pagada'
  if (pagado > 0) return 'parcial'
  return 'pendiente'
}

/** Valor de `origen` con el que se enlazan los movimientos de abono a su deuda. */
export function origenAbonoDeuda(deudaId: string): string {
  return `abono_deuda:${deudaId}`
}

/** Movimientos enlazados a una deuda: el de dinero recibido y todos sus abonos. */
export function movimientosDeDeuda(
  d: Pick<DeudaRow, 'id' | 'movimiento_id'>,
  movimientos: MovimientoRow[],
): MovimientoRow[] {
  const origen = origenAbonoDeuda(d.id)
  return movimientos.filter(
    (m) => (d.movimiento_id !== '' && m.id === d.movimiento_id) || m.origen === origen,
  )
}

export interface PlanAbono {
  /** Parte que reduce la deuda ('deuda_pagada'). */
  capital: number
  /** Parte que es un gasto real ('egreso' en la categoría Intereses). */
  intereses: number
  /** Nuevo `monto_pagado` de la deuda (solo suma el capital). */
  nuevoPagado: number
  nuevoEstado: EstadoDeuda
}

/**
 * Calcula un abono: `montoPagado` es lo que sale de tu bolsillo/cuenta, e
 * `intereses` la parte de ese pago que son intereses. El capital (pago −
 * intereses) debe ser mayor a 0 y no superar lo pendiente. Lanza un Error con un
 * mensaje claro si el abono no es válido.
 */
export function planAbono(
  d: Pick<DeudaRow, 'monto' | 'monto_pagado'>,
  montoPagado: number,
  intereses: number,
): PlanAbono {
  const { capital } = abonoConIntereses(montoPagado, intereses)
  if (capital <= 0) {
    throw new Error('El abono debe incluir algo de capital (mayor a 0).')
  }
  const pendiente = montoPendienteDeuda(d)
  if (capital > pendiente) {
    throw new Error('El capital del abono no puede superar lo que falta por pagar.')
  }
  const nuevoPagado = (Number(d.monto_pagado) || 0) + capital
  return {
    capital,
    intereses,
    nuevoPagado,
    nuevoEstado: estadoGuardadoDeuda(nuevoPagado, Number(d.monto) || 0),
  }
}
