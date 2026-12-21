/**
 * Tabla ÚNICA de efectos de cada tipo de movimiento (E-09). La usan el motor de
 * saldos (`calcularSaldosDesde`), la serie de patrimonio y la serie de saldo de
 * un bolsillo (calculos.ts), para que "cómo afecta cada tipo" esté escrito una
 * sola vez.
 *
 * Cada campo es el signo con el que el monto se aplica sobre el id de esa
 * columna del movimiento. El monto se toma tal cual (en un 'ajuste' su signo
 * decide si suma o resta).
 */
import type { TipoMovimiento } from '@/types/sheets'

export type Signo = -1 | 0 | 1

export interface EfectoMovimiento {
  /** Sobre `bolsillo_id`. */
  bolsillo: Signo
  /** Sobre `cuenta_id`. */
  cuenta: Signo
  /** Sobre `bolsillo_destino_id` (transferencias entre bolsillos). */
  bolsilloDestino: Signo
  /** Sobre `cuenta_destino_id` (transferencias entre cuentas). */
  cuentaDestino: Signo
}

const e = (bolsillo: Signo, cuenta: Signo, bolsilloDestino: Signo = 0, cuentaDestino: Signo = 0): EfectoMovimiento =>
  Object.freeze({ bolsillo, cuenta, bolsilloDestino, cuentaDestino })

export const EFECTOS: Readonly<Record<TipoMovimiento, EfectoMovimiento>> = Object.freeze({
  /** Entra plata: suma al bolsillo y a la cuenta. */
  ingreso: e(1, 1),
  /** Sale plata: resta del bolsillo y de la cuenta. */
  egreso: e(-1, -1),
  /** Entre cuentas: resta de la cuenta origen y suma a la destino (no toca bolsillos). */
  transferencia_cuenta: e(0, -1, 0, 1),
  /** Entre bolsillos: resta del origen y suma al destino (no toca cuentas). */
  transferencia_bolsillo: e(-1, 0, 1, 0),
  /** Corrección: el signo del monto decide; afecta al bolsillo y/o la cuenta indicados. */
  ajuste: e(1, 1),
  /** Presté plata (queda por cobrar): resta bolsillo y cuenta. */
  prestamo_otorgado: e(-1, -1),
  /** Me devolvieron plata prestada: suma bolsillo y cuenta. */
  prestamo_devuelto: e(1, 1),
  /** Invertí: resta bolsillo y cuenta. */
  inversion_realizada: e(-1, -1),
  /** Retorno de una inversión: suma bolsillo y cuenta. */
  inversion_retorno: e(1, 1),
  /** Me prestaron plata (no es ingreso): suma bolsillo y cuenta. */
  deuda_recibida: e(1, 1),
  /** Pagué capital de una deuda (no es gasto): resta bolsillo y cuenta. */
  deuda_pagada: e(-1, -1),
})

const SIN_EFECTO: EfectoMovimiento = e(0, 0)

/** Efecto de un tipo de movimiento. Un tipo desconocido no afecta nada. */
export function efectoMovimiento(tipo: string): EfectoMovimiento {
  return Object.prototype.hasOwnProperty.call(EFECTOS, tipo)
    ? EFECTOS[tipo as TipoMovimiento]
    : SIN_EFECTO
}
