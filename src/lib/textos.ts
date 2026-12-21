/**
 * Textos en lenguaje claro para lo que en los datos es un "slug" (F-03).
 * Una sola fuente: las pantallas muestran estas etiquetas, nunca el valor crudo.
 *
 * Glosario: al usuario nunca se le muestra "Egreso" (se dice "Gasto").
 */
import type { TipoBolsillo, TipoMovimiento } from '@/types/sheets'

/** Etiqueta de cada tipo de movimiento (el tipo 'egreso' se muestra como "Gasto"). */
export const ETIQUETA_MOVIMIENTO: Record<TipoMovimiento, string> = {
  ingreso: 'Ingreso',
  egreso: 'Gasto',
  transferencia_cuenta: 'Transferencia entre cuentas',
  transferencia_bolsillo: 'Transferencia entre bolsillos',
  ajuste: 'Ajuste',
  prestamo_otorgado: 'Préstamo otorgado',
  prestamo_devuelto: 'Préstamo devuelto',
  inversion_realizada: 'Inversión realizada',
  inversion_retorno: 'Retorno de inversión',
  deuda_recibida: 'Deuda recibida',
  deuda_pagada: 'Pago de deuda',
}

/** Tipo de bolsillo: acumula → "Ahorro", gasto → "Gasto", meta → "Meta". */
export const ETIQUETA_BOLSILLO: Record<TipoBolsillo, string> = {
  acumula: 'Ahorro',
  gasto: 'Gasto',
  meta: 'Meta',
}

/** Tipos de cuenta conocidos. */
export const ETIQUETA_CUENTA: Record<string, string> = {
  banco: 'Banco',
  efectivo: 'Efectivo',
  otro: 'Otra',
}

/** "Gasto"/"Ingreso" para las categorías (tipo de categoría). */
export const ETIQUETA_CATEGORIA: Record<'ingreso' | 'egreso', string> = {
  ingreso: 'Ingreso',
  egreso: 'Gasto',
}

/** Primera letra en mayúscula (para valores desconocidos que se muestran tal cual). */
function capitalizar(t: string): string {
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t
}

/** Etiqueta de un tipo de movimiento; un tipo desconocido se muestra legible, nunca vacío. */
export function etiquetaMovimiento(tipo: string): string {
  return (ETIQUETA_MOVIMIENTO as Record<string, string>)[tipo] ?? capitalizar(tipo.replace(/_/g, ' '))
}

/** Etiqueta de un tipo de bolsillo. */
export function etiquetaBolsillo(tipo: string): string {
  return (ETIQUETA_BOLSILLO as Record<string, string>)[tipo] ?? capitalizar(tipo)
}

/** Etiqueta de un tipo de cuenta. */
export function etiquetaCuenta(tipo: string): string {
  return ETIQUETA_CUENTA[tipo] ?? capitalizar(tipo)
}

/** Etiqueta de un tipo de categoría. */
export function etiquetaCategoria(tipo: string): string {
  return (ETIQUETA_CATEGORIA as Record<string, string>)[tipo] ?? capitalizar(tipo)
}

// ---------------------------------------------------------------------------
// Frases reutilizadas (glosario)
// ---------------------------------------------------------------------------

/** Cuando cuentas y bolsillos suman lo mismo. */
export const TEXTO_COINCIDEN = 'Tus cuentas y tus bolsillos coinciden ✓'

/** Cuando no suman lo mismo; `diferencia` ya viene formateada como dinero. */
export function textoNoCoinciden(diferencia: string): string {
  return `No coinciden: diferencia de ${diferencia}`
}

/** Explicación de una línea para el ⓘ de "no coinciden". */
export const AYUDA_COINCIDEN =
  'Lo que tienes en tus cuentas debe ser igual a lo que repartiste en tus bolsillos; si no, falta registrar algún movimiento o ajustar un saldo inicial.'

export const AYUDA_BOLSILLO =
  'Es como un sobre: apartas una parte de cada ingreso para algo, y así sabes cuánto puedes gastar de verdad.'

export const AYUDA_CICLO =
  'Es el tiempo entre un pago y el siguiente: con él se calculan tus presupuestos y estadísticas.'

export const AYUDA_RESERVADO =
  'Es plata de este bolsillo que ya tienes comprometida para pagos fijos que vencen antes de tu próximo pago; no la gastes en otra cosa.'

export const AYUDA_DIAS_MARGEN =
  'Son los días que esperamos tu pago antes de considerarlo atrasado, por ejemplo si te pagan en dos partes o unos días tarde.'
