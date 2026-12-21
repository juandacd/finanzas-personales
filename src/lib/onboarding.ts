/**
 * Lógica PURA del asistente de primer uso y de la lista "Primeros pasos"
 * (sin React ni Google): cuándo mostrarlos, plantillas de bolsillos, reparto
 * exacto de saldos y derivación de la lista de pendientes. Las escrituras viven
 * en onboardingEscritura.ts.
 */
import type {
  BolsilloRow,
  CategoriaRow,
  ConfigRow,
  CuentaRow,
  GastoFijoRow,
  MovimientoRow,
  TipoBolsillo,
} from '@/types/sheets'
import { PALETA } from './paleta'

// ---------------------------------------------------------------------------
// Claves de Config del asistente (claves nuevas; sin cambio de esquema)
// ---------------------------------------------------------------------------

export const CLAVES_ONBOARDING = {
  completo: 'onboarding_completo',
  paso: 'onboarding_paso',
  pospuesto: 'onboarding_pospuesto',
  checklistOculta: 'onboarding_checklist_oculta',
  cuentasOk: 'onboarding_cuentas_ok',
  bolsillosOk: 'onboarding_bolsillos_ok',
  destino: 'onboarding_destino',
  cicloConfirmado: 'ciclo_confirmado',
} as const

export const NOMBRE_BOLSILLO_SEMILLA = 'Gastos del día a día'

function valor(config: ConfigRow[], clave: string): string {
  return config.find((c) => c.clave === clave)?.valor?.trim() ?? ''
}
function activa(config: ConfigRow[], clave: string): boolean {
  return valor(config, clave).toLowerCase() === 'true'
}
function existe(config: ConfigRow[], clave: string): boolean {
  return config.some((c) => c.clave === clave)
}

// ---------------------------------------------------------------------------
// ¿Se muestra el asistente?
// ---------------------------------------------------------------------------

/**
 * - 'mostrar': hoja nueva (sin `onboarding_completo`, sin movimientos y sin
 *   `ciclo_confirmado`), o un asistente ya empezado (`onboarding_paso`) que el
 *   usuario cerró a medias y no pospuso.
 * - 'pospuesto': el usuario tocó "Hacer esto después"; no se vuelve a mostrar
 *   solo (la lista "Primeros pasos" permite retomarlo).
 * - 'completo': ya terminó (o se silenció antes).
 * - 'silenciar': hoja de alguien que ya usa la app (tiene movimientos o
 *   `ciclo_confirmado` sin haber pasado por el asistente): hay que escribir
 *   `onboarding_completo = 'true'` sin mostrar nada.
 */
export type EstadoOnboarding = 'mostrar' | 'pospuesto' | 'completo' | 'silenciar'

export function estadoOnboarding(entrada: {
  config: ConfigRow[]
  movimientos: MovimientoRow[]
}): EstadoOnboarding {
  const { config, movimientos } = entrada
  if (activa(config, CLAVES_ONBOARDING.completo)) return 'completo'
  const empezado = existe(config, CLAVES_ONBOARDING.paso)
  // Un asistente ya empezado sigue vigente aunque haya escrito `ciclo_confirmado`
  // (paso 1); lo único que lo anula son los movimientos reales.
  const confirmado = existe(config, CLAVES_ONBOARDING.cicloConfirmado) && !empezado
  if (movimientos.length > 0 || confirmado) return 'silenciar'
  if (activa(config, CLAVES_ONBOARDING.pospuesto)) return 'pospuesto'
  return 'mostrar'
}

/** Paso (1–4) en que quedó el asistente; 1 si nunca empezó. */
export function pasoGuardado(config: ConfigRow[]): number {
  const n = Number(valor(config, CLAVES_ONBOARDING.paso))
  return Number.isInteger(n) && n >= 1 && n <= 4 ? n : 1
}

