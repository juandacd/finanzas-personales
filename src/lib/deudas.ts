/**
 * Módulo de deudas (dinero que YO debo): funciones puras.
 *
 * Un movimiento 'deuda_recibida' SUMA al bolsillo y a la cuenta (me prestaron);
 * 'deuda_pagada' RESTA (abono a capital). Ninguno es ingreso ni gasto: la parte
 * de intereses de un abono sí es un gasto real y se registra aparte como egreso.
 */

import type { DeudaRow } from '@/types/sheets'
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
