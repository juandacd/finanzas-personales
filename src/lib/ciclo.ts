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
 * - `historial_ciclo`: (opcional) historial fechado de regímenes de pago, JSON.
 *   Si existe y es válido, manda sobre las claves anteriores, que quedan como
 *   ESPEJO del régimen vigente hoy (ver `regimenEn`).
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
  /** Frecuencia del régimen vigente al inicio del ciclo (para etiquetarlo). */
  frecuencia: FrecuenciaPago
}

/** Entrada del historial de regímenes de pago (Config `historial_ciclo`). */
export interface Regimen {
  /** Fecha desde la que rige (yyyy-mm-dd). */
  desde: string
  ciclo: FrecuenciaPago
  dia_pago: number | null
  ventana_pago_dias: number | null
  nota: string
}

/** Régimen resuelto para una fecha. */
export interface RegimenVigente {
  frecuencia: FrecuenciaPago
  diaPago: number | null
  /** Tolerancia en días ya resuelta (configurada o por defecto). */
  ventana: number
  diasCicloOverride: number | null
  /** Fecha desde la que rige; null si es el primero (o no hay historial). */
  desde: string | null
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

function ciclo(inicio: string, fin: string, frecuencia: FrecuenciaPago): Ciclo {
  return { inicio, fin, etiqueta: etiquetaRango(inicio, fin), frecuencia }
}

// ---------------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------------

const FRECUENCIAS: FrecuenciaPago[] = ['quincenal', 'mensual', 'semanal', 'libre']

function valorConfig(config: ConfigRow[] | undefined, clave: string): string {
  return config?.find((c) => c.clave === clave)?.valor?.toString().trim() ?? ''
}

function diaPagoValido(frecuencia: FrecuenciaPago, n: unknown): number | null {
  if (typeof n !== 'number' || !Number.isInteger(n)) return null
  if (frecuencia === 'mensual' && n >= 1 && n <= 31) return n
  if (frecuencia === 'semanal' && n >= 0 && n <= 6) return n
  return null
}

function ventanaValida(n: unknown): number | null {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 30 ? n : null
}

/** Tolerancia por defecto: floor(duración típica / 3), tope 7. */
function ventanaPorDefecto(frecuencia: FrecuenciaPago): number {
  return Math.min(7, Math.floor(diasTipicosCiclo(frecuencia) / 3))
}

function fechaIsoValida(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && aISO(desdeISO(s)) === s
}

/** Régimen según las claves antiguas (`ciclo`, `dia_pago`, ...); tolera hojas viejas. */
function regimenLegado(config?: ConfigRow[]): RegimenVigente {
  const rawFrec = valorConfig(config, 'ciclo').toLowerCase()
  const frecuencia: FrecuenciaPago = FRECUENCIAS.includes(rawFrec as FrecuenciaPago)
    ? (rawFrec as FrecuenciaPago)
    : 'quincenal'

  const rawDia = valorConfig(config, 'dia_pago')
  const diaPago = rawDia === '' ? null : diaPagoValido(frecuencia, Number(rawDia))

  const rawDias = valorConfig(config, 'dias_ciclo')
  const nDias = Number(rawDias)
  const diasCicloOverride =
    rawDias !== '' && Number.isFinite(nDias) && nDias > 0 ? Math.floor(nDias) : null

  const rawVentana = valorConfig(config, 'ventana_pago_dias')
  const ventana =
    (rawVentana === '' ? null : ventanaValida(Number(rawVentana))) ??
    ventanaPorDefecto(frecuencia)

  return { frecuencia, diaPago, ventana, diasCicloOverride, desde: null }
}

function normalizarRegimen(raw: unknown): Regimen | null {
  if (typeof raw !== 'object' || raw === null) return null
  const e = raw as Record<string, unknown>
  if (!fechaIsoValida(e.desde)) return null
  if (!FRECUENCIAS.includes(e.ciclo as FrecuenciaPago)) return null
  const frecuencia = e.ciclo as FrecuenciaPago
  return {
    desde: e.desde,
    ciclo: frecuencia,
    dia_pago: diaPagoValido(frecuencia, e.dia_pago),
    ventana_pago_dias: ventanaValida(e.ventana_pago_dias),
    nota: typeof e.nota === 'string' ? e.nota : '',
  }
}

/**
 * Historial de regímenes (Config `historial_ciclo`, JSON), ordenado por `desde`.
 * JSON malformado, vacío o sin entradas válidas => []. Entradas inválidas se
 * ignoran; si dos tienen el mismo `desde`, gana la última.
 */
/**
 * Historial ya parseado por arreglo de Config (C-13): `regimenEn` se llama
 * muchas veces por render y antes hacía JSON.parse en cada llamada. Los arreglos
 * de Config del store no se mutan (cada lectura crea uno nuevo), así que el
 * arreglo sirve de clave. Se devuelven copias para que nadie altere el caché.
 */
const historialPorConfig = new WeakMap<ConfigRow[], Regimen[]>()

export function leerHistorial(config?: ConfigRow[]): Regimen[] {
  if (!config) return parsearHistorial(config)
  let h = historialPorConfig.get(config)
  if (!h) {
    h = parsearHistorial(config)
    historialPorConfig.set(config, h)
  }
  return h.map((r) => ({ ...r }))
}

function parsearHistorial(config?: ConfigRow[]): Regimen[] {
  const raw = valorConfig(config, 'historial_ciclo')
  if (raw === '') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const porDesde = new Map<string, Regimen>()
  for (const item of parsed) {
    const r = normalizarRegimen(item)
    if (r) porDesde.set(r.desde, r)
  }
  return [...porDesde.values()].sort((a, b) => (a.desde < b.desde ? -1 : 1))
}

/**
 * Agrega (o reemplaza, si ya hay una con el mismo `desde`) un régimen. Si el
 * historial está vacío y se pasa `config`, primero siembra una entrada
 * `desde: '1900-01-01'` con las claves antiguas, para que el pasado conserve el
 * régimen que tenía.
 */
export function agregarRegimen(
  historial: Regimen[],
  entrada: Regimen,
  config?: ConfigRow[],
): Regimen[] {
  const base = [...historial]
  if (base.length === 0 && config && entrada.desde > '1900-01-01') {
    const l = regimenLegado(config)
    base.push({
      desde: '1900-01-01',
      ciclo: l.frecuencia,
      dia_pago: l.diaPago,
      ventana_pago_dias: valorConfig(config, 'ventana_pago_dias') === '' ? null : l.ventana,
      nota: '',
    })
  }
  const nueva = normalizarRegimen(entrada) ?? entrada
  return [...base.filter((r) => r.desde !== nueva.desde), nueva].sort((a, b) =>
    a.desde < b.desde ? -1 : 1,
  )
}

/** Quita el régimen con esa fecha `desde` (no hace nada si no existe). */
export function quitarRegimen(historial: Regimen[], desde: string): Regimen[] {
  return historial.filter((r) => r.desde !== desde)
}

/** JSON listo para guardar en Config `historial_ciclo`. */
export function serializarHistorial(historial: Regimen[]): string {
  return JSON.stringify(
    [...historial]
      .sort((a, b) => (a.desde < b.desde ? -1 : 1))
      .map((r) => ({
        desde: r.desde,
        ciclo: r.ciclo,
        dia_pago: r.dia_pago,
        ventana_pago_dias: r.ventana_pago_dias,
        nota: r.nota,
      })),
  )
}

/**
 * Régimen vigente en una fecha: la última entrada con `desde <= fecha` (antes de
 * la primera, rigen los valores de la primera). Sin historial, las claves
 * antiguas. `dias_ciclo` (anulación manual) solo aplica al régimen más reciente.
 */
export function regimenEn(config: ConfigRow[] | undefined, fecha: string): RegimenVigente {
  const h = leerHistorial(config)
  if (h.length === 0) return regimenLegado(config)
  let r = h[0]
  for (const e of h) if (e.desde <= fecha) r = e
  return {
    frecuencia: r.ciclo,
    diaPago: r.dia_pago,
    ventana: r.ventana_pago_dias ?? ventanaPorDefecto(r.ciclo),
    diasCicloOverride: r === h[h.length - 1] ? regimenLegado(config).diasCicloOverride : null,
    desde: r === h[0] ? null : r.desde,
  }
}

/** Fechas (ISO, ascendente) en que cambia el régimen (sin contar el primero). */
function cambiosDeRegimen(config?: ConfigRow[]): string[] {
  return leerHistorial(config)
    .slice(1)
    .map((r) => r.desde)
}

function hoyISO(): string {
  return aISO(soloFecha(new Date()))
}

/** Configuración de periodo vigente HOY (con historial, el régimen de hoy). */
export function leerConfigPeriodo(config?: ConfigRow[]): ConfigPeriodo {
  const r = regimenEn(config, hoyISO())
  return {
    frecuencia: r.frecuencia,
    diaPago: r.diaPago,
    diasCicloOverride: r.diasCicloOverride,
  }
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
function cicloMes(hoy: Date, frecuencia: FrecuenciaPago = 'libre'): Ciclo {
  const a = hoy.getFullYear()
  const m = hoy.getMonth()
  return ciclo(ymd(a, m, 1), ymd(a, m, ultimoDiaMes(a, m)), frecuencia)
}

/** Quincena calendario: 1–15 / 16–fin de mes. */
export function cicloQuincenal(hoy: Date): Ciclo {
  const anio = hoy.getFullYear()
  const mes = hoy.getMonth()
  const primeraMitad = hoy.getDate() <= 15
  const diaInicio = primeraMitad ? 1 : 16
  const diaFin = primeraMitad ? 15 : ultimoDiaMes(anio, mes)
  return ciclo(ymd(anio, mes, diaInicio), ymd(anio, mes, diaFin), 'quincenal')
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
      if (diaPago === null) return cicloMes(h, 'mensual')
      let inicio = fechaAcotada(h.getFullYear(), h.getMonth(), diaPago)
      if (inicio > h) inicio = fechaAcotada(h.getFullYear(), h.getMonth() - 1, diaPago)
      const sig = fechaAcotada(inicio.getFullYear(), inicio.getMonth() + 1, diaPago)
      return ciclo(aISO(inicio), aISO(sumarDias(sig, -1)), 'mensual')
    }
    case 'semanal': {
      const dia = diaPago ?? 1
      const atras = (h.getDay() - dia + 7) % 7
      const inicio = sumarDias(h, -atras)
      return ciclo(aISO(inicio), aISO(sumarDias(inicio, 6)), 'semanal')
    }
    default:
      return cicloMes(h, 'libre')
  }
}