// ---------------------------------------------------------------------------
// ¿Se puede modificar lo sembrado? (solo si sigue pareciendo la semilla)
// ---------------------------------------------------------------------------

export interface DatosHoja {
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  categorias: CategoriaRow[]
  movimientos: MovimientoRow[]
  gastosFijos: GastoFijoRow[]
  config: ConfigRow[]
}

/**
 * ¿Las cuentas siguen siendo las de la semilla ("Cuenta principal" banco y
 * "Efectivo"), sin saldo ni reglas? Si no, alguien las personalizó fuera del
 * asistente.
 */
export function cuentasSonSemilla(cuentas: CuentaRow[]): boolean {
  const activas = cuentas.filter((c) => c.activo)
  if (activas.length !== cuentas.length || cuentas.length !== 2) return false
  const porNombre = new Map(cuentas.map((c) => [c.nombre, c]))
  const principal = porNombre.get('Cuenta principal')
  const efectivo = porNombre.get('Efectivo')
  return (
    !!principal &&
    !!efectivo &&
    principal.tipo === 'banco' &&
    efectivo.tipo === 'efectivo' &&
    cuentas.every((c) => (Number(c.saldo_inicial) || 0) === 0 && !c.bolsillo_fijo_id)
  )
}

/** ¿El único bolsillo es el sembrado (100 %, de gasto, saldo 0) y nadie lo usa? */
export function bolsillosSonSemilla(d: DatosHoja): boolean {
  const { bolsillos } = d
  if (bolsillos.length !== 1) return false
  const [b] = bolsillos
  const sinReferencias =
    d.cuentas.every((c) => c.bolsillo_fijo_id !== b.id) &&
    d.categorias.every((c) => c.bolsillo_default_id !== b.id) &&
    d.gastosFijos.every((g) => g.bolsillo_id !== b.id)
  return (
    b.activo &&
    b.nombre === NOMBRE_BOLSILLO_SEMILLA &&
    b.tipo === 'gasto' &&
    Number(b.porcentaje) === 100 &&
    (Number(b.saldo_inicial) || 0) === 0 &&
    sinReferencias
  )
}

export type PermisoPaso = 'permitido' | 'personalizado'

/**
 * Los pasos 2 y 3 solo pueden tocar datos que sigan siendo los de la semilla,
 * o que el propio asistente ya hubiera dejado (marcas `onboarding_cuentas_ok` /
 * `onboarding_bolsillos_ok`). Con movimientos, nunca. Si la hoja ya fue
 * personalizada, se dice "Ya configuraste esto" y no se cambia nada.
 */
export function permisoCuentas(d: DatosHoja): PermisoPaso {
  if (d.movimientos.length > 0) return 'personalizado'
  if (activa(d.config, CLAVES_ONBOARDING.cuentasOk)) return 'permitido'
  return cuentasSonSemilla(d.cuentas) ? 'permitido' : 'personalizado'
}

export function permisoBolsillos(d: DatosHoja): PermisoPaso {
  if (d.movimientos.length > 0) return 'personalizado'
  if (activa(d.config, CLAVES_ONBOARDING.bolsillosOk)) {
    // Lo dejó el asistente: solo se puede rehacer si nadie lo usa todavía
    // (sin metas y sin cuentas, categorías o pagos fijos que apunten a un bolsillo).
    const ids = new Set(d.bolsillos.map((b) => b.id))
    const usado =
      d.cuentas.some((c) => ids.has(c.bolsillo_fijo_id)) ||
      d.categorias.some((c) => ids.has(c.bolsillo_default_id)) ||
      d.gastosFijos.some((g) => ids.has(g.bolsillo_id))
    return d.bolsillos.every((b) => b.tipo !== 'meta') && !usado ? 'permitido' : 'personalizado'
  }
  return bolsillosSonSemilla(d) ? 'permitido' : 'personalizado'
}

// ---------------------------------------------------------------------------
// Plantillas de bolsillos
// ---------------------------------------------------------------------------

