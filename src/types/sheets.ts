/**
 * Tipos del modelo de datos tal como se almacenan en Google Sheets.
 * Cada interfaz corresponde a una hoja (pestaña); las claves coinciden con los
 * encabezados de columna. Los valores ya vienen convertidos a su tipo primitivo
 * (number/boolean/string) por la capa de acceso a datos (`src/lib/sheets.ts`).
 */

/**
 * Tipo de bolsillo:
 * - `acumula`: ahorra según su porcentaje del ingreso.
 * - `gasto`: se consume (gastos del día a día).
 * - `meta`: bolsa de una meta de ahorro; NO participa en el reparto por %.
 */
export type TipoBolsillo = 'acumula' | 'gasto' | 'meta'

/** Tipo de movimiento financiero. */
export type TipoMovimiento =
  | 'ingreso'
  | 'egreso'
  | 'transferencia_cuenta'
  | 'transferencia_bolsillo'
  | 'ajuste'
  | 'prestamo_otorgado'
  | 'prestamo_devuelto'
  | 'inversion_realizada'
  | 'inversion_retorno'
  /** Recibí dinero prestado (deuda): suma a bolsillo y cuenta. */
  | 'deuda_recibida'
  /** Pagué (capital de) una deuda: resta de bolsillo y cuenta. */
  | 'deuda_pagada'

/** Tipo de categoría. */
export type TipoCategoria = 'ingreso' | 'egreso'

/** Hoja "Bolsillos". */
export interface BolsilloRow {
  id: string
  nombre: string
  /** Porcentaje del ingreso destinado a este bolsillo (0–100). */
  porcentaje: number
  tipo: TipoBolsillo
  /** Color en formato hex, p. ej. "#6366f1". */
  color: string
  saldo_inicial: number
  activo: boolean
}

/** Hoja "Cuentas". */
export interface CuentaRow {
  id: string
  nombre: string
  /** Tipo de cuenta, p. ej. "banco", "efectivo". */
  tipo: string
  saldo_inicial: number
  activo: boolean
  /**
   * Regla de ruteo: los ingresos a esta cuenta entran COMPLETOS a este bolsillo.
   * Vacío = se reparten por porcentajes. Columna al final de la hoja; las hojas
   * antiguas sin esa celda se leen como ''.
   */
  bolsillo_fijo_id: string
}

/** Hoja "Movimientos". */
export interface MovimientoRow {
  id: string
  /** Fecha en formato ISO 8601. */
  fecha: string
  tipo: TipoMovimiento
  monto: number
  bolsillo_id: string
  bolsillo_destino_id: string
  cuenta_id: string
  cuenta_destino_id: string
  categoria_id: string
  descripcion: string
  gasto_fijo_id: string
  /** Origen del registro, p. ej. "manual", "gasto_fijo". */
  origen: string
  conciliado: boolean
  /** Agrupa los movimientos que nacen de un mismo ingreso repartido. */
  grupo_id: string
  /**
   * Marca el ingreso de pago principal que inicia un ciclo, sea cual sea la
   * frecuencia de pago (quincenal, mensual, semanal). El nombre de la columna se
   * conserva por compatibilidad con hojas existentes. El ciclo se ancla a estas
   * fechas en vez de al calendario (ver `cicloActual` en ciclo.ts).
   */
  es_quincena: boolean
}

/** Hoja "Categorias". */
export interface CategoriaRow {
  id: string
  nombre: string
  tipo: TipoCategoria
  /** Bolsillo sugerido por defecto para esta categoría (puede ir vacío). */
  bolsillo_default_id: string
}

/** Hoja "GastosFijos". */
export interface GastoFijoRow {
  id: string
  nombre: string
  monto: number
  /** Frecuencia, p. ej. "mensual", "quincenal". */
  frecuencia: string
  /** Día del mes/ciclo en que se paga. */
  dia: number
  bolsillo_id: string
  categoria_id: string
  activo: boolean
  /** Próximo pago (ISO 8601). */
  proximo_pago: string
  /** Último pago (ISO 8601). */
  ultimo_pago: string
}

/** Estado de una meta de ahorro. */
export type EstadoMeta = 'activa' | 'cumplida' | 'pausada'