// ---------------------------------------------------------------------------
// Ciclos anclados al ingreso de pago
// ---------------------------------------------------------------------------

/**
 * Ventana (en días) para agrupar varios ingresos de pago principal en UN mismo
 * evento de pago (p. ej. un sueldo pagado en dos cuentas o en dos días).
 * Config `ventana_pago_dias` (entero 0–30) o, por defecto,
 * floor(duración típica / 3) con tope 7: quincenal 5, mensual 7, semanal 2.
 * Con historial, la del régimen vigente en `fecha` (por defecto, hoy).
 */
export function ventanaPagoDias(config?: ConfigRow[], fecha?: string): number {
  return regimenEn(config, fecha ?? hoyISO()).ventana
}

/**
 * Fechas (ascendente) de los EVENTOS DE PAGO. Un ingreso ancla es un ingreso con
 * `es_quincena = TRUE` (hoy significa "ingreso de pago principal que inicia un
 * ciclo, sea cual sea la frecuencia") o, por compatibilidad, con categoría
 * llamada "Quincena" (sin distinguir mayúsculas).
 *
 * Los anclas se agrupan en eventos: los que comparten `grupo_id` pertenecen al
 * mismo evento, y cualquier ancla a ≤ `ventana` días después del primer ancla
 * del evento se une a él (la ventana es la del régimen vigente en ESA fecha).
 * La fecha del evento es la más temprana. Los anclas fechados dentro de un
 * régimen 'libre' se ignoran.
 */
