/**
 * Capa de datos sobre Google Sheets, usando las APIs de Sheets y Drive
 * directamente desde el navegador con el access token de Google (obtenido por
 * el AuthContext). No hay backend.
 *
 * Responsabilidades:
 * - Bootstrap: encontrar (o crear) el archivo "Mis Finanzas - Datos" en Drive,
 *   con todas las hojas, encabezados y datos iniciales.
 * - Funciones genéricas tipadas: getRows, appendRow, updateRow, deleteRow.
 */

import type {
  HojaNombre,
  RowPorHoja,
  BolsilloRow,
  CuentaRow,
  CategoriaRow,
  ConfigRow,
} from '@/types/sheets'
import { hoyLocal } from './format'
import { regimenEn, serializarHistorial, type Regimen } from './ciclo'

// ---------------------------------------------------------------------------
// Constantes de API
// ---------------------------------------------------------------------------

const NOMBRE_ARCHIVO = 'Mis Finanzas - Datos'
const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files'
/** Prefijo de la clave en localStorage; el id se guarda POR USUARIO. */
const LS_KEY_PREFIX = 'mf_spreadsheet_id'

/** Clave de localStorage del spreadsheet para un usuario concreto. */
function claveUsuario(userId: string): string {
  return `${LS_KEY_PREFIX}:${userId}`
}

// ---------------------------------------------------------------------------
// Definición de hojas (fuente de verdad para columnas, orden y tipos)
// ---------------------------------------------------------------------------

type ColTipo = 'string' | 'number' | 'boolean'

interface ColumnaDef {
  key: string
  tipo: ColTipo
}

interface HojaDef {
  columnas: ColumnaDef[]
}

const s = (key: string): ColumnaDef => ({ key, tipo: 'string' })
const n = (key: string): ColumnaDef => ({ key, tipo: 'number' })
const b = (key: string): ColumnaDef => ({ key, tipo: 'boolean' })

/** Definición de columnas por hoja (el orden define el orden en la hoja). */
const HOJAS: Record<HojaNombre, HojaDef> = {
  Bolsillos: {
    columnas: [
      s('id'),
      s('nombre'),
      n('porcentaje'),
      s('tipo'),
      s('color'),
      n('saldo_inicial'),
      b('activo'),
    ],
  },
  Cuentas: {
    columnas: [
      s('id'),
      s('nombre'),
      s('tipo'),
      n('saldo_inicial'),
      b('activo'),
      s('bolsillo_fijo_id'),
    ],
  },
  Movimientos: {
    columnas: [
      s('id'),
      s('fecha'),
      s('tipo'),
      n('monto'),
      s('bolsillo_id'),
      s('bolsillo_destino_id'),
      s('cuenta_id'),
      s('cuenta_destino_id'),
      s('categoria_id'),
      s('descripcion'),
      s('gasto_fijo_id'),
      s('origen'),
      b('conciliado'),
      s('grupo_id'),
      b('es_quincena'),
    ],
  },
  Categorias: {
    columnas: [s('id'), s('nombre'), s('tipo'), s('bolsillo_default_id')],
  },
  GastosFijos: {
    columnas: [
      s('id'),
      s('nombre'),
      n('monto'),
      s('frecuencia'),
      n('dia'),
      s('bolsillo_id'),
      s('categoria_id'),
      b('activo'),
      s('proximo_pago'),
      s('ultimo_pago'),
    ],
  },
  Metas: {
    columnas: [
      s('id'),
      s('nombre'),
      n('monto_objetivo'),
      s('fecha_objetivo'),
      s('bolsillo_id'),
      s('bolsillo_origen_default_id'),
      s('estado'),
      s('notas'),
    ],
  },
  Prestamos: {
    columnas: [
      s('id'),
      s('persona'),
      n('monto'),
      s('fecha_prestamo'),
      s('fecha_esperada'),
      n('monto_pagado'),
      s('estado'),
      s('tipo_registro'),
      s('movimiento_id'),
      s('notas'),
    ],
  },
  Deudas: {
    columnas: [
      s('id'),
      s('acreedor'),
      n('monto'),
      s('fecha_deuda'),
      s('fecha_vencimiento'),
      n('monto_pagado'),
      s('estado'),
      s('tipo_registro'),
      s('movimiento_id'),
      s('notas'),
    ],
  },
  Inversiones: {
    columnas: [
      s('id'),
      s('nombre'),
      s('tipo'),
      n('monto_invertido'),
      n('monto_retornado'),
      s('fecha'),
      s('estado'),
      s('tipo_registro'),
      s('bolsillo_id'),
      s('cuenta_id'),
      s('movimiento_id'),
      s('notas'),
    ],
  },
  Config: {
    columnas: [s('clave'), s('valor')],
  },
}

/** Orden en que se crean las hojas. */
const ORDEN_HOJAS = Object.keys(HOJAS) as HojaNombre[]

// ---------------------------------------------------------------------------
// Estado del token y del spreadsheet (en memoria)
// ---------------------------------------------------------------------------

let accessToken: string | null = null
let spreadsheetId: string | null = null
/** Mapa nombre de hoja → sheetId numérico (gid), necesario para borrar filas. */
let mapaSheetId: Record<string, number> | null = null

/**
 * Función opcional para refrescar el token de forma silenciosa. La registra el
 * AuthContext; se invoca automáticamente si una llamada devuelve 401.
 */
let refrescarToken: (() => Promise<string | null>) | null = null

/**
 * Refresco de token en curso (single-flight): si varias peticiones reciben 401
 * a la vez, todas esperan ESTA misma promesa en lugar de pedir un token cada una
 * (antes, cada 401 pedía el suyo, GIS rechazaba el anterior y se cerraba sesión).
 */
let refrescoEnVuelo: Promise<string | null> | null = null

/**
 * true cuando el refresco silencioso falló y la sesión quedó vencida. Mientras
 * tanto, toda llamada falla al instante con el error 'sesion' (sin gastar
 * reintentos ni abrir popups). Se limpia al fijar un token nuevo.
 */
let sesionVencida = false
/** Aviso a la UI (AuthContext) cuando la sesión pasa a vencida. */
let alVencerSesion: (() => void) | null = null

/** Establece el access token que usarán las llamadas a las APIs de Google. */
export function setAccessToken(token: string | null): void {
  accessToken = token
  if (token) sesionVencida = false
}

/** Marca (o desmarca) la sesión como vencida; ver `sesionVencida`. */
export function marcarSesionVencida(vencida: boolean): void {
  const antes = sesionVencida
  sesionVencida = vencida
  if (vencida && !antes) alVencerSesion?.()
}

/** ¿La sesión está marcada como vencida? */
export function haySesionVencida(): boolean {
  return sesionVencida
}

/** Registra quién debe enterarse cuando la sesión vence (la UI muestra el aviso). */
export function registrarAlVencerSesion(fn: (() => void) | null): void {
  alVencerSesion = fn
}

/** Registra la función de refresco silencioso del token. */
export function registrarRefrescador(
  fn: (() => Promise<string | null>) | null,
): void {
  refrescarToken = fn
}

/** Devuelve el spreadsheetId actual (o `null` si aún no se ha inicializado). */
export function getSpreadsheetId(): string | null {
  return spreadsheetId
}

