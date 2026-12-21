/**
 * Borrados seguros (Fase 5b):
 * - E-04: una cuenta o un bolsillo solo se cierra con saldo 0. Si el saldo es
 *   positivo se traslada al destino; si es NEGATIVO, el destino lo cubre (el
 *   traslado va del destino HACIA el que se cierra, por |saldo|).
 * - E-05: al quitar un bolsillo con porcentaje, ese porcentaje se reparte
 *   (proporcional o a un bolsillo) y la suma de los activos debe quedar en 100.
 * - E-06: al borrar una categoría en uso, sus movimientos y gastos fijos pasan
 *   a otra categoría del mismo tipo o quedan sin categoría.
 *
 * Funciones puras arriba; escrituras (con compensación y escritores por id)
 * abajo. Sin cambios de esquema.
 */
import type {
  BolsilloRow,
  CategoriaRow,
  CuentaRow,
  GastoFijoRow,
  MovimientoRow,
} from '@/types/sheets'
import {
  actualizarCamposPorId,
  appendRow,
  deleteRowsByIds,
  generarId,
  reinsertarSiFaltan,
} from './sheets'
import { ejecutarConCompensacion, type Paso } from './transacciones'
import { formatCOP, hoyLocal } from './format'

// ===========================================================================
// E-04 — traslado para cerrar con saldo 0
// ===========================================================================

export interface TrasladoCierre {
  /** Monto del movimiento (siempre positivo). */
  monto: number
  /**
   * 'salida': del que se cierra al destino (saldo positivo).
   * 'entrada': del destino al que se cierra (saldo negativo: el destino lo cubre).
   */
  sentido: 'salida' | 'entrada'
  /** Saldo del que se cierra después del traslado (siempre 0). */
  saldoCerrada: 0
  /** Saldo del destino después del traslado. */
  saldoDestino: number
}

/**
 * Qué traslado hace falta para dejar en 0 una cuenta o bolsillo. `null` si el
 * saldo ya es 0 (no hace falta destino).
 */
export function trasladoParaCerrar(saldo: number, saldoDestino = 0): TrasladoCierre | null {
  const s = Number(saldo) || 0
  if (s === 0) return null
  return {
    monto: Math.abs(s),
    sentido: s > 0 ? 'salida' : 'entrada',
    saldoCerrada: 0,
    saldoDestino: (Number(saldoDestino) || 0) + s,
  }
}

/** Movimiento que deja en 0 la cuenta/bolsillo `cerradaId` usando `destinoId`. */
export function movimientoDeCierre(d: {
  clase: 'cuenta' | 'bolsillo'
  cerradaId: string
  destinoId: string
  nombre: string
  saldo: number
  id?: string
  fecha?: string
}): MovimientoRow | null {
  const t = trasladoParaCerrar(d.saldo)
  if (!t) return null
  const [desde, hacia] = t.sentido === 'salida' ? [d.cerradaId, d.destinoId] : [d.destinoId, d.cerradaId]
  const esCuenta = d.clase === 'cuenta'
  return {
    id: d.id ?? generarId(),
    fecha: d.fecha ?? hoyLocal(),
    tipo: esCuenta ? 'transferencia_cuenta' : 'transferencia_bolsillo',
    monto: t.monto,
    bolsillo_id: esCuenta ? '' : desde,
    bolsillo_destino_id: esCuenta ? '' : hacia,
    cuenta_id: esCuenta ? desde : '',
    cuenta_destino_id: esCuenta ? hacia : '',
    categoria_id: '',
    descripcion:
      `Cierre de ${esCuenta ? 'cuenta' : 'bolsillo'} ${d.nombre}` +
      (t.sentido === 'entrada' ? ' (cubre saldo negativo)' : ''),
    gasto_fijo_id: '',
    origen: 'manual',
    conciliado: false,
    grupo_id: '',
    es_quincena: false,
  }
}

export interface ArchivadoConSaldo {
  id: string
  nombre: string
  saldo: number
  esMeta: boolean
}

export interface ResumenArchivados {
  cuentas: ArchivadoConSaldo[]
  bolsillos: ArchivadoConSaldo[]
  totalCuentas: number
  totalBolsillos: number
  hay: boolean
}

