/**
 * Movimientos "enlazados": los que otro registro de la hoja (deuda, préstamo,
 * inversión o gasto fijo) da por hechos. Editarlos o borrarlos desde
 * Movimientos dejaría ese otro registro desincronizado (monto pagado, estado,
 * último/próximo pago…), así que se gestionan desde la página dueña.
 *
 * Funciones puras, sin red ni React.
 */

import type { GastoFijoRow, MovimientoRow } from '@/types/sheets'
import { calcularProximoPago } from './calculos'
import { aISO, desdeISO, sumarDias } from './ciclo'

export type DestinoEnlace = '/deudas' | '/prestamos' | '/inversiones' | '/fijos'

export interface EnlaceMovimiento {
  enlazado: boolean
  destino?: DestinoEnlace
  motivo?: string
}

type CamposEnlace = Pick<MovimientoRow, 'tipo' | 'gasto_fijo_id' | 'origen'>

/**
 * ¿Este movimiento está enlazado a otro registro?
 *
 * Enlazados: tipos `deuda_*`, `prestamo_*` e `inversion_*`, cualquier movimiento
 * con `gasto_fijo_id` (pago de un gasto fijo) y los de origen `abono_deuda:…`
 * (p. ej. los intereses de un abono, que son un egreso normal enlazado a la deuda)
 * o `abono_prestamo:…` (abonos de un préstamo, E-03).
 *
 * No se enlazan los aportes a metas: no guardan ningún total propio (el avance
 * sale del saldo del bolsillo) y no llevan una marca fiable para reconocerlos.
 */
export function movimientoEnlazado(m: CamposEnlace): EnlaceMovimiento {
  const tipo = m.tipo ?? ''
  if (tipo.startsWith('deuda_') || (m.origen ?? '').startsWith('abono_deuda:')) {
    return {
      enlazado: true,
      destino: '/deudas',
      motivo:
        'Este movimiento está enlazado a una deuda (monto pagado y estado). Se gestiona desde Deudas.',
    }
  }
  if (tipo.startsWith('prestamo_') || (m.origen ?? '').startsWith('abono_prestamo:')) {
    return {
      enlazado: true,
      destino: '/prestamos',
      motivo:
        'Este movimiento está enlazado a un préstamo (monto pagado y estado). Se gestiona desde Préstamos.',
    }
  }
  if (tipo.startsWith('inversion_')) {
    return {
      enlazado: true,
      destino: '/inversiones',
      motivo:
        'Este movimiento está enlazado a una inversión (montos y estado). Se gestiona desde Inversiones.',
    }
  }
  if ((m.gasto_fijo_id ?? '') !== '') {
    return {
      enlazado: true,
      destino: '/fijos',
      motivo:
        'Este movimiento es el pago de un gasto fijo (último y próximo pago). Se gestiona desde Gastos fijos.',
    }
  }
  return { enlazado: false }
}

/** Nombre legible de la página dueña, para el texto del enlace. */
export function nombreDestino(destino: DestinoEnlace): string {
  switch (destino) {
    case '/deudas':
      return 'Deudas'
    case '/prestamos':
      return 'Préstamos'
    case '/inversiones':
      return 'Inversiones'
    case '/fijos':
      return 'Gastos fijos'
  }
}

// ---------------------------------------------------------------------------
// Borrar el pago de un gasto fijo
// ---------------------------------------------------------------------------

const fecha10 = (s: string | undefined): string => (s ?? '').slice(0, 10)

/** Fecha de pago anterior a `proximo` según la frecuencia (inversa de calcularProximoPago). */
export function ocurrenciaAnterior(
  frecuencia: string,
  dia: number,
  proximo: string,
): string | null {
  const x = desdeISO(proximo)
  if (frecuencia === 'anual') {
    // El pago anual se ancla al mes de la fecha base: la anterior es un año antes.
    const ultimo = new Date(x.getFullYear() - 1, x.getMonth() + 1, 0).getDate()
    return aISO(
      new Date(x.getFullYear() - 1, x.getMonth(), Math.min(x.getDate(), ultimo)),
    )
  }
  for (let i = 1; i <= 400; i++) {
    const c = sumarDias(x, -i)
    if (calcularProximoPago(frecuencia, dia, c) === aISO(c)) return aISO(c)
  }
  return null
}

export type PlanBorradoPago =
  /** Se puede borrar sin tocar el gasto fijo (no depende de este pago). */
  | { accion: 'borrar_solo' }
  /** Hay que dejar el gasto fijo con estos valores antes de borrar el pago. */
  | { accion: 'restaurar'; ultimo_pago: string; proximo_pago: string }
  /** No se puede deshacer de forma segura. */
  | { accion: 'bloqueado'; motivo: string }

/**
 * Qué hacer al borrar el movimiento de pago de un gasto fijo.
 *
 * - Gasto fijo ya borrado, o este pago no es el último registrado, o el gasto no
 *   lo refleja como último pago: se borra el movimiento sin más.
 * - Es el último pago: `ultimo_pago` vuelve a la fecha del pago anterior de ese
 *   gasto (o queda vacío) y `proximo_pago` a la fecha que este pago cubría.
 *
 * La fecha cubierta se deduce del `proximo_pago` actual (RegistrarPago lo calcula
 * como la primera fecha posterior a max(fecha de pago, vencimiento previo)).
 * Si el pago fue anticipado o puntual, la fecha cubierta es la ocurrencia justo
 * anterior al `proximo_pago` actual. Si fue **atrasado** (la ocurrencia anterior
 * cae antes de la fecha de pago) el vencimiento original no se puede reconstruir
 * y se bloquea en vez de adivinar.
 */
export function planBorrarPagoFijo(
  gasto: GastoFijoRow | undefined,
  pago: Pick<MovimientoRow, 'id' | 'fecha' | 'gasto_fijo_id'>,
  movimientos: Pick<MovimientoRow, 'id' | 'fecha' | 'gasto_fijo_id'>[],
): PlanBorradoPago {
  if (!gasto) return { accion: 'borrar_solo' }

  const pagos = movimientos
    .filter((m) => m.gasto_fijo_id === gasto.id)
    .slice()
    .sort((a, b) => {
      const fa = fecha10(a.fecha)
      const fb = fecha10(b.fecha)
      if (fa !== fb) return fa < fb ? -1 : 1
      return a.id < b.id ? -1 : 1
    })
  const ultimo = pagos[pagos.length - 1]
  if (!ultimo || ultimo.id !== pago.id) return { accion: 'borrar_solo' }

  const fechaPago = fecha10(pago.fecha)
  if (fecha10(gasto.ultimo_pago) !== fechaPago) return { accion: 'borrar_solo' }

  const proximoActual = fecha10(gasto.proximo_pago)
  if (!proximoActual) return { accion: 'borrar_solo' }

  const cubierta = ocurrenciaAnterior(
    gasto.frecuencia,
    Number(gasto.dia) || 1,
    proximoActual,
  )
  if (cubierta === null || cubierta < fechaPago) {
    return {
      accion: 'bloqueado',
      motivo:
        'Este pago se hizo después de su vencimiento y no se puede reconstruir la fecha original. ' +
        'Para corregir el gasto fijo, edita su frecuencia o día en Gastos fijos.',
    }
  }

  const previo = pagos.length >= 2 ? fecha10(pagos[pagos.length - 2].fecha) : ''
  return { accion: 'restaurar', ultimo_pago: previo, proximo_pago: cubierta }
}