function requerirSpreadsheetId(): string {
  if (!spreadsheetId) {
    throw new Error(
      'La base de datos aún no está inicializada. Llama a prepararArranque() primero.',
    )
  }
  return spreadsheetId
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** Genera un identificador único (timestamp en base36 + aleatorio). */
export function generarId(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
}

/** Celda numérica que no se pudo interpretar (se tomó como 0). */
interface CeldaIlegible {
  fila: number
  columna: string
  valor: string
}

/**
 * Interpreta una celda leída con UNFORMATTED_VALUE, que puede llegar como
 * número/booleano reales o como texto (lo que la app escribe con RAW):
 * - number: número real, o texto numérico según `Number()` (igual que antes).
 *   Vacío → 0 en silencio. Otro texto ("1.500.000", "$ 50.000") → 0 como antes,
 *   pero se anota en `ilegible` para avisar en lugar de callarlo.
 * - boolean: true o 'TRUE' (sin importar mayúsculas/espacios).
 * - string (ids, fechas, texto libre): SIEMPRE `String()`, para que un id
 *   "12345" o una fecha nunca se conviertan en número.
 */
function parseCelda(
  valor: unknown,
  tipo: ColTipo,
  ilegible?: (valor: string) => void,
): string | number | boolean {
  if (tipo === 'number') {
    if (typeof valor === 'number') {
      if (Number.isFinite(valor)) return valor
      ilegible?.(String(valor))
      return 0
    }
    const texto = valor === undefined || valor === null ? '' : String(valor)
    const num = Number(texto)
    if (Number.isFinite(num)) return num
    ilegible?.(texto)
    return 0
  }
  if (tipo === 'boolean') {
    return valor === true || String(valor ?? '').trim().toUpperCase() === 'TRUE'
  }
  return valor === undefined || valor === null ? '' : String(valor)
}

function formatCelda(valor: unknown, tipo: ColTipo): string {
  if (valor === undefined || valor === null) return ''
  if (tipo === 'boolean') return valor ? 'TRUE' : 'FALSE'
  return String(valor)
}

function objetoDesdeFila(
  def: HojaDef,
  fila: unknown[],
  ilegible?: (columna: string, valor: string) => void,
): Record<string, unknown> {
  const obj: Record<string, unknown> = {}
  def.columnas.forEach((col, i) => {
    obj[col.key] = parseCelda(fila[i] ?? '', col.tipo, (v) => ilegible?.(col.key, v))
  })
  return obj
}

function filaDesdeObjeto(def: HojaDef, obj: Record<string, unknown>): string[] {
  return def.columnas.map((col) => formatCelda(obj[col.key], col.tipo))
}

// ---------------------------------------------------------------------------
// Errores con mensaje humano (el detalle técnico queda en `detalle` y `cause`)
// ---------------------------------------------------------------------------

export type CodigoErrorApi =
  | 'sin_conexion'
  | 'tiempo_agotado'
  /** Escritura sin respuesta: puede que se haya guardado o no. */
  | 'incierto'
  | 'limite'
  | 'permiso'
  | 'no_existe'
  | 'sesion'
  | 'servidor'
  /** La fila esperada ya no está donde estaba (otro dispositivo cambió la hoja). */
  | 'conflicto'
  | 'rechazado'

/** Error de la capa de datos: `message` es para el usuario; `detalle`, técnico. */
export class ErrorApi extends Error {
  readonly codigo: CodigoErrorApi
  readonly status?: number
  readonly detalle?: string

  constructor(
    codigo: CodigoErrorApi,
    mensaje: string,
    extra: { status?: number; detalle?: string; cause?: unknown } = {},
  ) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.codigo = codigo
    this.status = extra.status
    this.detalle = extra.detalle
    if (extra.cause !== undefined) {
      ;(this as { cause?: unknown }).cause = extra.cause
    }
  }
}

export const MENSAJES_ERROR = {
  sin_conexion: 'Sin conexión. Revisa tu internet e intenta de nuevo.',
  tiempo_agotado: 'Google tardó demasiado en responder. Intenta de nuevo en un momento.',
  incierto_tiempo:
    'Google tardó demasiado en responder y no sabemos si el cambio se guardó. ' +
    'Recarga la app y revisa antes de intentarlo de nuevo, para no duplicarlo.',
  incierto_red:
    'Se perdió la conexión con Google y no sabemos si el cambio se guardó. ' +
    'Recarga la app y revisa antes de intentarlo de nuevo, para no duplicarlo.',
  limite: 'Demasiadas solicitudes, intenta de nuevo en unos segundos.',
  permiso: 'No tienes permiso para esta hoja.',
  permiso_scope:
    'Permisos de Google insuficientes. Cierra sesión y vuelve a entrar para conceder el acceso a Drive.',
  no_existe: 'La hoja no existe o fue movida a la papelera.',
  sesion: 'Tu sesión de Google expiró. Vuelve a iniciar sesión.',
  sesion_vencida:
    'Tu sesión de Google venció y no se guardó nada. Toca "Reconectar" arriba y vuelve a intentarlo.',
  servidor: 'Google tuvo un problema al responder. Intenta de nuevo en un momento.',
  conflicto: 'Los datos cambiaron en otro dispositivo, recarga la app.',
} as const

/** Mensaje + detalle técnico (para la página de Diagnóstico). */
export function detalleError(e: unknown): string {
  if (e instanceof ErrorApi) {
    return e.detalle ? `${e.message}\nDetalle: ${e.detalle}` : e.message
  }
  return e instanceof Error ? e.message : String(e)
}

function errorConflicto(detalle: string): ErrorApi {
  return new ErrorApi('conflicto', MENSAJES_ERROR.conflicto, { detalle })
}

/** Convierte una respuesta no-ok de Google en un ErrorApi con mensaje humano. */
async function errorDesdeRespuesta(res: Response): Promise<ErrorApi> {
  const cuerpo = await res.text().catch(() => '')
  const status = res.status
  const detalle = `HTTP ${status}${cuerpo ? `: ${cuerpo.slice(0, 2000)}` : ''}`
  const extra = { status, detalle }
  if (status === 401) {
    return new ErrorApi(
      'sesion',
      sesionVencida ? MENSAJES_ERROR.sesion_vencida : MENSAJES_ERROR.sesion,
      extra,
    )
  }
  if (status === 403) {
    if (/SCOPE|insufficient/i.test(cuerpo)) {
      return new ErrorApi('permiso', MENSAJES_ERROR.permiso_scope, extra)
    }
    if (/rateLimit|RATE_LIMIT|quota|RESOURCE_EXHAUSTED/i.test(cuerpo)) {
      return new ErrorApi('limite', MENSAJES_ERROR.limite, extra)
    }
    return new ErrorApi('permiso', MENSAJES_ERROR.permiso, extra)
  }
  if (status === 404) return new ErrorApi('no_existe', MENSAJES_ERROR.no_existe, extra)
  if (status === 429) return new ErrorApi('limite', MENSAJES_ERROR.limite, extra)
  if (status >= 500) return new ErrorApi('servidor', MENSAJES_ERROR.servidor, extra)
  return new ErrorApi('rechazado', `Google rechazó la solicitud (código ${status}).`, extra)
}

// ---------------------------------------------------------------------------
// Cliente HTTP: Bearer token, timeout, reintentos y refresco ante 401
// ---------------------------------------------------------------------------
//
// Política de reintentos (una escritura NUNCA se reintenta a ciegas: un
// `append` repetido duplicaría la fila):
// - Lecturas (GET): reintento ante error de red, timeout, 429 y 5xx.
// - Escrituras (POST/PUT): reintento SOLO ante 429 (Google la rechazó antes de
//   procesarla). Un timeout o error de red en una escritura NO se reintenta: se
//   lanza un error 'incierto' que pide revisar antes de repetir.
// - Ambas: ante 401 se refresca el token una vez y se repite.
// Máximo 3 intentos, backoff exponencial con jitter. Timeout de 20 s por intento.

const MAX_INTENTOS = 3
const TIMEOUT_MS = 20_000

const esperaReal = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
let esperar: (ms: number) => Promise<void> = esperaReal
let timeoutMs = TIMEOUT_MS

/** Espera antes del intento n+1: 400 ms · 2^(n−1) + jitter de hasta 300 ms. */
function backoff(intento: number): number {
  return 400 * 2 ** (intento - 1) + Math.floor(Math.random() * 300)
}

