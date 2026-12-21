/**
 * Préstamos (dinero que me deben): enlace de los abonos al préstamo (E-03).
 *
 * Igual que en Deudas (`origenAbonoDeuda` / `movimientosDeDeuda`): los abonos
 * NUEVOS se guardan con `origen = 'abono_prestamo:<id>'` (sin cambiar el
 * esquema). Los abonos ANTIGUOS (origen 'manual') no se enlazan solos: al
 * eliminar un préstamo con "revertir" se ofrecen como candidatos con casillas,
 * ninguna marcada, porque la persona puede tener otros préstamos.
 */
import type { MovimientoRow, PrestamoRow } from '@/types/sheets'
import { deleteRowsByIds, reinsertarSiFaltan } from './sheets'
import { ejecutarConCompensacion, type Paso } from './transacciones'

const PREFIJO = 'abono_prestamo:'

/** Valor de `origen` con el que se enlazan los abonos a su préstamo. */
export function origenAbonoPrestamo(prestamoId: string): string {
  return `${PREFIJO}${prestamoId}`
}

/** ¿Este origen enlaza el movimiento a algún préstamo? */
export function esOrigenAbonoPrestamo(origen: string | undefined): boolean {
  return (origen ?? '').startsWith(PREFIJO)
}

/** Abonos enlazados a un préstamo (solo los que tienen su origen). */
export function movimientosDeAbonoPrestamo(
  p: Pick<PrestamoRow, 'id'>,
  movimientos: MovimientoRow[],
): MovimientoRow[] {
  const origen = origenAbonoPrestamo(p.id)
  return movimientos.filter((m) => m.origen === origen)
}

/** Texto sin mayúsculas ni tildes, para comparar nombres. */
function normalizar(t: string): string {
  return (t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Abonos ANTIGUOS que podrían ser de este préstamo: tipo 'prestamo_devuelto',
 * sin enlace a ningún préstamo, con el nombre de la persona en la descripción
 * y fecha igual o posterior a la del préstamo. Solo son candidatos: el usuario
 * decide cuáles borrar.
 */
export function candidatosAbonoAntiguo(
  p: Pick<PrestamoRow, 'persona' | 'fecha_prestamo'>,
  movimientos: MovimientoRow[],
): MovimientoRow[] {
  const persona = normalizar(p.persona)
  if (!persona) return []
  const desde = (p.fecha_prestamo ?? '').slice(0, 10)
  return movimientos
    .filter(
      (m) =>
        m.tipo === 'prestamo_devuelto' &&
        !esOrigenAbonoPrestamo(m.origen) &&
        normalizar(m.descripcion).includes(persona) &&
        (m.fecha ?? '').slice(0, 10) >= desde,
    )
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.id < b.id ? -1 : 1))
}

/**
 * Movimientos que se borran al eliminar un préstamo con "revertir": el de
 * otorgamiento (si existe), todos los abonos enlazados y los candidatos
 * antiguos que el usuario marcó (solo si de verdad son candidatos).
 */
export function movimientosAlRevertirPrestamo(
  p: PrestamoRow,
  movimientos: MovimientoRow[],
  candidatosMarcados: readonly string[] = [],
): MovimientoRow[] {
  const marcados = new Set(candidatosMarcados)
  const ids = new Set<string>()
  if (p.movimiento_id) ids.add(p.movimiento_id)
  for (const m of movimientosDeAbonoPrestamo(p, movimientos)) ids.add(m.id)
  for (const m of candidatosAbonoAntiguo(p, movimientos)) if (marcados.has(m.id)) ids.add(m.id)
  return movimientos.filter((m) => ids.has(m.id))
}

/** Efecto en el saldo de borrar estos movimientos (positivo = la plata vuelve). */
export function efectoEnSaldoAlBorrar(movs: MovimientoRow[]): number {
  return movs.reduce((acc, m) => {
    const monto = Number(m.monto) || 0
    if (m.tipo === 'prestamo_otorgado') return acc + monto
    if (m.tipo === 'prestamo_devuelto') return acc - monto
    return acc
  }, 0)
}

/**
 * Elimina un préstamo. Con `revertir`, borra también (en un solo paso
 * compensable) el otorgamiento, los abonos enlazados y los candidatos
 * marcados; si después falla el borrado del préstamo, esos movimientos se
 * vuelven a insertar. Sin `revertir`, solo se borra la ficha del préstamo.
 */
export async function eliminarPrestamo(
  prestamo: PrestamoRow,
  movimientos: MovimientoRow[],
  opciones: { revertir: boolean; candidatosMarcados?: readonly string[] },
): Promise<void> {
  const pasos: Paso[] = []
  if (opciones.revertir) {
    const borrar = movimientosAlRevertirPrestamo(prestamo, movimientos, opciones.candidatosMarcados)
    if (borrar.length > 0) {
      pasos.push({
        nombre: 'revertir los movimientos del préstamo',
        hacer: () => deleteRowsByIds('Movimientos', borrar.map((m) => m.id)),
        deshacer: () => reinsertarSiFaltan('Movimientos', borrar),
        pendiente: `Se borraron los movimientos del préstamo a ${prestamo.persona} pero el préstamo sigue; vuelve a registrarlos o borra también el préstamo.`,
      })
    }
  }
  pasos.push({
    nombre: 'eliminar el préstamo',
    hacer: () => deleteRowsByIds('Prestamos', [prestamo.id]),
    deshacer: () => reinsertarSiFaltan('Prestamos', [prestamo]),
    pendiente: `Revisa en Préstamos si el préstamo a ${prestamo.persona} sigue o no.`,
  })
  await ejecutarConCompensacion(pasos)
}