/** Cuentas y bolsillos inactivos que aún tienen saldo distinto de 0. */
export function archivadosConSaldo(
  cuentas: CuentaRow[],
  bolsillos: BolsilloRow[],
  saldos: { cuentas: Record<string, number>; bolsillos: Record<string, number> },
): ResumenArchivados {
  const c = cuentas
    .filter((x) => !x.activo && (saldos.cuentas[x.id] ?? 0) !== 0)
    .map((x) => ({ id: x.id, nombre: x.nombre, saldo: saldos.cuentas[x.id], esMeta: false }))
  const b = bolsillos
    .filter((x) => !x.activo && (saldos.bolsillos[x.id] ?? 0) !== 0)
    .map((x) => ({ id: x.id, nombre: x.nombre, saldo: saldos.bolsillos[x.id], esMeta: x.tipo === 'meta' }))
  const totalCuentas = c.reduce((a, x) => a + x.saldo, 0)
  const totalBolsillos = b.reduce((a, x) => a + x.saldo, 0)
  return { cuentas: c, bolsillos: b, totalCuentas, totalBolsillos, hay: c.length + b.length > 0 }
}

/** Texto del aviso único: "Tienes $X en cuentas archivadas y $Y en bolsillos archivados". */
export function textoArchivados(r: ResumenArchivados): string {
  const partes: string[] = []
  if (r.cuentas.length > 0) {
    partes.push(`${formatCOP(r.totalCuentas)} en ${r.cuentas.length === 1 ? 'una cuenta archivada' : 'cuentas archivadas'}`)
  }
  if (r.bolsillos.length > 0) {
    partes.push(`${formatCOP(r.totalBolsillos)} en ${r.bolsillos.length === 1 ? 'un bolsillo archivado' : 'bolsillos archivados'}`)
  }
  return partes.length ? `Tienes ${partes.join(' y ')}` : ''
}

// ===========================================================================
// E-05 — a dónde va el porcentaje de un bolsillo que se quita
// ===========================================================================

export type DestinoPorcentaje = { tipo: 'proporcional' } | { tipo: 'uno'; id: string }

export interface ReasignacionPorcentaje {
  /** Porcentaje nuevo de cada bolsillo que queda (activos no meta). */
  porcentajes: Record<string, number>
  /** Suma resultante. */
  suma: number
  /** true si se puede quitar: queda al menos uno, sigue habiendo 'gasto' y suma 100. */
  ok: boolean
  /** Motivo si no se puede. */
  motivo?: string
}

/** Participantes del reparto: activos y no meta (como `calcularReparto`). */
export function participantesReparto(bolsillos: BolsilloRow[]): BolsilloRow[] {
  return bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
}

/** ¿Es el último bolsillo de tipo 'gasto' activo? (no se puede quitar, como hoy). */
export function esUltimoGasto(bolsillos: BolsilloRow[], id: string): boolean {
  const p = participantesReparto(bolsillos)
  const b = p.find((x) => x.id === id)
  return !!b && b.tipo === 'gasto' && p.filter((x) => x.tipo === 'gasto').length <= 1
}

const pct = (b: BolsilloRow) => Math.max(0, Number(b.porcentaje) || 0)
const esEntero = (n: number) => Math.abs(n - Math.round(n)) < 1e-9

/**
 * Reparte el porcentaje del bolsillo `quitadoId` entre los demás activos no meta.
 * - proporcional: según el porcentaje de cada uno (si todos están en 0, por
 *   partes iguales), por el método del mayor resto: se trabaja en enteros (o en
 *   centésimas si hay porcentajes con decimales), así la suma queda EXACTA.
 * - uno: todo el porcentaje va al bolsillo elegido.
 * Bloquea (ok = false) si la suma no queda en 100, si no queda ningún bolsillo
 * o si se quita el último de tipo 'gasto'.
 */