export function fechasAnclaPago(
  movimientos: MovimientoRow[],
  categorias: CategoriaRow[],
  config?: ConfigRow[],
): string[] {
  const idsLegacy = new Set(
    categorias
      .filter((c) => c.nombre.trim().toLowerCase() === 'quincena')
      .map((c) => c.id),
  )
  const anclas = movimientos
    .filter(
      (m) =>
        m.tipo === 'ingreso' &&
        (m.es_quincena || (m.categoria_id !== '' && idsLegacy.has(m.categoria_id))),
    )
    .map((m) => ({ fecha: (m.fecha || '').slice(0, 10), grupo: m.grupo_id || '' }))
    .filter((a) => a.fecha !== '' && regimenEn(config, a.fecha).frecuencia !== 'libre')

  // Las partes de un mismo grupo_id cuentan con la fecha más temprana del grupo.
  const primeraDelGrupo = new Map<string, string>()
  for (const a of anclas) {
    if (!a.grupo) continue
    const previa = primeraDelGrupo.get(a.grupo)
    if (previa === undefined || a.fecha < previa) primeraDelGrupo.set(a.grupo, a.fecha)
  }
  const fechas = [
    ...new Set(
      anclas.map((a) => (a.grupo ? primeraDelGrupo.get(a.grupo)! : a.fecha)),
    ),
  ].sort()

  const eventos: string[] = []
  for (const f of fechas) {
    const inicioEvento = eventos[eventos.length - 1]
    if (
      inicioEvento === undefined ||
      diffDias(inicioEvento, f) > regimenEn(config, inicioEvento).ventana
    ) {
      eventos.push(f)
    }
  }
  return eventos
}

