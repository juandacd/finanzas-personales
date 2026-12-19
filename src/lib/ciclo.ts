/**
 * Motor de ciclos de pago (funciones puras, sin dependencias de React ni de la
 * capa de datos).
 *
 * Un "ciclo" es el lapso entre dos pagos principales. Según la frecuencia de
 * pago configurada (Config `ciclo`) puede ser quincenal, mensual, semanal o
 * libre (independientes / ingresos variables).
 *
 * Config (hoja "Config", clave/valor):
 * - `ciclo`: 'quincenal' | 'mensual' | 'semanal' | 'libre'. Si falta o es
 *   desconocido se asume 'quincenal' (comportamiento histórico).
 * - `dia_pago`: mensual = día del mes (1–31, acotado al último día del mes);
 *   semanal = día de la semana 0–6 (0 = domingo). Se ignora en quincenal/libre.
 * - `dias_ciclo`: anulación manual opcional de la duración por defecto.
 *
 * Un ingreso "ancla" (inicia un ciclo) es un movimiento de tipo 'ingreso' con
 * `es_quincena = TRUE` o, por compatibilidad con hojas antiguas, cuya categoría
 * se llama "Quincena" (sin distinguir mayúsculas). Los ingresos extra (no
 * ancla) nunca inician un ciclo. En modo 'libre' los anclas se ignoran.
 */

import type {
  CategoriaRow,
  ConfigRow,
  MovimientoRow,
} from '@/types/sheets'

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type FrecuenciaPago = 'quincenal' | 'mensual' | 'semanal' | 'libre'

export interface Ciclo {
  /** Fecha de inicio (yyyy-mm-dd, inclusive). */
  inicio: string
  /** Fecha de fin (yyyy-mm-dd, inclusive). */
  fin: string
  /** Etiqueta legible, p. ej. "1–15 jun". */
  etiqueta: string
}

export interface ConfigPeriodo {
  frecuencia: FrecuenciaPago
  diaPago: number | null
  diasCicloOverride: number | null
}

export interface EtiquetasPeriodo {
  singular: string
  plural: string
  /** Artículo definido: "la quincena", "el mes". */
  articulo: 'el' | 'la'
  /** Adjetivo: "quincenal", "mensual", "semanal". */
  adjetivo: string
}

// ---------------------------------------------------------------------------
// Utilidades de fecha (compartidas con calculos.ts)
// ---------------------------------------------------------------------------

export const MESES = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
]

export function ymd(anio: number, mesIndice0: number, dia: number): string {
  const mm = String(mesIndice0 + 1).padStart(2, '0')
  const dd = String(dia).padStart(2, '0')
  return `${anio}-${mm}-${dd}`
}