export type IdPlantilla = 'simple' | 'cincuenta' | 'ahorro' | 'personalizada'

export interface BolsilloPlantilla {
  nombre: string
  porcentaje: number
  tipo: Exclude<TipoBolsillo, 'meta'>
}

export interface Plantilla {
  id: IdPlantilla
  titulo: string
  explicacion: string
  bolsillos: BolsilloPlantilla[]
}

const SIMPLE: BolsilloPlantilla[] = [
  { nombre: NOMBRE_BOLSILLO_SEMILLA, porcentaje: 100, tipo: 'gasto' },
]

export const PLANTILLAS: Plantilla[] = [
  {
    id: 'simple',
    titulo: 'Simple',
    explicacion: 'Un solo bolsillo para todo. Ideal para empezar sin complicarte.',
    bolsillos: SIMPLE,
  },
  {
    id: 'cincuenta',
    titulo: '50 / 30 / 20',
    explicacion: 'La mitad para necesidades, 30 % para gustos y 20 % para ahorrar.',
    bolsillos: [
      { nombre: 'Necesidades', porcentaje: 50, tipo: 'gasto' },
      { nombre: 'Gustos', porcentaje: 30, tipo: 'gasto' },
      { nombre: 'Ahorro', porcentaje: 20, tipo: 'acumula' },
    ],
  },
  {
    id: 'ahorro',
    titulo: 'Con ahorro e inversión',
    explicacion: 'Gastas el 70 %, y apartas ahorro, inversión y un colchón para imprevistos.',
    bolsillos: [
      { nombre: NOMBRE_BOLSILLO_SEMILLA, porcentaje: 70, tipo: 'gasto' },
      { nombre: 'Ahorro', porcentaje: 15, tipo: 'acumula' },
      { nombre: 'Inversión', porcentaje: 10, tipo: 'acumula' },
      { nombre: 'Imprevistos', porcentaje: 5, tipo: 'acumula' },
    ],
  },
  {
    id: 'personalizada',
    titulo: 'Personalizada',
    explicacion:
      'Empiezas con el bolsillo simple y lo armas a tu gusto después (por ejemplo, para agregar Diezmo ' +
      'o cualquier otro bolsillo) en Configuración → Bolsillos.',
    bolsillos: SIMPLE,
  },
]

export function plantillaPorId(id: IdPlantilla): Plantilla {
  return PLANTILLAS.find((p) => p.id === id) ?? PLANTILLAS[0]
}

/** Bolsillos listos para escribir: ids nuevos y colores de la paleta de la app. */
export function bolsillosDePlantilla(
  plantilla: Plantilla,
  nuevoId: () => string,
): Omit<BolsilloRow, 'saldo_inicial'>[] {
  return plantilla.bolsillos.map((b, i) => ({
    id: nuevoId(),
    nombre: b.nombre,
    porcentaje: b.porcentaje,
    tipo: b.tipo,
    color: colorDe(plantilla.bolsillos[i], i),
    activo: true,
  }))
}

/** Color estable por posición; el bolsillo de gasto conserva el rojo de la semilla. */
function colorDe(b: BolsilloPlantilla, i: number): string {
  if (i === 0 && b.tipo === 'gasto') return '#ef4444'
  const sinRojo = PALETA.filter((c) => c !== '#ef4444')
  return sinRojo[(i - 1 + sinRojo.length) % sinRojo.length]
}

/** ¿Los bolsillos actuales ya son exactamente los de la plantilla? (no rehacer) */
export function mismaEstructura(actuales: BolsilloRow[], plantilla: Plantilla): boolean {
  if (actuales.length !== plantilla.bolsillos.length) return false
  return plantilla.bolsillos.every((p, i) => {
    const a = actuales[i]
    return a.nombre === p.nombre && Number(a.porcentaje) === p.porcentaje && a.tipo === p.tipo
  })
}