export function reasignarPorcentaje(
  bolsillos: BolsilloRow[],
  quitadoId: string,
  destino: DestinoPorcentaje,
): ReasignacionPorcentaje {
  const participantes = participantesReparto(bolsillos)
  const quitado = participantes.find((b) => b.id === quitadoId)
  const restantes = participantes.filter((b) => b.id !== quitadoId)
  const porcentajes: Record<string, number> = {}
  for (const b of restantes) porcentajes[b.id] = pct(b)

  const fallo = (motivo: string): ReasignacionPorcentaje => ({
    porcentajes,
    suma: restantes.reduce((a, b) => a + porcentajes[b.id], 0),
    ok: false,
    motivo,
  })

  if (esUltimoGasto(bolsillos, quitadoId)) {
    return fallo('Es el único bolsillo de tipo gasto. Crea otro de tipo gasto primero.')
  }
  if (restantes.length === 0) return fallo('No queda ningún otro bolsillo para recibir el porcentaje.')

  const p = quitado ? pct(quitado) : 0
  const todos = [p, ...restantes.map(pct)]
  const escala = todos.every(esEntero) ? 1 : 100
  const unidades = Math.round(p * escala)

  if (unidades > 0) {
    if (destino.tipo === 'uno') {
      if (!(destino.id in porcentajes)) return fallo('Elige un bolsillo que siga activo.')
      porcentajes[destino.id] = (Math.round(porcentajes[destino.id] * escala) + unidades) / escala
    } else {
      const base = restantes.map((b) => Math.round(pct(b) * escala))
      const pesoTotal = base.reduce((a, x) => a + x, 0)
      const pesos = pesoTotal > 0 ? base : restantes.map(() => 1)
      const totalPesos = pesos.reduce((a, x) => a + x, 0)
      const exactos = pesos.map((w) => (unidades * w) / totalPesos)
      const partes = exactos.map(Math.floor)
      let sobrante = unidades - partes.reduce((a, x) => a + x, 0)
      // Mayor resto primero; empate: el que va antes en la lista.
      const orden = exactos
        .map((x, i) => ({ i, resto: x - Math.floor(x) }))
        .sort((a, b) => b.resto - a.resto || a.i - b.i)
      for (const { i } of orden) {
        if (sobrante <= 0) break
        partes[i]++
        sobrante--
      }
      restantes.forEach((b, i) => {
        porcentajes[b.id] = (base[i] + partes[i]) / escala
      })
    }
  }

  const suma = Math.round(restantes.reduce((a, b) => a + porcentajes[b.id], 0) * escala) / escala
  if (Math.abs(suma - 100) > 1e-9) {
    return {
      porcentajes,
      suma,
      ok: false,
      motivo: `Los porcentajes quedarían sumando ${suma} %, no 100 %. Corrígelos en la lista antes de quitar este bolsillo.`,
    }
  }
  return { porcentajes, suma, ok: true }
}

// ===========================================================================
// E-06 — reasignar una categoría antes de borrarla
// ===========================================================================

export interface CambioCategoria {
  id: string
  /** Valor nuevo de `categoria_id` ('' = sin categoría). */
  nuevo: string
  /** Valor anterior (para deshacer). */
  anterior: string
}

export interface ReasignacionCategoria {
  movimientos: CambioCategoria[]
  gastosFijos: CambioCategoria[]
}

/** Categorías a las que se puede mover: del mismo tipo, sin la que se borra. */
export function destinosCategoria(categoria: CategoriaRow, categorias: CategoriaRow[]): CategoriaRow[] {
  return categorias.filter((c) => c.tipo === categoria.tipo && c.id !== categoria.id)
}

/** Cuántos movimientos y gastos fijos usan la categoría. */
export function usosCategoria(
  categoriaId: string,
  movimientos: MovimientoRow[],
  gastosFijos: GastoFijoRow[],
): { movimientos: number; gastosFijos: number } {
  return {
    movimientos: movimientos.filter((m) => m.categoria_id === categoriaId).length,
    gastosFijos: gastosFijos.filter((g) => g.categoria_id === categoriaId).length,
  }
}

/** Cambios de `categoria_id` para mover todo de `categoriaId` a `destinoId` ('' = sin categoría). */
export function cambiosReasignarCategoria(
  categoriaId: string,
  destinoId: string,
  movimientos: MovimientoRow[],
  gastosFijos: GastoFijoRow[],
): ReasignacionCategoria {
  if (destinoId === categoriaId) throw new Error('El destino no puede ser la misma categoría.')
  const cambio = (x: { id: string; categoria_id: string }): CambioCategoria => ({
    id: x.id,
    nuevo: destinoId,
    anterior: x.categoria_id,
  })
  return {
    movimientos: movimientos.filter((m) => m.categoria_id === categoriaId).map(cambio),
    gastosFijos: gastosFijos.filter((g) => g.categoria_id === categoriaId).map(cambio),
  }
}

/** Parte una lista en lotes de `tamano`. */
export function enLotes<T>(xs: T[], tamano: number): T[][] {
  const n = Math.max(1, Math.floor(tamano))
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n))
  return out
}

// ===========================================================================
// Escrituras
// ===========================================================================

/** Filas por `values:batchUpdate` al reasignar categorías. */
export const TAMANO_LOTE = 200