function sinConexion(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/** Fetch con Bearer token, timeout, reintentos y refresco ante 401, SIN lanzar en !ok. */
async function apiFetchRaw(url: string, init: RequestInit = {}): Promise<Response> {
  const metodo = (init.method ?? 'GET').toUpperCase()
  const esLectura = metodo === 'GET'
  let refrescado = false
  let intento = 1

  for (;;) {
    if (sinConexion()) {
      throw new ErrorApi('sin_conexion', MENSAJES_ERROR.sin_conexion, {
        detalle: `${metodo} ${url}: navigator.onLine = false`,
      })
    }
    if (sesionVencida) {
      throw new ErrorApi('sesion', MENSAJES_ERROR.sesion_vencida, {
        detalle: `${metodo} ${url}: sesión vencida (no se envió la solicitud)`,
      })
    }
    if (!accessToken) {
      throw new ErrorApi('sesion', 'No hay una sesión de Google activa.')
    }
    // Toda escritura invalida el índice id → fila (antes y después de enviarse).
    if (!esLectura) invalidarIndice()

    const control = new AbortController()
    const timer = setTimeout(() => control.abort(), timeoutMs)
    let res: Response
    try {
      res = await fetch(url, {
        ...init,
        signal: control.signal,
        headers: {
          ...(init.headers ?? {}),
          Authorization: `Bearer ${accessToken}`,
        },
      })
    } catch (e) {
      const porTiempo = control.signal.aborted
      const detalle = `${metodo} ${url}: ${porTiempo ? `sin respuesta en ${timeoutMs} ms` : String(e)}`
      if (esLectura && intento < MAX_INTENTOS) {
        await esperar(backoff(intento))
        intento++
        continue
      }
      if (!esLectura) {
        throw new ErrorApi(
          'incierto',
          porTiempo ? MENSAJES_ERROR.incierto_tiempo : MENSAJES_ERROR.incierto_red,
          { detalle, cause: e },
        )
      }
      if (!porTiempo || sinConexion()) {
        throw new ErrorApi('sin_conexion', MENSAJES_ERROR.sin_conexion, { detalle, cause: e })
      }
      throw new ErrorApi('tiempo_agotado', MENSAJES_ERROR.tiempo_agotado, { detalle, cause: e })
    } finally {
      clearTimeout(timer)
      if (!esLectura) invalidarIndice()
    }

    // Token expirado/invalidado: refresca UNA vez (compartido entre todas las
    // peticiones que reciban 401 a la vez) y repite.
    if (res.status === 401 && !refrescado && refrescarToken) {
      refrescado = true
      const nuevo = await refrescarCompartido()
      if (nuevo) {
        accessToken = nuevo
        continue
      }
      // El refresco falló: la sesión queda vencida (la UI ofrece reconectar).
      marcarSesionVencida(true)
      return res
    }

    const reintentable = res.status === 429 || (esLectura && res.status >= 500)
    if (reintentable && intento < MAX_INTENTOS) {
      await esperar(backoff(intento))
      intento++
      continue
    }
    return res
  }
}

/** Ejecuta el refrescador registrado una sola vez aunque lo pidan muchas peticiones. */
function refrescarCompartido(): Promise<string | null> {
  if (!refrescoEnVuelo && refrescarToken) {
    const fn = refrescarToken
    refrescoEnVuelo = (async () => {
      try {
        return await fn()
      } catch {
        return null
      } finally {
        refrescoEnVuelo = null
      }
    })()
  }
  return refrescoEnVuelo ?? Promise.resolve(null)
}

/** Como apiFetchRaw pero lanza un ErrorApi con mensaje humano si la respuesta no es ok. */
async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await apiFetchRaw(url, init)
  if (!res.ok) throw await errorDesdeRespuesta(res)
  return res
}

async function apiJson<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await apiFetch(url, init)
  return (await res.json()) as T
}