// ---------------------------------------------------------------------------
// Reparto exacto de saldos entre bolsillos
// ---------------------------------------------------------------------------

export type DestinoSaldo = { tipo: 'porcentaje' } | { tipo: 'bolsillo'; id: string }

/**
 * Reparte `total` (COP, entero) entre los bolsillos para que sumen EXACTAMENTE
 * el total (cuentas y bolsillos cuadran). Con `porcentaje`, cada bolsillo recibe
 * su parte redondeada hacia abajo y el sobrante va al primer bolsillo de gasto
 * (o al primero, si no hay). Con `bolsillo`, todo va a ese bolsillo. Totales
 * negativos se reparten con la misma regla sobre el valor absoluto.
 */
export function repartirSaldo(
  total: number,
  bolsillos: Pick<BolsilloRow, 'id' | 'porcentaje' | 'tipo'>[],
  destino: DestinoSaldo,
): Record<string, number> {
  const salida: Record<string, number> = {}
  for (const b of bolsillos) salida[b.id] = 0
  if (bolsillos.length === 0) return salida
  const entero = Math.round(Number.isFinite(total) ? total : 0)
  const primeroGasto = bolsillos.find((b) => b.tipo === 'gasto') ?? bolsillos[0]

  if (destino.tipo === 'bolsillo') {
    const elegido = bolsillos.find((b) => b.id === destino.id) ?? primeroGasto
    salida[elegido.id] = entero
    return salida
  }

  const signo = entero < 0 ? -1 : 1
  const abs = Math.abs(entero)
  const sumaPct = bolsillos.reduce((a, b) => a + Math.max(0, Number(b.porcentaje) || 0), 0)
  let asignado = 0
  if (sumaPct > 0) {
    for (const b of bolsillos) {
      const parte = Math.floor((abs * Math.max(0, Number(b.porcentaje) || 0)) / sumaPct)
      salida[b.id] = parte
      asignado += parte
    }
  }
  salida[primeroGasto.id] += abs - asignado
  for (const id of Object.keys(salida)) salida[id] = salida[id] * signo || 0
  return salida
}

// ---------------------------------------------------------------------------
// Lista "Primeros pasos"
// ---------------------------------------------------------------------------

export interface ItemPrimerosPasos {
  id: 'ciclo' | 'cuentas' | 'gasto' | 'ingreso' | 'fijo' | 'iniciales'
  titulo: string
  hecho: boolean
  requerido: boolean
  /** Ruta a la que lleva el ítem. */
  to: string
}

export interface PrimerosPasos {
  items: ItemPrimerosPasos[]
  /** Requeridos completados / requeridos totales. */
  hechos: number
  total: number
  /** Todos los requeridos hechos. */
  completa: boolean
}