export interface Progreso {
  hechos: number
  total: number
}

/**
 * Borra una categoría: primero pasa sus movimientos y gastos fijos al destino
 * ('' = sin categoría) por lotes, con los escritores por id, y al final borra
 * la categoría. Si algo falla, los lotes ya escritos vuelven a su valor anterior.
 */
export async function eliminarCategoria(
  categoria: CategoriaRow,
  destinoId: string,
  movimientos: MovimientoRow[],
  gastosFijos: GastoFijoRow[],
  onProgreso?: (p: Progreso) => void,
  tamanoLote = TAMANO_LOTE,
): Promise<void> {
  const r = cambiosReasignarCategoria(categoria.id, destinoId, movimientos, gastosFijos)
  const total = r.movimientos.length + r.gastosFijos.length
  let hechos = 0
  const pasos: Paso[] = []
  const lotes: ['Movimientos' | 'GastosFijos', CambioCategoria[]][] = [
    ...enLotes(r.movimientos, tamanoLote).map((l) => ['Movimientos', l] as ['Movimientos', CambioCategoria[]]),
    ...enLotes(r.gastosFijos, tamanoLote).map((l) => ['GastosFijos', l] as ['GastosFijos', CambioCategoria[]]),
  ]
  for (const [hoja, lote] of lotes) {
    pasos.push({
      nombre: hoja === 'Movimientos' ? 'cambiar la categoría de los movimientos' : 'cambiar la categoría de los gastos fijos',
      hacer: async () => {
        await actualizarCamposPorId(hoja, lote.map((c) => ({ id: c.id, valores: { categoria_id: c.nuevo } })))
        hechos += lote.length
        onProgreso?.({ hechos, total })
      },
      deshacer: () =>
        actualizarCamposPorId(hoja, lote.map((c) => ({ id: c.id, valores: { categoria_id: c.anterior } }))),
      pendiente: `Revisa en ${hoja === 'Movimientos' ? 'Movimientos' : 'Gastos fijos'} los registros que estaban en "${categoria.nombre}".`,
    })
  }
  pasos.push({
    nombre: 'borrar la categoría',
    hacer: () => deleteRowsByIds('Categorias', [categoria.id]),
    deshacer: () => reinsertarSiFaltan('Categorias', [categoria]),
    pendiente: `Revisa en Configuración si la categoría "${categoria.nombre}" sigue o no.`,
  })
  await ejecutarConCompensacion(pasos)
}

/**
 * Cierra una cuenta: si tiene saldo (positivo o negativo) lo deja en 0 con un
 * traslado desde/hacia `destinoId`; luego la borra (si no tenía saldo ni
 * movimientos) o la marca inactiva.
 */
export async function cerrarCuenta(d: {
  cuenta: CuentaRow
  saldo: number
  destinoId: string
  tieneMovimientos: boolean
}): Promise<void> {
  const mov = movimientoDeCierre({
    clase: 'cuenta',
    cerradaId: d.cuenta.id,
    destinoId: d.destinoId,
    nombre: d.cuenta.nombre,
    saldo: d.saldo,
  })
  if (mov && !d.destinoId) throw new Error('Elige a qué cuenta va el saldo.')
  const pasos: Paso[] = []
  if (mov) pasos.push(pasoTraslado(mov))
  if (!mov && !d.tieneMovimientos) {
    pasos.push({
      nombre: 'eliminar la cuenta',
      hacer: () => deleteRowsByIds('Cuentas', [d.cuenta.id]),
      deshacer: () => reinsertarSiFaltan('Cuentas', [d.cuenta]),
      pendiente: `Revisa en Configuración si la cuenta "${d.cuenta.nombre}" sigue o no.`,
    })
  } else {
    pasos.push({
      nombre: 'archivar la cuenta',
      hacer: () => actualizarCamposPorId('Cuentas', [{ id: d.cuenta.id, valores: { activo: false } }]),
      deshacer: () => actualizarCamposPorId('Cuentas', [{ id: d.cuenta.id, valores: { activo: d.cuenta.activo } }]),
      pendiente: `Reactiva la cuenta "${d.cuenta.nombre}" en Configuración.`,
    })
  }
  await ejecutarConCompensacion(pasos)
}

/**
 * Cierra un bolsillo: deja su saldo en 0 (traslado desde/hacia `destinoId`),
 * reparte su porcentaje entre los demás y lo borra (sin saldo ni movimientos)
 * o lo archiva con porcentaje 0 (así, si se reactiva, no descuadra el 100 %).
 */