/**
 * Fechas (ascendente) en que arranca un ciclo anclado: los eventos de pago
 * reales más un ancla VIRTUAL en la fecha `desde` de cada régimen posterior al
 * primero que no sea 'libre' (el primer ciclo del régimen nuevo arranca ese
 * día; un pago real dentro de su tolerancia se absorbe en él).
 */
function iniciosDeCiclo(
  movimientos: MovimientoRow[],
  categorias: CategoriaRow[],
  config?: ConfigRow[],
): string[] {
  const eventos = fechasAnclaPago(movimientos, categorias, config)
  const virtuales = cambiosDeRegimen(config).filter(
    (d) => regimenEn(config, d).frecuencia !== 'libre',
  )
  if (virtuales.length === 0) return eventos
  const absorbido = (e: string) =>
    virtuales.some((v) => e >= v && diffDias(v, e) <= regimenEn(config, v).ventana)
  return [...new Set([...eventos.filter((e) => !absorbido(e)), ...virtuales])].sort()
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

/** Primer cambio de régimen estrictamente posterior a `fecha`, si lo hay. */
function siguienteCambio(config: ConfigRow[] | undefined, fecha: string): string | undefined {
  return cambiosDeRegimen(config).find((c) => c > fecha)
}

/** Mes calendario de `fecha` recortado a [desde, antesDe − 1]. */
function mesRecortado(
  fecha: string,
  frecuencia: FrecuenciaPago,
  desde: string | null,
  siguiente: string | undefined,
): Ciclo {
  const a = Number(fecha.slice(0, 4))
  const m = Number(fecha.slice(5, 7)) - 1
  let inicio = ymd(a, m, 1)
  let fin = ymd(a, m, ultimoDiaMes(a, m))
  if (desde !== null && desde > inicio) inicio = desde
  if (siguiente !== undefined) {
    const tope = aISO(sumarDias(desdeISO(siguiente), -1))
    if (tope < fin) fin = tope
  }
  return ciclo(inicio, fin, frecuencia)
}

/**
 * Ciclo actual (con el régimen vigente hoy).
 * - Régimen 'libre': el mes calendario (recortado al inicio del régimen y al
 *   siguiente cambio).
 * - Resto: inicia en el inicio de ciclo más reciente ≤ hoy (pago real o inicio
 *   del régimen) y termina el día antes del siguiente inicio o cambio de
 *   régimen; si no hay, en `finEstimadoCiclo` del régimen de su inicio. Si ese
 *   fin ya pasó (pago atrasado), el ciclo sigue abierto con fin = hoy.
 * - Sin ningún inicio: `cicloCalendario`.
 */
export function cicloActual(
  movimientos: MovimientoRow[],
  hoy: Date,
  categorias: CategoriaRow[] = [],
  config?: ConfigRow[],
): Ciclo {
  const hoyStr = aISO(soloFecha(hoy))
  const r = regimenEn(config, hoyStr)
  if (r.frecuencia === 'libre') {
    return mesRecortado(hoyStr, 'libre', r.desde, siguienteCambio(config, hoyStr))
  }

  const inicios = iniciosDeCiclo(movimientos, categorias, config)
  const inicio = [...inicios].reverse().find((f) => f <= hoyStr)
  if (!inicio) {
    const base = cicloCalendario(hoy, r.frecuencia, r.diaPago)
    const cambio = siguienteCambio(config, hoyStr)
    const tope = cambio ? aISO(sumarDias(desdeISO(cambio), -1)) : undefined
    return tope && tope < base.fin ? ciclo(base.inicio, tope, r.frecuencia) : base
  }

  const rInicio = regimenEn(config, inicio)
  const limite = [inicios.find((f) => f > inicio), siguienteCambio(config, inicio)]
    .filter((f): f is string => f !== undefined)
    .sort()[0]
  if (limite) return ciclo(inicio, aISO(sumarDias(desdeISO(limite), -1)), rInicio.frecuencia)

  const finDefecto = finEstimadoCiclo(inicio, rInicio.frecuencia, rInicio.diasCicloOverride)
  return ciclo(inicio, finDefecto < hoyStr ? hoyStr : finDefecto, rInicio.frecuencia)
}

/**
 * Lista de ciclos, ascendente, cada uno con la `frecuencia` de su régimen.
 * - Sin cambios de régimen y 'libre': un ciclo por mes calendario con
 *   movimientos (hasta el mes actual, máximo 12; el actual siempre se incluye).
 * - Régimen anclado: cada inicio (pago real o inicio de régimen) abre un ciclo
 *   que llega hasta el día anterior al siguiente inicio o cambio de régimen; el
 *   último llega hasta `hoy` (o, si el inicio es futuro, a su fin estimado).
 *   Sin inicios devuelve `[]` (el llamador decide el respaldo).
 * - Tramos 'libre' dentro de un historial: meses calendario recortados al tramo.
 */
export function derivarCiclos(
  movimientos: MovimientoRow[],
  hoy: Date,
  categorias: CategoriaRow[] = [],
  config?: ConfigRow[],
): Ciclo[] {
  const hoyStr = aISO(soloFecha(hoy))
  const historial = leerHistorial(config)

  if (historial.length <= 1 && regimenEn(config, hoyStr).frecuencia === 'libre') {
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
        return ciclo(ymd(a, mm - 1, 1), ymd(a, mm - 1, ultimoDiaMes(a, mm - 1)), 'libre')
      })
  }

  const resultado: Ciclo[] = []

  // Ciclos anclados.
  const inicios = iniciosDeCiclo(movimientos, categorias, config)
  inicios.forEach((inicio, i) => {
    const r = regimenEn(config, inicio)
    const limite = [inicios[i + 1], siguienteCambio(config, inicio)]
      .filter((f): f is string => f !== undefined)
      .sort()[0]
    const fin = limite
      ? aISO(sumarDias(desdeISO(limite), -1))
      : hoyStr >= inicio
        ? hoyStr
        : finEstimadoCiclo(inicio, r.frecuencia, r.diasCicloOverride)
    resultado.push(ciclo(inicio, fin, r.frecuencia))
  })

  // Tramos 'libre' (solo con historial): meses calendario recortados al tramo.
  historial.forEach((reg, i) => {
    if (reg.ciclo !== 'libre') return
    const ini = i === 0 ? '0000-01-01' : reg.desde
    const fin = i + 1 < historial.length
      ? aISO(sumarDias(desdeISO(historial[i + 1].desde), -1))
      : '9999-12-31'
    if (ini > hoyStr) return
    const meses = new Set<string>()
    for (const m of movimientos) {
      const f = (m.fecha || '').slice(0, 10)
      if (f && f >= ini && f <= fin && f <= hoyStr) meses.add(f.slice(0, 7))
    }
    if (i > 0) meses.add(ini.slice(0, 7))
    if (hoyStr >= ini && hoyStr <= fin) meses.add(hoyStr.slice(0, 7))
    for (const mes of meses) {
      const c = mesRecortado(`${mes}-01`, 'libre', i === 0 ? null : ini, undefined)
      const finC = c.fin > fin ? fin : c.fin
      if (c.inicio <= finC) resultado.push(ciclo(c.inicio, finC, 'libre'))
    }
  })

  return resultado.sort((a, b) => (a.inicio < b.inicio ? -1 : 1))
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
  const hoyStr = aISO(soloFecha(hoy))
  const { frecuencia, diaPago, diasCicloOverride } = regimenEn(config, hoyStr)
  if (frecuencia === 'libre') return null

  if (diaPago !== null) {
    return aISO(sumarDias(desdeISO(cicloCalendario(hoy, frecuencia, diaPago).fin), 1))
  }

  const inicio = [...iniciosDeCiclo(movimientos, categorias, config)]
    .reverse()
    .find((f) => f <= hoyStr)
  if (!inicio) {
    return aISO(sumarDias(desdeISO(cicloCalendario(hoy, frecuencia, null).fin), 1))
  }
  return aISO(sumarDias(desdeISO(finEstimadoCiclo(inicio, frecuencia, diasCicloOverride)), 1))
}