/** Deriva la lista a partir de los datos (nada se guarda salvo `ciclo`/`cuentas`). */
export function derivarPrimerosPasos(d: {
  config: ConfigRow[]
  cuentas: CuentaRow[]
  movimientos: MovimientoRow[]
  gastosFijos: GastoFijoRow[]
  /** Solo importa cuántos hay. */
  prestamos: readonly unknown[]
  deudas: readonly unknown[]
  inversiones: readonly unknown[]
}): PrimerosPasos {
  const tieneSaldo = d.cuentas.some((c) => c.activo && (Number(c.saldo_inicial) || 0) !== 0)
  const items: ItemPrimerosPasos[] = [
    {
      id: 'ciclo',
      titulo: 'Confirma cómo recibes tu dinero',
      hecho: activa(d.config, CLAVES_ONBOARDING.cicloConfirmado),
      requerido: true,
      to: '/configuracion#frecuencia',
    },
    {
      id: 'cuentas',
      titulo: 'Pon el saldo de tus cuentas',
      hecho: tieneSaldo || activa(d.config, CLAVES_ONBOARDING.cuentasOk),
      requerido: true,
      to: '/configuracion#cuentas',
    },
    {
      id: 'gasto',
      titulo: 'Registra tu primer gasto',
      hecho: d.movimientos.some((m) => m.tipo === 'egreso'),
      requerido: true,
      to: '/gasto',
    },
    {
      id: 'ingreso',
      titulo: 'Registra tu primer ingreso',
      hecho: d.movimientos.some((m) => m.tipo === 'ingreso'),
      requerido: true,
      to: '/ingreso',
    },
    {
      id: 'fijo',
      titulo: 'Agrega un pago fijo (opcional)',
      hecho: d.gastosFijos.length > 0,
      requerido: false,
      to: '/fijos',
    },
    {
      id: 'iniciales',
      titulo: 'Préstamos, deudas o inversiones que ya tenías (opcional)',
      hecho: d.prestamos.length + d.deudas.length + d.inversiones.length > 0,
      requerido: false,
      to: '/configuracion#prestamos',
    },
  ]
  const requeridos = items.filter((i) => i.requerido)
  const hechos = requeridos.filter((i) => i.hecho).length
  return { items, hechos, total: requeridos.length, completa: hechos === requeridos.length }
}

/**
 * ¿Se muestra la tarjeta en Inicio? Solo a quien pasó por el asistente (o lo
 * pospuso): quien ya usaba la app (estado 'silenciar') o su hoja ya tiene la
 * marca de silencio no la ve nunca. Se oculta con "Ocultar" o al completarla.
 */
export function mostrarPrimerosPasos(
  estado: EstadoOnboarding,
  config: ConfigRow[],
  pasos: PrimerosPasos,
): boolean {
  if (estado === 'silenciar' || estado === 'mostrar') return false
  if (activa(config, CLAVES_ONBOARDING.checklistOculta)) return false
  return !pasos.completa
}

/** Saludo de Inicio (A-08): bienvenida si es una hoja nueva, si no, "Hola, <nombre>". */
export function saludoInicio(nombreCompleto: string | undefined, hayMovimientos: boolean): string {
  if (!hayMovimientos) return 'Te damos la bienvenida'
  const primero = (nombreCompleto ?? '').trim().split(/\s+/)[0]
  return primero ? `Hola, ${primero}` : 'Hola'
}

// ---------------------------------------------------------------------------
// Destino de lo que tienes hoy (guardado en Config `onboarding_destino`)
// ---------------------------------------------------------------------------

/**
 * Adónde va el saldo de hoy: 'gasto' (primer bolsillo de gasto, por defecto),
 * 'porcentaje' (repartir según mis %) o un número = posición del bolsillo en la
 * lista (los ids de una plantilla se generan al aplicarla, por eso se guarda la
 * posición y no el id).
 */
export type DestinoConfig = 'gasto' | 'porcentaje' | number

export function destinoDesdeConfig(config: ConfigRow[]): DestinoConfig {
  const v = valor(config, CLAVES_ONBOARDING.destino)
  if (v === 'porcentaje') return 'porcentaje'
  const m = /^i:(\d+)$/.exec(v)
  return m ? Number(m[1]) : 'gasto'
}

export function destinoAConfig(d: DestinoConfig): string {
  return typeof d === 'number' ? `i:${d}` : d
}

/** Traduce el destino a ids concretos de bolsillos (en el orden dado). */
export function aDestinoSaldo(
  d: DestinoConfig,
  bolsillos: Pick<BolsilloRow, 'id' | 'tipo'>[],
): DestinoSaldo {
  if (d === 'porcentaje') return { tipo: 'porcentaje' }
  const primeroGasto = bolsillos.find((b) => b.tipo === 'gasto') ?? bolsillos[0]
  const elegido = typeof d === 'number' ? (bolsillos[d] ?? primeroGasto) : primeroGasto
  return { tipo: 'bolsillo', id: elegido?.id ?? '' }
}