function jsonBody(body: unknown): RequestInit {
  return {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}

// ---------------------------------------------------------------------------
// Datos iniciales
// ---------------------------------------------------------------------------

/**
 * Semilla NEUTRA de una hoja NUEVA (A-01): un solo bolsillo de gasto al 100 %,
 * sin bolsillos religiosos ni bancos con nombre propio. Solo se usa al crear un
 * archivo (o una pestaña que falte): nunca se aplica a pestañas con datos.
 */
function bolsillosIniciales(): BolsilloRow[] {
  const base: Omit<BolsilloRow, 'id'>[] = [
    { nombre: 'Gastos del día a día', porcentaje: 100, tipo: 'gasto', color: '#ef4444', saldo_inicial: 0, activo: true },
  ]
  return base.map((x) => ({ id: generarId(), ...x }))
}

function cuentasIniciales(): CuentaRow[] {
  const base: Omit<CuentaRow, 'id'>[] = [
    { nombre: 'Cuenta principal', tipo: 'banco', saldo_inicial: 0, activo: true, bolsillo_fijo_id: '' },
    { nombre: 'Efectivo', tipo: 'efectivo', saldo_inicial: 0, activo: true, bolsillo_fijo_id: '' },
  ]
  return base.map((x) => ({ id: generarId(), ...x }))
}

function categoriasIniciales(): CategoriaRow[] {
  const egresos = [
    'Mercado',
    'Transporte',
    'Comida fuera',
    'Servicios',
    'Salud',
    'Entretenimiento',
    'Educación',
  ]
  // Nota: hojas antiguas pueden tener una categoría "Quincena"; el motor de
  // ciclos (ciclo.ts) sigue reconociéndola por compatibilidad.
  const ingresos = ['Salario', 'Ingreso extra']
  return [
    ...egresos.map(
      (nombre): CategoriaRow => ({
        id: generarId(),
        nombre,
        tipo: 'egreso',
        bolsillo_default_id: '',
      }),
    ),
    ...ingresos.map(
      (nombre): CategoriaRow => ({
        id: generarId(),
        nombre,
        tipo: 'ingreso',
        bolsillo_default_id: '',
      }),
    ),
  ]
}

function configInicial(): ConfigRow[] {
  const hoy = hoyLocal()
  return [
    { clave: 'moneda', valor: 'COP' },
    { clave: 'ciclo', valor: 'mensual' },
    { clave: 'fecha_inicio_ciclo', valor: hoy },
  ]
}

/** Filas iniciales por hoja (las que no aparecen arrancan solo con encabezados). */
export function datosIniciales(): Partial<Record<HojaNombre, Record<string, unknown>[]>> {
  return {
    Bolsillos: bolsillosIniciales(),
    Cuentas: cuentasIniciales(),
    Categorias: categoriasIniciales(),
    Config: configInicial(),
  } as unknown as Partial<Record<HojaNombre, Record<string, unknown>[]>>
}

// ---------------------------------------------------------------------------
// Bootstrap: encontrar o crear el archivo
// ---------------------------------------------------------------------------

/**
 * Verifica un archivo por id con drive.files.get (permitido con drive.file para
 * archivos creados por la app). Devuelve:
 * - 'ok' si existe y no está en la papelera,
 * - 'no_existe' si es 404 o está en la papelera,
 * - lanza un ErrorApi claro ante 403 de scope u otros fallos.
 */
async function verificarArchivo(id: string): Promise<'ok' | 'no_existe'> {
  const res = await apiFetchRaw(
    `${DRIVE_FILES}/${encodeURIComponent(id)}?fields=id,trashed`,
  )
  if (res.status === 404) return 'no_existe'
  if (!res.ok) throw await errorDesdeRespuesta(res)
  const data = (await res.json()) as { trashed?: boolean }
  return data.trashed ? 'no_existe' : 'ok'
}

/**
 * Construye los rangos (encabezados + datos iniciales) para las hojas indicadas,
 * listos para un `values:batchUpdate`.
 */
function rangosEncabezadosYDatos(
  hojas: HojaNombre[],
): { range: string; values: string[][] }[] {
  const iniciales = datosIniciales()
  return hojas.map((hoja) => {
    const def = HOJAS[hoja]
    const encabezados = def.columnas.map((c) => c.key)
    const filas = (iniciales[hoja] ?? []).map((obj) => filaDesdeObjeto(def, obj))
    return { range: `${hoja}!A1`, values: [encabezados, ...filas] }
  })
}

/**
 * Crea el archivo con todas sus pestañas (vacías) y guarda su id para el usuario
 * ANTES de sembrar datos. La siembra la hace `sincronizarEncabezados`, que la
 * completa también en el arranque siguiente si esta vez falló: así un fallo a
 * mitad del primer uso nunca crea un segundo archivo.
 */
async function crearArchivo(userId: string): Promise<string> {
  const body = {
    properties: { title: NOMBRE_ARCHIVO },
    sheets: ORDEN_HOJAS.map((nombre) => ({ properties: { title: nombre } })),
  }
  const data = await apiJson<{ spreadsheetId: string }>(SHEETS_BASE, {
    method: 'POST',
    ...jsonBody(body),
  })
  guardarIdLocal(userId, data.spreadsheetId)
  // Marca el archivo como de la app para encontrarlo en otros dispositivos aunque
  // lo renombren. Es opcional: si falla, el arranque sigue igual.
  await etiquetarArchivo(data.spreadsheetId)
  return data.spreadsheetId
}

/** Propiedad privada de la app con la que se marcan los archivos que crea. */
const PROPIEDAD_APP = { app: 'mis-finanzas' } as const

/** files.patch con appProperties; nunca lanza (lo hace todo lo posible y ya). */
async function etiquetarArchivo(id: string): Promise<void> {
  try {
    await apiFetch(`${DRIVE_FILES}/${encodeURIComponent(id)}?fields=id`, {
      method: 'PATCH',
      ...jsonBody({ appProperties: PROPIEDAD_APP }),
    })
  } catch {
    /* Sin etiqueta el archivo se sigue encontrando por nombre. */
  }
}

/** Un archivo de la app encontrado en el Drive del usuario. */
export interface ArchivoEncontrado {
  id: string
  nombre: string
  /** Fecha de última modificación (ISO 8601, de Drive). */
  modificado: string
  /** true si lleva la etiqueta appProperties de la app (archivos nuevos). */
  etiquetado: boolean
}

/**
 * Busca en Drive las hojas de la app (drive.files.list). Con el scope
 * drive.file, Drive solo devuelve archivos a los que la app tiene acceso (los
 * que ella creó o que el usuario abrió con ella): por eso se puede listar sin
 * pedir más permisos. Busca por nombre o por la etiqueta appProperties (si el
 * usuario renombró una hoja nueva), sin las de la papelera, de la más reciente
 * a la más antigua; las etiquetadas primero.
 */
export async function buscarArchivosDeLaApp(): Promise<ArchivoEncontrado[]> {
  const q =
    `(name = '${NOMBRE_ARCHIVO}' or appProperties has { key='app' and value='${PROPIEDAD_APP.app}' })` +
    ` and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,modifiedTime,appProperties)',
    orderBy: 'modifiedTime desc',
    pageSize: '20',
    spaces: 'drive',
  })
  const data = await apiJson<{
    files?: { id: string; name?: string; modifiedTime?: string; appProperties?: Record<string, string> }[]
  }>(`${DRIVE_FILES}?${params.toString()}`)
  const archivos = (data.files ?? []).map((f) => ({
    id: f.id,
    nombre: f.name ?? NOMBRE_ARCHIVO,
    modificado: f.modifiedTime ?? '',
    etiquetado: f.appProperties?.app === PROPIEDAD_APP.app,
  }))
  // Orden estable: etiquetados primero, cada grupo por fecha descendente.
  return [...archivos.filter((a) => a.etiquetado), ...archivos.filter((a) => !a.etiquetado)]
}

/**
 * Extrae el id de una hoja a partir de lo que pegue el usuario: una URL de
 * Google Sheets (https://docs.google.com/spreadsheets/d/<id>/edit…) o el id
 * solo. Devuelve null si no parece ninguno de los dos.
 */
export function extraerIdHoja(texto: string): string | null {
  const t = texto.trim()
  if (!t) return null
  const enUrl = t.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,})/)
  if (enUrl) return enUrl[1]
  if (/^[A-Za-z0-9_-]{10,}$/.test(t)) return t
  return null
}

/**
 * Migración ligera y siembra del archivo. Es idempotente:
 *
 * 1) Consulta las pestañas reales del spreadsheet (spreadsheets.get).
 * 2) CREA (addSheet) las hojas definidas en HOJAS que aún no existan.
 * 3) Lee las dos primeras filas de las pestañas que sí existían.
 * 4) Si NINGUNA pestaña tiene contenido (archivo recién creado, o cuya siembra
 *    falló), escribe encabezados y datos iniciales en todas. En otro caso:
 *    encabezados + datos iniciales solo en las pestañas recién creadas, y solo
 *    el encabezado (fila 1) en las existentes cuyo encabezado difiera. Una
 *    pestaña con datos nunca recibe datos iniciales.
 * Todo en un único `values:batchUpdate`.
 *
 * @returns Los nombres de las hojas creadas, sembradas o cuyo encabezado se corrigió.
 */
export async function sincronizarEncabezados(): Promise<string[]> {
  const id = requerirSpreadsheetId()

  // 1) Pestañas que realmente existen en el archivo.
  const meta = await apiJson<{
    sheets?: { properties?: { title?: string; sheetId?: number } }[]
  }>(`${SHEETS_BASE}/${id}?fields=${encodeURIComponent('sheets.properties(title,sheetId)')}`)
  const existentes = new Set(
    (meta.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  )
  // De paso guarda los gid (sirven para borrar filas sin otra consulta).
  const gids: Record<string, number> = {}
  for (const sh of meta.sheets ?? []) {
    const t = sh.properties?.title
    if (t && typeof sh.properties?.sheetId === 'number') gids[t] = sh.properties.sheetId
  }
  mapaSheetId = gids

  // 2) Crea las hojas definidas que falten.
  const faltantes = ORDEN_HOJAS.filter((h) => !existentes.has(h))
  if (faltantes.length > 0) {
    await apiFetch(`${SHEETS_BASE}/${id}:batchUpdate`, {
      method: 'POST',
      ...jsonBody({
        requests: faltantes.map((title) => ({
          addSheet: { properties: { title } },
        })),
      }),
    })
    mapaSheetId = null // los gid cambiaron; invalida el caché
  }

  // 3) Dos primeras filas de las pestañas que ya existían (encabezado + ¿datos?).
  const aRevisar = ORDEN_HOJAS.filter((h) => existentes.has(h))
  let primeras: string[][][] = []
  if (aRevisar.length > 0) {
    const query = aRevisar
      .map((h) => `ranges=${encodeURIComponent(`${h}!A1:Z2`)}`)
      .join('&')
    const vg = await apiJson<{ valueRanges?: { values?: string[][] }[] }>(
      `${SHEETS_BASE}/${id}/values:batchGet?${query}`,
    )
    primeras = aRevisar.map((_, i) => vg.valueRanges?.[i]?.values ?? [])
  }
  const tieneContenido = (filas: string[][]) =>
    filas.some((f) => (f ?? []).some((c) => String(c ?? '').trim() !== ''))
  const archivoVacio = primeras.every((f) => !tieneContenido(f))

  // 4) Qué escribir.
  const data: { range: string; values: string[][] }[] = []
  const cambiadas: string[] = []
  if (archivoVacio) {
    data.push(...rangosEncabezadosYDatos(ORDEN_HOJAS))
    cambiadas.push(...ORDEN_HOJAS)
  } else {
    data.push(...rangosEncabezadosYDatos(faltantes))
    cambiadas.push(...faltantes)
    aRevisar.forEach((hoja, i) => {
      const esperado = HOJAS[hoja].columnas.map((c) => c.key)
      const actual = primeras[i][0] ?? []
      const coincide =
        actual.length === esperado.length &&
        esperado.every((clave, j) => actual[j] === clave)
      if (!coincide) {
        data.push({ range: `${hoja}!A1`, values: [esperado] })
        cambiadas.push(hoja)
      }
    })
  }

  if (data.length > 0) {
    await apiFetch(`${SHEETS_BASE}/${id}/values:batchUpdate`, {
      method: 'POST',
      ...jsonBody({ valueInputOption: 'RAW', data }),
    })
  }

  return cambiadas
}

/** Usuario para el que se resolvió el spreadsheet actual (sub/id de Google). */
let usuarioActualId: string | null = null

function guardarIdLocal(userId: string, id: string): void {
  try {
    localStorage.setItem(claveUsuario(userId), id)
  } catch {
    /* localStorage puede no estar disponible; no es crítico. */
  }
}

/** spreadsheetId en memoria, solo si pertenece a ese usuario (o null). */
export function getSpreadsheetIdPara(userId: string): string | null {
  return spreadsheetId && usuarioActualId === userId ? spreadsheetId : null
}

/**
 * Olvida el estado en memoria de la capa de datos (spreadsheet, usuario, mapa de
 * pestañas). Se llama al cerrar sesión para que otra cuenta no herede el archivo
 * anterior. No toca localStorage ni la hoja.
 */
export function resetDatos(): void {
  spreadsheetId = null
  usuarioActualId = null
  mapaSheetId = null
  invalidarIndice()
  avisosCeldas = new Map()
  avisosMostrados.clear()
}

/**
 * Resultado del arranque (DataProvider decide qué pantalla mostrar):
 * - 'listo': hay una hoja conectada y preparada. `conectadaAutomaticamente`
 *   indica que se encontró UNA hoja en Drive y se conectó sola (aviso único).
 * - 'eleccion': no hay id válido en este dispositivo y hay que preguntar:
 *   `archivos` con 2+ hojas encontradas (elegir una o empezar de cero), o vacío
 *   (ninguna encontrada, o `motivo: 'fallo'` si no se pudo buscar): pantalla
 *   "¿Ya usas Mis Finanzas en otro dispositivo?". Nada se crea sin que el
 *   usuario lo pida.
 */
export type ResultadoArranque =
  | { tipo: 'listo'; id: string; conectadaAutomaticamente?: ArchivoEncontrado }
  | { tipo: 'eleccion'; archivos: ArchivoEncontrado[]; motivo: 'varias' | 'ninguna' | 'fallo'; detalle?: string }

/** Fija la hoja como la actual del usuario, la guarda y la prepara (siembra/migra). */
async function usarHoja(userId: string, id: string): Promise<string> {
  spreadsheetId = id
  usuarioActualId = userId
  mapaSheetId = null
  guardarIdLocal(userId, id)
  try {
    await sincronizarEncabezados()
  } catch (e) {
    // El id ya quedó guardado en localStorage: el próximo intento lo reutiliza.
    // Se olvida en memoria para que ese intento vuelva a pasar por la
    // preparación en lugar de dar el archivo por listo.
    resetDatos()
    if (e instanceof ErrorApi) {
      throw new ErrorApi(
        e.codigo,
        `${e.message} Tu hoja ya existe; al reintentar se terminará de preparar sin crear otra.`,
        { status: e.status, detalle: e.detalle, cause: e },
      )
    }
    throw e
  }
  return id
}

/**
 * Arranque de la base de datos (A-02). Nunca crea un archivo por su cuenta:
 * 1) Si este dispositivo ya tiene un id guardado y el archivo existe, lo usa
 *    (cero llamadas extra para usuarios existentes).
 * 2) Si no (dispositivo nuevo, otro navegador, incógnito, o el archivo está en
 *    la papelera), busca las hojas de la app en Drive:
 *    - exactamente una → la conecta sola;
 *    - varias, ninguna, o la búsqueda falla → 'eleccion' (pregunta al usuario).
 * Para crear una hoja nueva, el usuario lo pide explícitamente: `crearHojaNueva`.
 *
 * @param userId Identificador estable del usuario (sub/id de Google).
 */
export async function prepararArranque(userId: string): Promise<ResultadoArranque> {
  if (spreadsheetId && usuarioActualId === userId) return { tipo: 'listo', id: spreadsheetId }

  const cacheado =
    typeof localStorage !== 'undefined' ? localStorage.getItem(claveUsuario(userId)) : null
  if (cacheado && (await verificarArchivo(cacheado)) === 'ok') {
    return { tipo: 'listo', id: await usarHoja(userId, cacheado) }
  }

  let archivos: ArchivoEncontrado[]
  try {
    archivos = await buscarArchivosDeLaApp()
  } catch (e) {
    return { tipo: 'eleccion', archivos: [], motivo: 'fallo', detalle: detalleError(e) }
  }
  if (archivos.length === 1) {
    const [unico] = archivos
    return { tipo: 'listo', id: await usarHoja(userId, unico.id), conectadaAutomaticamente: unico }
  }
  return { tipo: 'eleccion', archivos, motivo: archivos.length > 1 ? 'varias' : 'ninguna' }
}

/**
 * Crea una hoja nueva (solo cuando el usuario lo elige) y la prepara. El id se
 * guarda apenas existe el archivo, antes de sembrar, así un fallo a mitad nunca
 * lleva a crear un segundo archivo: el reintento entra por el id guardado.
 */
export async function crearHojaNueva(userId: string): Promise<string> {
  const id = await crearArchivo(userId)
  return usarHoja(userId, id)
}

/**
 * Conecta una hoja existente elegida de la lista o pegada por el usuario (URL
 * completa de Google Sheets o id). Verifica el acceso con drive.files.get: solo
 * funciona con hojas creadas por esta app (scope drive.file).
 */
export async function conectarSpreadsheetId(userId: string, texto: string): Promise<string> {
  const id = extraerIdHoja(texto)
  if (!id) {
    throw new Error(
      'Eso no parece un enlace de Google Sheets. Copia la dirección completa de la hoja ' +
        '(empieza por https://docs.google.com/spreadsheets/d/…) o solo su id.',
    )
  }
  const estado = await verificarArchivo(id).catch((e) => {
    if (e instanceof ErrorApi && (e.codigo === 'permiso' || e.codigo === 'no_existe')) return 'no_existe' as const
    throw e
  })
  if (estado !== 'ok') {
    throw new Error(
      'No encontramos esa hoja, está en la papelera, o la app no tiene acceso a ella. ' +
        'Solo se pueden conectar hojas creadas por Mis Finanzas con esta misma cuenta de Google.',
    )
  }
  return usarHoja(userId, id)
}

// ---------------------------------------------------------------------------
// Funciones genéricas de acceso a datos
// ---------------------------------------------------------------------------

// --- Lectura (un solo values:batchGet) e índice id → fila ----------------------

/** Parámetros de lectura: valores sin formato (números reales), fechas como texto. */
const LECTURA_SIN_FORMATO =
  'valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING'

/**
 * Índice id → fila (1-based) por hoja, construido con cada lectura completa o de
 * la columna A. Evita releer la columna A al actualizar/borrar: se usa como
 * pista y la guardia (relectura de la celda A justo antes de escribir) sigue
 * vigente. Toda escritura lo invalida (ver `invalidarIndice`). Un id repetido
 * se marca con -1 (ambiguo) para forzar la ubicación completa.
 */
let indiceFilas = new Map<HojaNombre, Map<string, number>>()
/** Cambia con cada escritura: una lectura que empezó antes no reconstruye el índice. */
let versionIndice = 0

function invalidarIndice(): void {
  indiceFilas = new Map()
  versionIndice++
}

function construirIndice(hoja: HojaNombre, colA: unknown[]): Map<string, number> {
  const mapa = new Map<string, number>()
  for (let i = 1; i < colA.length; i++) {
    const id = String(colA[i] ?? '')
    if (!id) continue
    if (mapa.has(id)) {
      // En Config gana la primera clave (como al leer); en el resto, ambiguo.
      if (hoja !== 'Config') mapa.set(id, -1)
    } else {
      mapa.set(id, i + 1)
    }
  }
  return mapa
}

/** Avisos de celdas numéricas ilegibles de la última lectura de cada hoja. */
export interface AvisoCeldas {
  hoja: HojaNombre
  celdas: number
  ejemplos: CeldaIlegible[]
}
let avisosCeldas = new Map<HojaNombre, AvisoCeldas>()
/** Último aviso mostrado en consola por hoja (para no repetirlo en cada lectura). */
const avisosMostrados = new Map<HojaNombre, string>()

/** Celdas numéricas que no se pudieron interpretar (para Diagnóstico). */
export function obtenerAvisosCeldas(): AvisoCeldas[] {
  return [...avisosCeldas.values()].filter((a) => a.celdas > 0)
}

/** Convierte las filas crudas de una hoja en objetos y registra los avisos. */
function filasAObjetos<K extends HojaNombre>(hoja: K, filas: unknown[][]): RowPorHoja[K][] {
  const def = HOJAS[hoja]
  const ilegibles: CeldaIlegible[] = []
  let total = 0
  const datos = filas.slice(1).map((f, i) =>
    objetoDesdeFila(def, f ?? [], (columna, valor) => {
      total++
      if (ilegibles.length < 5) ilegibles.push({ fila: i + 2, columna, valor })
    }),
  )
  avisosCeldas.set(hoja, { hoja, celdas: total, ejemplos: ilegibles })
  const firma = total > 0 ? `${total}:${JSON.stringify(ilegibles[0])}` : ''
  if (firma && avisosMostrados.get(hoja) !== firma) {
    console.warn(
      `[Mis Finanzas] ${hoja}: ${total} celda(s) numérica(s) no se pudieron interpretar y se ` +
        `tomaron como 0. Ejemplos: ` +
        ilegibles.map((c) => `fila ${c.fila}, ${c.columna} = "${c.valor}"`).join('; '),
    )
  }
  avisosMostrados.set(hoja, firma)
  return datos as unknown as RowPorHoja[K][]
}

/** Hojas que carga el store de la app (FinanzasContext) en cada refresco. */
export const HOJAS_DEL_STORE = [
  'Bolsillos',
  'Cuentas',
  'Categorias',
  'Movimientos',
  'GastosFijos',
  'Metas',
  'Prestamos',
  'Inversiones',
  'Config',
  'Deudas',
] as const satisfies readonly HojaNombre[]

/** Filas de cada hoja pedida, leídas en UN `values:batchGet`. */
export type DatosHojas<K extends HojaNombre> = { [H in K]: RowPorHoja[H][] }

/**
 * Lee varias hojas completas en una sola petición (`values:batchGet`, rangos =
 * nombres de hoja) con valores sin formato. Reconstruye el índice id → fila de
 * cada hoja leída (si ninguna escritura ocurrió mientras tanto).
 */
export async function leerHojas<K extends HojaNombre>(hojas: readonly K[]): Promise<DatosHojas<K>> {
  const id = requerirSpreadsheetId()
  const version = versionIndice
  const query = hojas.map((h) => `ranges=${encodeURIComponent(h)}`).join('&')
  const data = await apiJson<{ valueRanges?: { values?: unknown[][] }[] }>(
    `${SHEETS_BASE}/${id}/values:batchGet?${query}&${LECTURA_SIN_FORMATO}`,
  )
  const salida = {} as DatosHojas<K>
  hojas.forEach((hoja, i) => {
    const filas = data.valueRanges?.[i]?.values ?? []
    salida[hoja] = filasAObjetos(hoja, filas) as DatosHojas<K>[K]
    if (version === versionIndice) {
      indiceFilas.set(hoja, construirIndice(hoja, filas.map((f) => f?.[0])))
    }
  })
  return salida
}

/**
 * Lee todas las filas de datos de una hoja (excluye la fila de encabezados).
 * Usa el mismo camino que `leerHojas` (valores sin formato, avisos, índice).
 * Nota: en la hoja, la primera fila de datos es la fila 2 (la 1 es encabezado);
 * por eso el índice `i` del arreglo devuelto corresponde a la fila `i + 2`.
 */
export async function getRows<K extends HojaNombre>(
  hoja: K,
): Promise<RowPorHoja[K][]> {
  return (await leerHojas([hoja]))[hoja]
}

/** Agrega una fila al final de la hoja. */
export async function appendRow<K extends HojaNombre>(
  hoja: K,
  datos: RowPorHoja[K],
): Promise<void> {
  await appendRows(hoja, [datos])
}

/**
 * Agrega varias filas al final de la hoja en UNA sola petición (values:append).
 * La API es atómica por petición: si falla, no se escribe ninguna fila.
 */
export async function appendRows<K extends HojaNombre>(
  hoja: K,
  filas: RowPorHoja[K][],
): Promise<void> {
  if (filas.length === 0) return
  const id = requerirSpreadsheetId()
  const def = HOJAS[hoja]
  const valores = filas.map((datos) =>
    filaDesdeObjeto(def, datos as unknown as Record<string, unknown>),
  )
  const range = encodeURIComponent(`${hoja}!A1`)
  const url =
    `${SHEETS_BASE}/${id}/values/${range}:append` +
    `?valueInputOption=RAW&insertDataOption=INSERT_ROWS`
  await apiFetch(url, { method: 'POST', ...jsonBody({ values: valores }) })
}

// --- Localizar filas y guardia de concurrencia -------------------------------
//
// Todas las escrituras sobre filas existentes las ubican por su id (columna A;
// en Config, la clave) con una lectura de la columna A hecha JUSTO antes de
// escribir, sin otra petición en medio. Si un número de fila viene de una
// lectura anterior (con otras peticiones en medio), `asegurarFilas` relee esas
// celdas y, si alguna ya no tiene el id esperado, vuelve a ubicarlas una vez; si
// el id ya no está o está repetido, lanza 'conflicto' en vez de escribir sobre
// otra fila.

/** Columna A de una hoja: valor por fila (índice 0 = fila 1, el encabezado). */
async function leerColumnaA(hoja: HojaNombre): Promise<string[]> {
  const id = requerirSpreadsheetId()
  const version = versionIndice
  const url =
    `${SHEETS_BASE}/${id}/values/${encodeURIComponent(`${hoja}!A:A`)}?${LECTURA_SIN_FORMATO}`
  const data = await apiJson<{ values?: unknown[][] }>(url)
  const colA = (data.values ?? []).map((f) => String(f?.[0] ?? ''))
  if (version === versionIndice) indiceFilas.set(hoja, construirIndice(hoja, colA))
  return colA
}

/**
 * Vuelve a agregar las filas (copias completas) cuyo id ya no está en la hoja;
 * las que siguen ahí no se tocan. Es el "deshacer" idempotente de un borrado:
 * si el borrado no llegó a aplicarse (p. ej. tiempo agotado), no duplica nada.
 * Las filas reinsertadas quedan al final de la hoja (cambia el orden, no los
 * datos). Devuelve cuántas filas agregó.
 */
export async function reinsertarSiFaltan<K extends HojaNombre>(
  hoja: K,
  filas: RowPorHoja[K][],
): Promise<number> {
  if (filas.length === 0) return 0
  const presentes = new Set((await leerColumnaA(hoja)).slice(1))
  const faltan = filas.filter(
    (f) => !presentes.has(String((f as unknown as Record<string, unknown>)[HOJAS[hoja].columnas[0].key])),
  )
  await appendRows(hoja, faltan)
  return faltan.length
}

/**
 * Fila (1-based) del id en una columna A ya leída, o null si no está. Un id
 * repetido es ambiguo y lanza 'conflicto'; en Config gana la primera clave, que
 * es la que usa la app al leer (`find`).
 */
function filaEnColumna(hoja: HojaNombre, colA: string[], id: string): number | null {
  const filas: number[] = []
  for (let i = 1; i < colA.length; i++) if (colA[i] === id) filas.push(i + 1)
  if (filas.length === 0) return null
  if (filas.length > 1 && hoja !== 'Config') {
    throw errorConflicto(`El id "${id}" aparece repetido en ${hoja} (filas ${filas.join(', ')}).`)
  }
  return filas[0]
}

/**
 * Guardia para números de fila que salieron de una lectura anterior: relee la
 * celda A de cada fila y comprueba que sigue el id esperado. Si alguna no
 * coincide, vuelve a ubicar todas una vez; si un id ya no está o es ambiguo,
 * lanza 'conflicto'. Devuelve id → fila vigente.
 */
export async function asegurarFilas(
  hoja: HojaNombre,
  esperadas: { id: string; fila: number }[],
): Promise<Map<string, number>> {
  if (esperadas.length === 0) return new Map()
  const sp = requerirSpreadsheetId()
  const query = esperadas
    .map((e) => `ranges=${encodeURIComponent(`${hoja}!A${e.fila}`)}`)
    .join('&')
  const vg = await apiJson<{ valueRanges?: { values?: unknown[][] }[] }>(
    `${SHEETS_BASE}/${sp}/values:batchGet?${query}&${LECTURA_SIN_FORMATO}`,
  )
  const vr = vg.valueRanges ?? []
  const coinciden = esperadas.every(
    (e, i) => String(vr[i]?.values?.[0]?.[0] ?? '') === e.id,
  )
  if (coinciden) return new Map(esperadas.map((e) => [e.id, e.fila]))

  // Algo se movió: re-ubicar una sola vez.
  const colA = await leerColumnaA(hoja)
  const mapa = new Map<string, number>()
  for (const e of esperadas) {
    const fila = filaEnColumna(hoja, colA, e.id)
    if (fila === null) {
      throw errorConflicto(`"${e.id}" ya no está en ${hoja} (se esperaba en la fila ${e.fila}).`)
    }
    mapa.set(e.id, fila)
  }
  return mapa
}

/**
 * Ubica las filas de varios ids justo antes de escribir.
 * - Si el índice id → fila tiene a todos, relee solo sus celdas A (guardia) y,
 *   si coinciden, listo (1 lectura pequeña en vez de la columna A completa).
 * - Si falta alguno o algo se movió, lee la columna A y ubica de nuevo.
 * Un id ausente lanza 'conflicto', salvo con `omitirFaltantes` (se omite).
 */
async function ubicarFilas(
  hoja: HojaNombre,
  ids: string[],
  omitirFaltantes = false,
): Promise<Map<string, number>> {
  const idx = indiceFilas.get(hoja)
  const pistas = ids.map((id) => ({ id, fila: idx?.get(id) ?? 0 }))
  if (pistas.length > 0 && pistas.every((p) => p.fila > 1)) {
    try {
      return await asegurarFilas(hoja, pistas)
    } catch (e) {
      if (!(omitirFaltantes && e instanceof ErrorApi && e.codigo === 'conflicto')) throw e
      // Para borrar, un id ausente no es error: se resuelve abajo con la columna A.
    }
  }
  const colA = await leerColumnaA(hoja)
  const mapa = new Map<string, number>()
  for (const id of ids) {
    const fila = filaEnColumna(hoja, colA, id)
    if (fila === null) {
      if (omitirFaltantes) continue
      throw errorConflicto(`"${id}" ya no está en ${hoja}.`)
    }
    mapa.set(id, fila)
  }
  return mapa
}

/**
 * Utilidad: devuelve el número de fila (1-based) cuyo `id` coincide, o `null`.
 * Lee solo la columna A. Lanza 'conflicto' si el id está repetido.
 */
export async function buscarFilaPorId<K extends HojaNombre>(
  hoja: K,
  id: string,
): Promise<number | null> {
  const colA = await leerColumnaA(hoja)
  return filaEnColumna(hoja, colA, id)
}

/**
 * Reemplaza el contenido de una fila.
 * @param fila Número de fila en la hoja (1-based; la fila 1 es el encabezado,
 *   los datos empiezan en la fila 2).
 * @param idEsperado Si se pasa, antes de escribir se comprueba (guardia) que la
 *   fila siga teniendo ese id en la columna A; si se movió, se re-ubica.
 */
export async function updateRow<K extends HojaNombre>(
  hoja: K,
  fila: number,
  datos: RowPorHoja[K],
  idEsperado?: string,
): Promise<void> {
  const id = requerirSpreadsheetId()
  let destino = fila
  if (idEsperado !== undefined) {
    destino = (await asegurarFilas(hoja, [{ id: idEsperado, fila }])).get(idEsperado)!
  }
  const def = HOJAS[hoja]
  const valores = filaDesdeObjeto(
    def,
    datos as unknown as Record<string, unknown>,
  )
  const range = encodeURIComponent(`${hoja}!A${destino}`)
  const url = `${SHEETS_BASE}/${id}/values/${range}?valueInputOption=RAW`
  await apiFetch(url, { method: 'PUT', ...jsonBody({ values: [valores] }) })
}

/** Reemplaza una fila localizándola por su `id` justo antes de escribir. */
export async function updateRowById<K extends HojaNombre>(
  hoja: K,
  id: string,
  datos: RowPorHoja[K],
): Promise<void> {
  const fila = (await ubicarFilas(hoja, [id])).get(id)!
  await updateRow(hoja, fila, datos)
}

/** Letra de columna (A, B, …) para un índice 0-based (las hojas tienen < 26). */
function letraColumna(indice: number): string {
  if (indice < 0 || indice >= 26) throw new Error(`Columna fuera de rango: ${indice}`)
  return String.fromCharCode(65 + indice)
}

/**
 * Actualiza SOLO las celdas indicadas de varias filas, ubicadas por id. Lee la
 * columna A una vez y escribe todo en UN `values:batchUpdate` (atómico: o se
 * escriben todas las celdas o ninguna). Si algún id ya no existe o está
 * repetido, lanza 'conflicto' sin escribir nada.
 */
export async function actualizarCamposPorId<K extends HojaNombre>(
  hoja: K,
  cambios: { id: string; valores: Partial<RowPorHoja[K]> }[],
): Promise<void> {
  if (cambios.length === 0) return
  const sp = requerirSpreadsheetId()
  const def = HOJAS[hoja]
  const filas = await ubicarFilas(hoja, cambios.map((c) => c.id))

  const data: { range: string; values: string[][] }[] = []
  for (const c of cambios) {
    const fila = filas.get(c.id)!
    for (const [clave, valor] of Object.entries(c.valores as Record<string, unknown>)) {
      const indice = def.columnas.findIndex((col) => col.key === clave)
      if (indice < 0) throw new Error(`La hoja ${hoja} no tiene la columna "${clave}".`)
      if (indice === 0) throw new Error('No se puede cambiar el id/clave con actualizarCamposPorId.')
      data.push({
        range: `${hoja}!${letraColumna(indice)}${fila}`,
        values: [[formatCelda(valor, def.columnas[indice].tipo)]],
      })
    }
  }
  if (data.length === 0) return
  await apiFetch(`${SHEETS_BASE}/${sp}/values:batchUpdate`, {
    method: 'POST',
    ...jsonBody({ valueInputOption: 'RAW', data }),
  })
}

/**
 * Crea o actualiza una clave de la hoja Config (clave/valor). Config no tiene
 * columna `id`: la fila se ubica por su clave, justo antes de escribir.
 */
export async function upsertConfig(clave: string, valor: string): Promise<void> {
  const fila = await buscarFilaPorId('Config', clave)
  if (fila !== null) {
    await updateRow('Config', fila, { clave, valor })
  } else {
    await appendRow('Config', { clave, valor })
  }
}

/**
 * Guarda el historial de regímenes de pago: escribe `historial_ciclo` y deja las
 * claves antiguas (`ciclo`, `dia_pago`, `ventana_pago_dias`) como ESPEJO del
 * régimen vigente hoy, para que hojas y código antiguos sigan funcionando. Si
 * cambia la frecuencia respecto al espejo anterior, limpia `dias_ciclo` (una
 * duración manual vieja falsearía el régimen nuevo). Lee Config una sola vez,
 * comprueba las filas con la guardia y escribe todos los cambios en un único
 * `values:batchUpdate` (más un único append para las claves nuevas).
 */
export async function guardarHistorialCiclo(historial: Regimen[]): Promise<void> {
  const json = serializarHistorial(historial)
  const filas = await getRows('Config')
  const previo = (clave: string) => filas.find((f) => f.clave === clave)?.valor?.trim() ?? ''

  const pares: [string, string][] = [['historial_ciclo', historial.length === 0 ? '' : json]]
  if (historial.length > 0) {
    const hoy = regimenEn([{ clave: 'historial_ciclo', valor: json }], hoyLocal())
    const entrada = regimenVigenteEntrada(historial, hoyLocal())
    pares.push(
      ['ciclo', hoy.frecuencia],
      ['dia_pago', hoy.diaPago === null ? '' : String(hoy.diaPago)],
      [
        'ventana_pago_dias',
        entrada?.ventana_pago_dias != null ? String(entrada.ventana_pago_dias) : '',
      ],
    )
    if (previo('ciclo') !== hoy.frecuencia && previo('dias_ciclo') !== '') {
      pares.push(['dias_ciclo', ''])
    }
  }

  const actualizar: { clave: string; valor: string; fila: number }[] = []
  const nuevas: ConfigRow[] = []
  for (const [clave, valor] of pares) {
    const i = filas.findIndex((f) => f.clave === clave)
    if (i >= 0) {
      // Los datos empiezan en la fila 2 de la hoja.
      if (filas[i].valor !== valor) actualizar.push({ clave, valor, fila: i + 2 })
    } else if (valor !== '') {
      nuevas.push({ clave, valor })
    }
  }

  if (actualizar.length > 0) {
    const sp = requerirSpreadsheetId()
    const vigentes = await asegurarFilas(
      'Config',
      actualizar.map((a) => ({ id: a.clave, fila: a.fila })),
    )
    await apiFetch(`${SHEETS_BASE}/${sp}/values:batchUpdate`, {
      method: 'POST',
      ...jsonBody({
        valueInputOption: 'RAW',
        data: actualizar.map((a) => ({
          range: `Config!A${vigentes.get(a.clave)}`,
          values: [[a.clave, a.valor]],
        })),
      }),
    })
  }
  if (nuevas.length > 0) await appendRows('Config', nuevas)
}

/** Entrada del historial vigente en `fecha` (misma regla que `regimenEn`). */
function regimenVigenteEntrada(historial: Regimen[], fecha: string): Regimen | undefined {
  const orden = [...historial].sort((a, b) => (a.desde < b.desde ? -1 : 1))
  let r = orden[0]
  for (const e of orden) if (e.desde <= fecha) r = e
  return r
}

async function obtenerMapaSheetId(): Promise<Record<string, number>> {
  if (mapaSheetId) return mapaSheetId
  const id = requerirSpreadsheetId()
  const data = await apiJson<{
    sheets?: { properties?: { title?: string; sheetId?: number } }[]
  }>(`${SHEETS_BASE}/${id}?fields=${encodeURIComponent('sheets.properties(title,sheetId)')}`)
  const mapa: Record<string, number> = {}
  for (const s of data.sheets ?? []) {
    const title = s.properties?.title
    const sheetId = s.properties?.sheetId
    if (title && typeof sheetId === 'number') mapa[title] = sheetId
  }
  mapaSheetId = mapa
  return mapa
}

async function sheetIdDe(hoja: HojaNombre): Promise<number> {
  const mapa = await obtenerMapaSheetId()
  const sheetId = mapa[hoja]
  if (sheetId === undefined) {
    throw new Error(`No se encontró la hoja "${hoja}".`)
  }
  return sheetId
}

async function borrarFilas(sheetId: number, filas: number[]): Promise<void> {
  const sp = requerirSpreadsheetId()
  const requests = [...filas]
    .sort((a, b) => b - a) // descendente: borrar primero las filas de más abajo
    .map((fila) => ({
      deleteDimension: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: fila - 1, // 0-based inclusivo
          endIndex: fila, // exclusivo
        },
      },
    }))
  await apiFetch(`${SHEETS_BASE}/${sp}:batchUpdate`, {
    method: 'POST',
    ...jsonBody({ requests }),
  })
}

/**
 * Elimina una fila de la hoja.
 * @param fila Número de fila en la hoja (1-based; la 1 es el encabezado).
 * @param idEsperado Si se pasa, se comprueba (guardia) que la fila siga teniendo
 *   ese id antes de borrarla; si se movió, se re-ubica; si ya no está, 'conflicto'.
 */
export async function deleteRow<K extends HojaNombre>(
  hoja: K,
  fila: number,
  idEsperado?: string,
): Promise<void> {
  const sheetId = await sheetIdDe(hoja)
  let destino = fila
  if (idEsperado !== undefined) {
    destino = (await asegurarFilas(hoja, [{ id: idEsperado, fila }])).get(idEsperado)!
  }
  await borrarFilas(sheetId, [destino])
}

/**
 * Elimina una fila localizándola por su `id` justo antes de borrar. Devuelve
 * `true` si existía (si ya no estaba, no borra nada y devuelve `false`).
 */
export async function deleteRowById<K extends HojaNombre>(
  hoja: K,
  id: string,
): Promise<boolean> {
  return (await deleteRowsByIds(hoja, [id])) > 0
}

/**
 * Elimina varias filas por sus `id` en una sola operación (atómica). Ubica las
 * filas justo antes de borrar y borra de mayor a menor índice para que los
 * borrados no desplacen a los siguientes. Los ids que ya no están se ignoran;
 * un id repetido lanza 'conflicto'. Devuelve cuántas filas se eliminaron.
 */
export async function deleteRowsByIds<K extends HojaNombre>(
  hoja: K,
  ids: string[],
): Promise<number> {
  if (ids.length === 0) return 0
  // El gid se obtiene ANTES de ubicar, para que entre ubicar y borrar no haya
  // ninguna otra petición.
  const sheetId = await sheetIdDe(hoja)
  const filas = [...(await ubicarFilas(hoja, [...new Set(ids)], true)).values()]
  if (filas.length === 0) return 0
  await borrarFilas(sheetId, filas)
  return filas.length
}

// ---------------------------------------------------------------------------
// Diagnóstico
// ---------------------------------------------------------------------------

/** URL para abrir el spreadsheet en el navegador. */
export function getSpreadsheetUrl(): string | null {
  return spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
    : null
}

export interface ResumenHoja {
  nombre: string
  /** Número de columnas (según la fila de encabezados). */
  columnas: number
  /** Número de filas de datos (excluye la fila de encabezados). */
  filas: number
}

export interface ResumenSpreadsheet {
  titulo: string
  spreadsheetId: string
  url: string
  hojas: ResumenHoja[]
}

/**
 * Devuelve el título del spreadsheet y, por cada hoja encontrada, su nombre y
 * cuántas filas de datos tiene. Usa una llamada de metadatos y un `batchGet`.
 */
export async function obtenerResumenHojas(): Promise<ResumenSpreadsheet> {
  const id = requerirSpreadsheetId()

  const meta = await apiJson<{
    properties?: { title?: string }
    sheets?: { properties?: { title?: string } }[]
  }>(
    `${SHEETS_BASE}/${id}?fields=${encodeURIComponent(
      'properties.title,sheets.properties(title)',
    )}`,
  )

  const titulos = (meta.sheets ?? [])
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t))

  let valueRanges: { values?: string[][] }[] = []
  if (titulos.length > 0) {
    const rangesQuery = titulos
      .map((t) => `ranges=${encodeURIComponent(t)}`)
      .join('&')
    const vg = await apiJson<{ valueRanges?: { values?: string[][] }[] }>(
      `${SHEETS_BASE}/${id}/values:batchGet?${rangesQuery}`,
    )
    valueRanges = vg.valueRanges ?? []
  }

  const hojas: ResumenHoja[] = titulos.map((nombre, i) => {
    const values = valueRanges[i]?.values ?? []
    const columnas = values[0]?.length ?? 0
    return { nombre, columnas, filas: Math.max(0, values.length - 1) }
  })

  return {
    titulo: meta.properties?.title ?? '(sin título)',
    spreadsheetId: id,
    url: `https://docs.google.com/spreadsheets/d/${id}/edit`,
    hojas,
  }
}