/**
 * true si el ciclo actual sigue abierto porque el pago esperado no ha llegado:
 * hay un inicio vigente, el régimen de hoy no es 'libre' y el fin estimado del
 * ciclo ya pasó sin un inicio nuevo. Solo para mostrar ("esperando tu pago").
 */
export function cicloAtrasado(
  movimientos: MovimientoRow[],
  hoy: Date,
  categorias: CategoriaRow[] = [],
  config?: ConfigRow[],
): boolean {
  const hoyStr = aISO(soloFecha(hoy))
  const { frecuencia, diasCicloOverride } = regimenEn(config, hoyStr)
  if (frecuencia === 'libre') return false
  const fechas = iniciosDeCiclo(movimientos, categorias, config)
  const inicio = [...fechas].reverse().find((f) => f <= hoyStr)
  if (!inicio || fechas.some((f) => f > inicio)) return false
  return finEstimadoCiclo(inicio, frecuencia, diasCicloOverride) < hoyStr
}

export type EstadoPagoEsperado = 'a_tiempo' | 'en_tolerancia' | 'atrasado' | 'no_aplica'

export interface PagoEsperado {
  /** Próxima fecha de pago esperada tras el último evento de pago (ISO), o null. */
  fechaEsperada: string | null
  /** Días transcurridos desde `fechaEsperada` sin pago nuevo (0 si no hay atraso). */
  diasAtraso: number
  estado: EstadoPagoEsperado
}