/** Hoja "Metas". */
export interface MetaRow {
  id: string
  nombre: string
  monto_objetivo: number
  /** Fecha objetivo (ISO 8601 yyyy-mm-dd), opcional. */
  fecha_objetivo: string
  /** Bolsillo (tipo "meta") que representa la bolsa de esta meta. */
  bolsillo_id: string
  /** Bolsillo sugerido por defecto para aportar (opcional, p. ej. Ahorro). */
  bolsillo_origen_default_id: string
  estado: EstadoMeta
  notas: string
}

/** Estado de un préstamo (dinero que me deben). */
export type EstadoPrestamo = 'pendiente' | 'parcial' | 'pagado'

/**
 * Tipo de registro de un préstamo:
 * - `en_app`: creado con la app; descontó saldo (hay un movimiento asociado).
 * - `inicial`: ya me debían antes de usar la app; NO descontó saldo.
 */
export type TipoRegistroPrestamo = 'en_app' | 'inicial'

/** Hoja "Prestamos" (dinero que me deben). */
export interface PrestamoRow {
  id: string
  persona: string
  monto: number
  /** Fecha en que se prestó (ISO 8601 yyyy-mm-dd). */
  fecha_prestamo: string
  /** Fecha esperada de pago (ISO 8601 yyyy-mm-dd), opcional. */
  fecha_esperada: string
  monto_pagado: number
  estado: EstadoPrestamo
  tipo_registro: TipoRegistroPrestamo
  /** Id del movimiento de otorgamiento (solo si tipo_registro = en_app). */
  movimiento_id: string
  notas: string
}

/** Estado guardado de una deuda (dinero que yo debo). */
export type EstadoDeuda = 'pendiente' | 'parcial' | 'pagada'

/**
 * Origen de la deuda:
 * - 'en_app': recibí el dinero ahora; hay un movimiento 'deuda_recibida' enlazado
 *   por `movimiento_id`.
 * - 'inicial': ya la debía antes de usar la app (o no entró efectivo): NO hay
 *   movimiento.
 */
export type TipoRegistroDeuda = 'en_app' | 'inicial'

/** Hoja "Deudas" (dinero que yo debo). */
export interface DeudaRow {
  id: string
  /** A quién le debo. */
  acreedor: string
  monto: number
  /** Fecha en que se contrajo (ISO yyyy-mm-dd). */
  fecha_deuda: string
  /** Fecha de vencimiento (ISO yyyy-mm-dd), opcional. */
  fecha_vencimiento: string
  /** Capital ya pagado. */
  monto_pagado: number
  estado: EstadoDeuda
  tipo_registro: TipoRegistroDeuda
  /** Id del movimiento 'deuda_recibida' (solo si tipo_registro = en_app). */
  movimiento_id: string
  notas: string
}

/** Tipo de inversión. */
export type TipoInversion =
  | 'accion'
  | 'trading'
  | 'cripto'
  | 'fondo'
  | 'abono_capital'
  | 'publicidad'
  | 'negocio'
  | 'otro'

/** Estado de una inversión. */
export type EstadoInversion = 'activa' | 'cerrada'

/**
 * Tipo de registro de una inversión:
 * - `en_app`: creada con la app; descontó saldo (hay un movimiento asociado).
 * - `inicial`: existía antes de usar la app; NO descontó saldo.
 */
export type TipoRegistroInversion = 'en_app' | 'inicial'

/** Hoja "Inversiones". */
export interface InversionRow {
  id: string
  nombre: string
  tipo: TipoInversion
  monto_invertido: number
  monto_retornado: number
  /** Fecha de la inversión (ISO 8601 yyyy-mm-dd). */
  fecha: string
  estado: EstadoInversion
  tipo_registro: TipoRegistroInversion
  bolsillo_id: string
  cuenta_id: string
  /** Id del movimiento de la inversión inicial (solo si tipo_registro = en_app). */
  movimiento_id: string
  notas: string
}

/** Hoja "Config" (pares clave/valor). */
export interface ConfigRow {
  clave: string
  valor: string
}

/**
 * Mapa de nombre de hoja → tipo de fila. Es la fuente de verdad para tipar las
 * funciones genéricas de acceso a datos.
 */
export interface RowPorHoja {
  Bolsillos: BolsilloRow
  Cuentas: CuentaRow
  Movimientos: MovimientoRow
  Categorias: CategoriaRow
  GastosFijos: GastoFijoRow
  Metas: MetaRow
  Prestamos: PrestamoRow
  Deudas: DeudaRow
  Inversiones: InversionRow
  Config: ConfigRow
}

/** Nombres válidos de hoja. */
export type HojaNombre = keyof RowPorHoja