// ---------------------------------------------------------------------------
// Solo para pruebas unitarias
// ---------------------------------------------------------------------------

/**
 * Ganchos para las pruebas (vitest con `fetch` simulado). Inertes en producción:
 * ningún código de la app los llama.
 */
export const __pruebas = {
  /** Serialización de filas, expuesta solo para pruebas (sin efectos). */
  objetoDesdeFila: (hoja: HojaNombre, fila: unknown[], ilegible?: (columna: string, valor: string) => void) =>
    objetoDesdeFila(HOJAS[hoja], fila, ilegible),
  filaDesdeObjeto: (hoja: HojaNombre, obj: Record<string, unknown>) => filaDesdeObjeto(HOJAS[hoja], obj),
  columnas: (hoja: HojaNombre) => HOJAS[hoja].columnas.map((c) => ({ ...c })),
  fijarSpreadsheet(id: string | null, userId: string | null = null): void {
    spreadsheetId = id
    usuarioActualId = userId
    mapaSheetId = null
  },
  /** Sustituye la espera del backoff (p. ej. por una que no espera). */
  fijarEspera(fn: (ms: number) => Promise<void>): void {
    esperar = fn
  },
  fijarTimeout(ms: number): void {
    timeoutMs = ms
  },
  reiniciar(): void {
    esperar = esperaReal
    timeoutMs = TIMEOUT_MS
    accessToken = null
    refrescarToken = null
    refrescoEnVuelo = null
    sesionVencida = false
    alVencerSesion = null
    resetDatos()
  },
}