/**
 * Estado del próximo pago (con el régimen vigente hoy). `dia_pago` es solo una
 * ESTIMACIÓN: el ciclo siempre arranca en la fecha del evento de pago real
 * (ver `cicloActual`).
 * - fechaEsperada: con `dia_pago` (mensual/semanal), la primera ocurrencia
 *   posterior a medio ciclo desde el último evento; si no, evento + duración
 *   típica (o `dias_ciclo`). null en 'libre'.
 * - 'a_tiempo' mientras no pase la fecha esperada; 'en_tolerancia' hasta
 *   `ventana` días después; 'atrasado' más allá. 'no_aplica' en 'libre' o sin
 *   ningún pago registrado todavía (no hay de qué estar atrasado).
 * En ambos estados de atraso el ciclo sigue abierto (fin = hoy).
 */
export function estadoPagoEsperado(
  movimientos: MovimientoRow[],
  hoy: Date,
  categorias: CategoriaRow[] = [],
  config?: ConfigRow[],
): PagoEsperado {
  const hoyStr = aISO(soloFecha(hoy))
  const { frecuencia, diaPago, diasCicloOverride, ventana } = regimenEn(config, hoyStr)
  if (frecuencia === 'libre') {
    return { fechaEsperada: null, diasAtraso: 0, estado: 'no_aplica' }
  }

  const evento = [...iniciosDeCiclo(movimientos, categorias, config)]
    .reverse()
    .find((f) => f <= hoyStr)

  if (!evento) {
    const fechaEsperada = aISO(
      sumarDias(desdeISO(cicloCalendario(hoy, frecuencia, diaPago).fin), 1),
    )
    return { fechaEsperada, diasAtraso: 0, estado: 'no_aplica' }
  }

  let fechaEsperada: string
  if (diaPago !== null && (frecuencia === 'mensual' || frecuencia === 'semanal')) {
    // Salta medio ciclo para no confundir un pago adelantado con el del periodo.
    const salto = Math.ceil(diasTipicosCiclo(frecuencia) / 2)
    const ref = sumarDias(desdeISO(evento), salto - 1)
    fechaEsperada = aISO(
      sumarDias(desdeISO(cicloCalendario(ref, frecuencia, diaPago).fin), 1),
    )
  } else {
    fechaEsperada = aISO(
      sumarDias(desdeISO(finEstimadoCiclo(evento, frecuencia, diasCicloOverride)), 1),
    )
  }

  const diasAtraso = Math.max(0, diffDias(fechaEsperada, hoyStr))
  const estado: EstadoPagoEsperado =
    diasAtraso === 0 ? 'a_tiempo' : diasAtraso <= ventana ? 'en_tolerancia' : 'atrasado'
  return { fechaEsperada, diasAtraso, estado }
}