/** Fecha sin componente horario (medianoche local). */
export function soloFecha(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Devuelve una nueva fecha desplazada `n` días (n puede ser negativo). */
export function sumarDias(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** Fecha → "yyyy-mm-dd". */
export function aISO(d: Date): string {
  return ymd(d.getFullYear(), d.getMonth(), d.getDate())
}

/** "yyyy-mm-dd" → Date (medianoche local). */
export function desdeISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

/** Diferencia en días entre dos fechas ISO (b − a). */
export function diffDias(aStr: string, bStr: string): number {
  return Math.round(
    (desdeISO(bStr).getTime() - desdeISO(aStr).getTime()) / 86_400_000,
  )
}

function ultimoDiaMes(anio: number, mesIndice0: number): number {
  return new Date(anio, mesIndice0 + 1, 0).getDate()
}

/** Fecha con el día acotado al último del mes (el mes puede desbordar). */
function fechaAcotada(anio: number, mesIndice0: number, dia: number): Date {
  const base = new Date(anio, mesIndice0, 1)
  const max = ultimoDiaMes(base.getFullYear(), base.getMonth())
  return new Date(base.getFullYear(), base.getMonth(), Math.min(Math.max(1, dia), max))
}

/** Etiqueta legible de un rango [inicio, fin] (ISO), p. ej. "16–31 jul". */
export function etiquetaRango(inicio: string, fin: string): string {
  const a = desdeISO(inicio)
  const b = desdeISO(fin)
  const mismoMes =
    a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
  return mismoMes
    ? `${a.getDate()}–${b.getDate()} ${MESES[a.getMonth()]}`
    : `${a.getDate()} ${MESES[a.getMonth()]} – ${b.getDate()} ${MESES[b.getMonth()]}`
}

function ciclo(inicio: string, fin: string): Ciclo {
  return { inicio, fin, etiqueta: etiquetaRango(inicio, fin) }
}

// ---------------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------------

const FRECUENCIAS: FrecuenciaPago[] = ['quincenal', 'mensual', 'semanal', 'libre']

/** Lee la configuración de periodo desde Config; tolera hojas antiguas. */
export function leerConfigPeriodo(config?: ConfigRow[]): ConfigPeriodo {
  const valor = (clave: string) =>
    config?.find((c) => c.clave === clave)?.valor?.toString().trim() ?? ''

  const rawFrec = valor('ciclo').toLowerCase()
  const frecuencia: FrecuenciaPago = FRECUENCIAS.includes(rawFrec as FrecuenciaPago)
    ? (rawFrec as FrecuenciaPago)
    : 'quincenal'

  let diaPago: number | null = null
  const rawDia = valor('dia_pago')
  if (rawDia !== '') {
    const n = Number(rawDia)
    if (Number.isInteger(n)) {
      if (frecuencia === 'mensual' && n >= 1 && n <= 31) diaPago = n
      else if (frecuencia === 'semanal' && n >= 0 && n <= 6) diaPago = n
    }
  }

  const rawDias = valor('dias_ciclo')
  const nDias = Number(rawDias)
  const diasCicloOverride =
    rawDias !== '' && Number.isFinite(nDias) && nDias > 0 ? Math.floor(nDias) : null

  return { frecuencia, diaPago, diasCicloOverride }
}

/**
 * Textos para la UI. En modo 'libre' el periodo se muestra como "mes" (los
 * ciclos son meses de calendario).
 */
export function etiquetasPeriodo(frecuencia: FrecuenciaPago): EtiquetasPeriodo {
  switch (frecuencia) {
    case 'mensual':
    case 'libre':
      return { singular: 'mes', plural: 'meses', articulo: 'el', adjetivo: 'mensual' }
    case 'semanal':
      return { singular: 'semana', plural: 'semanas', articulo: 'la', adjetivo: 'semanal' }
    default:
      return {
        singular: 'quincena',
        plural: 'quincenas',
        articulo: 'la',
        adjetivo: 'quincenal',
      }
  }
}

/** Duración típica en días; solo para estimaciones (p. ej. aporte de metas). */
export function diasTipicosCiclo(frecuencia: FrecuenciaPago): number {
  switch (frecuencia) {
    case 'mensual':
    case 'libre':
      return 30
    case 'semanal':
      return 7
    default:
      return 15
  }
}

// ---------------------------------------------------------------------------
// Ciclo de calendario (respaldo sin ingreso ancla)
// ---------------------------------------------------------------------------

/** Mes calendario que contiene `hoy`. */
function cicloMes(hoy: Date): Ciclo {
  const a = hoy.getFullYear()
  const m = hoy.getMonth()
  return ciclo(ymd(a, m, 1), ymd(a, m, ultimoDiaMes(a, m)))
}

/** Quincena calendario: 1–15 / 16–fin de mes. */
export function cicloQuincenal(hoy: Date): Ciclo {
  const anio = hoy.getFullYear()
  const mes = hoy.getMonth()
  const primeraMitad = hoy.getDate() <= 15
  const diaInicio = primeraMitad ? 1 : 16
  const diaFin = primeraMitad ? 15 : ultimoDiaMes(anio, mes)
  return ciclo(ymd(anio, mes, diaInicio), ymd(anio, mes, diaFin))
}

/**
 * Ciclo de respaldo cuando no hay ingreso ancla:
 * - quincenal: 1–15 / 16–fin de mes.
 * - mensual: del `diaPago` al día anterior al siguiente `diaPago` (sin
 *   `diaPago`, el mes calendario).
 * - semanal: desde el último día de la semana `diaPago` (sin él, lunes) hasta
 *   6 días después.
 * - libre: mes calendario.
 */
export function cicloCalendario(
  hoy: Date,
  frecuencia: FrecuenciaPago,
  diaPago: number | null = null,
): Ciclo {
  const h = soloFecha(hoy)
  switch (frecuencia) {
    case 'quincenal':
      return cicloQuincenal(h)
    case 'mensual': {
      if (diaPago === null) return cicloMes(h)
      let inicio = fechaAcotada(h.getFullYear(), h.getMonth(), diaPago)
      if (inicio > h) inicio = fechaAcotada(h.getFullYear(), h.getMonth() - 1, diaPago)
      const sig = fechaAcotada(inicio.getFullYear(), inicio.getMonth() + 1, diaPago)
      return ciclo(aISO(inicio), aISO(sumarDias(sig, -1)))
    }
    case 'semanal': {
      const dia = diaPago ?? 1
      const atras = (h.getDay() - dia + 7) % 7
      const inicio = sumarDias(h, -atras)
      return ciclo(aISO(inicio), aISO(sumarDias(inicio, 6)))
    }
    default:
      return cicloMes(h)
  }
}

// ---------------------------------------------------------------------------
// Ciclos anclados al ingreso de pago
// ---------------------------------------------------------------------------

/**
 * Fechas distintas (ascendente) de los ingresos ANCLA. Ancla = ingreso con
 * `es_quincena = TRUE` (hoy significa "ingreso de pago principal que inicia un
 * ciclo, sea cual sea la frecuencia") o, por compatibilidad, con categoría
 * llamada "Quincena" (sin distinguir mayúsculas).
 */
export function fechasAnclaPago(
  movimientos: MovimientoRow[],
  categorias: CategoriaRow[],
): string[] {
  const idsLegacy = new Set(
    categorias
      .filter((c) => c.nombre.trim().toLowerCase() === 'quincena')
      .map((c) => c.id),
  )
  const esAncla = (m: MovimientoRow): boolean =>
    m.tipo === 'ingreso' &&
    (m.es_quincena || (m.categoria_id !== '' && idsLegacy.has(m.categoria_id)))
  return [
    ...new Set(
      movimientos
        .filter(esAncla)
        .map((m) => (m.fecha || '').slice(0, 10))
        .filter(Boolean),
    ),
  ].sort()
}

/**
 * Fin por defecto de un ciclo que empieza en `inicio` y aún no tiene un ancla
 * siguiente (inclusive):
 * - con `dias_ciclo`: inicio + n − 1;
 * - quincenal: inicio + 14; semanal: inicio + 6;
 * - mensual: un mes después de inicio, menos un día (según el calendario);
 * - libre: fin del mes de inicio.
 */
export function finEstimadoCiclo(
  inicio: string,
  frecuencia: FrecuenciaPago,
  diasOverride: number | null = null,
): string {
  const d = desdeISO(inicio)
  if (diasOverride !== null && diasOverride > 0) {
    return aISO(sumarDias(d, diasOverride - 1))
  }
  switch (frecuencia) {
    case 'quincenal':
      return aISO(sumarDias(d, 14))
    case 'semanal':
      return aISO(sumarDias(d, 6))
    case 'mensual': {
      const sig = fechaAcotada(d.getFullYear(), d.getMonth() + 1, d.getDate())
      return aISO(sumarDias(sig, -1))
    }
    default:
      return ymd(d.getFullYear(), d.getMonth(), ultimoDiaMes(d.getFullYear(), d.getMonth()))
  }
}

/**
 * Ciclo actual.
 * - 'libre': siempre el mes calendario (ignora anclas).
 * - Resto: inicia en el ancla más reciente ≤ hoy y termina el día antes del
 *   siguiente ancla; si no hay siguiente, en `finEstimadoCiclo`. Si ese fin ya
 *   pasó (pago atrasado), el ciclo sigue abierto con fin = hoy.
 * - Sin ningún ancla: `cicloCalendario`.
 */
export function cicloActual(
  movimientos: MovimientoRow[],
  hoy: Date,
  categorias: CategoriaRow[] = [],
  config?: ConfigRow[],
): Ciclo {
  const { frecuencia, diaPago, diasCicloOverride } = leerConfigPeriodo(config)
  if (frecuencia === 'libre') return cicloCalendario(hoy, frecuencia, diaPago)

  const hoyStr = aISO(soloFecha(hoy))
  const fechas = fechasAnclaPago(movimientos, categorias)
  const inicio = [...fechas].reverse().find((f) => f <= hoyStr)
  if (!inicio) return cicloCalendario(hoy, frecuencia, diaPago)

  const siguiente = fechas.find((f) => f > inicio)
  if (siguiente) return ciclo(inicio, aISO(sumarDias(desdeISO(siguiente), -1)))

  const finDefecto = finEstimadoCiclo(inicio, frecuencia, diasCicloOverride)
  return ciclo(inicio, finDefecto < hoyStr ? hoyStr : finDefecto)
}

/**
 * Lista de ciclos, ascendente.
 * - 'libre': un ciclo por mes calendario con movimientos (hasta el mes actual,
 *   máximo 12; el mes actual siempre se incluye).
 * - Resto: cada ancla inicia un ciclo hasta el día anterior al siguiente; el
 *   último llega hasta `hoy` (o, si el ancla es futura, a su fin estimado).
 *   Sin anclas devuelve `[]` (el llamador decide el respaldo).
 */
export function derivarCiclos(
  movimientos: MovimientoRow[],
  hoy: Date,
  categorias: CategoriaRow[] = [],
  config?: ConfigRow[],
): Ciclo[] {
  const { frecuencia, diasCicloOverride } = leerConfigPeriodo(config)
  const hoyStr = aISO(soloFecha(hoy))

  if (frecuencia === 'libre') {
    const mesHoy = hoyStr.slice(0, 7)
    const meses = new Set<string>([mesHoy])
    for (const m of movimientos) {
      const mes = (m.fecha || '').slice(0, 7)
      if (mes && mes <= mesHoy) meses.add(mes)
    }
    return [...meses]
      .sort()
      .slice(-12)
      .map((mes) => {
        const [a, mm] = mes.split('-').map(Number)
        return ciclo(ymd(a, mm - 1, 1), ymd(a, mm - 1, ultimoDiaMes(a, mm - 1)))
      })
  }

  const fechas = fechasAnclaPago(movimientos, categorias)
  return fechas.map((inicio, i) => {
    const siguiente = fechas[i + 1]
    const fin = siguiente
      ? aISO(sumarDias(desdeISO(siguiente), -1))
      : hoyStr >= inicio
        ? hoyStr
        : finEstimadoCiclo(inicio, frecuencia, diasCicloOverride)
    return ciclo(inicio, fin)
  })
}

/**
 * Fecha estimada (ISO) del próximo pago; solo para mostrar. null en 'libre'.
 * Con `dia_pago` configurado usa la próxima ocurrencia de ese día; si no, el
 * fin estimado del ciclo actual + 1.
 */
export function proximoPagoEstimado(
  movimientos: MovimientoRow[],
  hoy: Date,
  categorias: CategoriaRow[] = [],
  config?: ConfigRow[],
): string | null {
  const { frecuencia, diaPago, diasCicloOverride } = leerConfigPeriodo(config)
  if (frecuencia === 'libre') return null

  if (diaPago !== null) {
    return aISO(sumarDias(desdeISO(cicloCalendario(hoy, frecuencia, diaPago).fin), 1))
  }

  const hoyStr = aISO(soloFecha(hoy))
  const inicio = [...fechasAnclaPago(movimientos, categorias)]
    .reverse()
    .find((f) => f <= hoyStr)
  if (!inicio) {
    return aISO(sumarDias(desdeISO(cicloCalendario(hoy, frecuencia, null).fin), 1))
  }
  return aISO(sumarDias(desdeISO(finEstimadoCiclo(inicio, frecuencia, diasCicloOverride)), 1))
}

/**
 * true si el ciclo actual sigue abierto porque el pago esperado no ha llegado:
 * hay un ancla vigente, la frecuencia no es 'libre' y el fin estimado del ciclo
 * ya pasó sin un ancla nuevo. Solo para mostrar ("esperando tu pago").
 */
export function cicloAtrasado(
  movimientos: MovimientoRow[],
  hoy: Date,
  categorias: CategoriaRow[] = [],
  config?: ConfigRow[],
): boolean {
  const { frecuencia, diasCicloOverride } = leerConfigPeriodo(config)
  if (frecuencia === 'libre') return false
  const hoyStr = aISO(soloFecha(hoy))
  const fechas = fechasAnclaPago(movimientos, categorias)
  const inicio = [...fechas].reverse().find((f) => f <= hoyStr)
  if (!inicio || fechas.some((f) => f > inicio)) return false
  return finEstimadoCiclo(inicio, frecuencia, diasCicloOverride) < hoyStr
}