export async function cerrarBolsillo(d: {
  bolsillo: BolsilloRow
  bolsillos: BolsilloRow[]
  saldo: number
  destinoSaldoId: string
  destinoPorcentaje: DestinoPorcentaje
  tieneMovimientos: boolean
}): Promise<void> {
  const r = reasignarPorcentaje(d.bolsillos, d.bolsillo.id, d.destinoPorcentaje)
  if (!r.ok) throw new Error(r.motivo ?? 'No se puede quitar este bolsillo.')
  const mov = movimientoDeCierre({
    clase: 'bolsillo',
    cerradaId: d.bolsillo.id,
    destinoId: d.destinoSaldoId,
    nombre: d.bolsillo.nombre,
    saldo: d.saldo,
  })
  if (mov && !d.destinoSaldoId) throw new Error('Elige a qué bolsillo va el saldo.')

  const pasos: Paso[] = []
  if (mov) pasos.push(pasoTraslado(mov))

  const restantes = participantesReparto(d.bolsillos).filter((b) => b.id !== d.bolsillo.id)
  const cambiados = restantes.filter((b) => r.porcentajes[b.id] !== pct(b))
  if (cambiados.length > 0) {
    pasos.push({
      nombre: 'repartir su porcentaje',
      hacer: () =>
        actualizarCamposPorId('Bolsillos', cambiados.map((b) => ({ id: b.id, valores: { porcentaje: r.porcentajes[b.id] } }))),
      deshacer: () =>
        actualizarCamposPorId('Bolsillos', cambiados.map((b) => ({ id: b.id, valores: { porcentaje: b.porcentaje } }))),
      pendiente: 'Revisa en Configuración → Bolsillos que los porcentajes sumen 100 %.',
    })
  }

  if (!mov && !d.tieneMovimientos) {
    pasos.push({
      nombre: 'eliminar el bolsillo',
      hacer: () => deleteRowsByIds('Bolsillos', [d.bolsillo.id]),
      deshacer: () => reinsertarSiFaltan('Bolsillos', [d.bolsillo]),
      pendiente: `Revisa en Configuración si el bolsillo "${d.bolsillo.nombre}" sigue o no.`,
    })
  } else {
    pasos.push({
      nombre: 'archivar el bolsillo',
      hacer: () =>
        actualizarCamposPorId('Bolsillos', [{ id: d.bolsillo.id, valores: { activo: false, porcentaje: 0 } }]),
      deshacer: () =>
        actualizarCamposPorId('Bolsillos', [
          { id: d.bolsillo.id, valores: { activo: d.bolsillo.activo, porcentaje: d.bolsillo.porcentaje } },
        ]),
      pendiente: `Reactiva el bolsillo "${d.bolsillo.nombre}" en Configuración.`,
    })
  }
  await ejecutarConCompensacion(pasos)
}

/** Deja en 0 una cuenta o bolsillo ya archivado (sin reactivarlo). */
export async function saldarArchivado(d: {
  clase: 'cuenta' | 'bolsillo'
  id: string
  nombre: string
  saldo: number
  destinoId: string
}): Promise<void> {
  const mov = movimientoDeCierre({ clase: d.clase, cerradaId: d.id, destinoId: d.destinoId, nombre: d.nombre, saldo: d.saldo })
  if (!mov) return
  if (!d.destinoId) throw new Error('Elige el destino del saldo.')
  await ejecutarConCompensacion([pasoTraslado(mov)])
}

/** Reactiva una cuenta o bolsillo archivado (un bolsillo vuelve con 0 %). */
export async function reactivar(clase: 'cuenta' | 'bolsillo', id: string): Promise<void> {
  if (clase === 'cuenta') {
    await actualizarCamposPorId('Cuentas', [{ id, valores: { activo: true } }])
  } else {
    await actualizarCamposPorId('Bolsillos', [{ id, valores: { activo: true, porcentaje: 0 } }])
  }
}

function pasoTraslado(mov: MovimientoRow): Paso {
  return {
    nombre: 'trasladar el saldo',
    hacer: () => appendRow('Movimientos', mov),
    deshacer: () => deleteRowsByIds('Movimientos', [mov.id]),
    pendiente: `Borra en Movimientos "${mov.descripcion}" de ${formatCOP(mov.monto)}.`,
  }
}
