/**
 * E-03: los abonos de préstamos quedan enlazados al préstamo y se borran con
 * él al "revertir". Escrituras con el Google falso; nunca una hoja real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __pruebas, appendRows, crearHojaNueva, getRows, setAccessToken } from './sheets'
import { GoogleFalso, localStorageFalso } from './pruebas/googleFalso'
import {
  candidatosAbonoAntiguo,
  efectoEnSaldoAlBorrar,
  eliminarPrestamo,
  esOrigenAbonoPrestamo,
  movimientosAlRevertirPrestamo,
  movimientosDeAbonoPrestamo,
  origenAbonoPrestamo,
} from './prestamos'
import { movimientoEnlazado } from './enlaces'
import type { MovimientoRow, PrestamoRow } from '@/types/sheets'

function mov(p: Partial<MovimientoRow> & { id: string }): MovimientoRow {
  return {
    fecha: '2026-03-01', tipo: 'prestamo_devuelto', monto: 100, bolsillo_id: 'b', bolsillo_destino_id: '',
    cuenta_id: 'c', cuenta_destino_id: '', categoria_id: '', descripcion: '', gasto_fijo_id: '',
    origen: 'manual', conciliado: false, grupo_id: '', es_quincena: false, ...p,
  }
}
const PRESTAMO: PrestamoRow = {
  id: 'p1', persona: 'Ana María', monto: 1000, fecha_prestamo: '2026-02-01', fecha_esperada: '',
  monto_pagado: 300, estado: 'parcial', tipo_registro: 'en_app', movimiento_id: 'otorg', notas: '',
}
const OTRO: PrestamoRow = { ...PRESTAMO, id: 'p2', persona: 'Luis', movimiento_id: 'otorg2' }

/** Hoja típica: un préstamo con otorgamiento, abonos enlazados, abonos antiguos y ruido. */
const MOVS: MovimientoRow[] = [
  mov({ id: 'otorg', fecha: '2026-02-01', tipo: 'prestamo_otorgado', monto: 1000, descripcion: 'Préstamo a Ana María' }),
  mov({ id: 'nuevo1', fecha: '2026-03-01', monto: 200, descripcion: 'Abono de Ana María', origen: origenAbonoPrestamo('p1') }),
  mov({ id: 'nuevo2', fecha: '2026-03-15', monto: 100, descripcion: 'Abono de Ana María', origen: origenAbonoPrestamo('p1') }),
  mov({ id: 'viejo1', fecha: '2026-02-10', monto: 50, descripcion: 'Abono de ANA MARIA' }),
  mov({ id: 'viejo-antes', fecha: '2026-01-10', monto: 50, descripcion: 'Abono de Ana María' }),
  mov({ id: 'otra-persona', fecha: '2026-02-10', monto: 70, descripcion: 'Abono de Luis' }),
  mov({ id: 'de-otro-prestamo', fecha: '2026-02-11', monto: 80, descripcion: 'Abono de Ana María', origen: origenAbonoPrestamo('p9') }),
  mov({ id: 'gasto', fecha: '2026-02-12', tipo: 'egreso', monto: 5, descripcion: 'Almuerzo con Ana María' }),
  mov({ id: 'otorg2', fecha: '2026-02-01', tipo: 'prestamo_otorgado', monto: 500, descripcion: 'Préstamo a Luis' }),
]

describe('enlace de abonos (puro)', () => {
  it('origen de un abono nuevo', () => {
    expect(origenAbonoPrestamo('p1')).toBe('abono_prestamo:p1')
    expect(esOrigenAbonoPrestamo('abono_prestamo:x')).toBe(true)
    expect(esOrigenAbonoPrestamo('manual')).toBe(false)
    expect(esOrigenAbonoPrestamo('abono_deuda:x')).toBe(false)
  })
  it('movimientosDeAbonoPrestamo: solo los de su origen exacto', () => {
    expect(movimientosDeAbonoPrestamo(PRESTAMO, MOVS).map((m) => m.id)).toEqual(['nuevo1', 'nuevo2'])
    expect(movimientosDeAbonoPrestamo({ id: 'p' }, MOVS)).toEqual([]) // "p" no casa con "p1" ni "p9"
  })
  it('candidatos antiguos: prestamo_devuelto sin enlace, con la persona (sin tildes ni mayúsculas), desde la fecha del préstamo', () => {
    expect(candidatosAbonoAntiguo(PRESTAMO, MOVS).map((m) => m.id)).toEqual(['viejo1'])
    expect(candidatosAbonoAntiguo({ persona: '  ', fecha_prestamo: '' }, MOVS)).toEqual([])
    expect(candidatosAbonoAntiguo(OTRO, MOVS).map((m) => m.id)).toEqual(['otra-persona'])
  })
  it('al revertir: otorgamiento + enlazados + solo los candidatos marcados', () => {
    expect(movimientosAlRevertirPrestamo(PRESTAMO, MOVS).map((m) => m.id)).toEqual(['otorg', 'nuevo1', 'nuevo2'])
    expect(movimientosAlRevertirPrestamo(PRESTAMO, MOVS, ['viejo1']).map((m) => m.id)).toEqual(['otorg', 'nuevo1', 'nuevo2', 'viejo1'])
    // Un id marcado que no es candidato se ignora (nunca se borra algo ajeno).
    expect(movimientosAlRevertirPrestamo(PRESTAMO, MOVS, ['gasto', 'otra-persona', 'de-otro-prestamo', 'viejo-antes']).map((m) => m.id)).toEqual(['otorg', 'nuevo1', 'nuevo2'])
  })
  it('efecto en el saldo: vuelve el otorgamiento y dejan de sumar los abonos borrados', () => {
    expect(efectoEnSaldoAlBorrar(movimientosAlRevertirPrestamo(PRESTAMO, MOVS, ['viejo1']))).toBe(1000 - 200 - 100 - 50)
  })
  it('enlaces: un movimiento con origen abono_prestamo apunta a /prestamos', () => {
    expect(movimientoEnlazado({ tipo: 'egreso', gasto_fijo_id: '', origen: 'abono_prestamo:p1' })).toMatchObject({ enlazado: true, destino: '/prestamos' })
    expect(movimientoEnlazado({ tipo: 'prestamo_devuelto', gasto_fijo_id: '', origen: 'manual' })).toMatchObject({ enlazado: true, destino: '/prestamos' })
  })
})

describe('eliminarPrestamo (Google falso)', () => {
  let g: GoogleFalso
  beforeEach(async () => {
    g = new GoogleFalso()
    vi.stubGlobal('fetch', g.fetch)
    vi.stubGlobal('localStorage', localStorageFalso())
    __pruebas.reiniciar()
    __pruebas.fijarEspera(async () => {})
    setAccessToken('t')
    await crearHojaNueva('u')
    await appendRows('Movimientos', MOVS)
    await appendRows('Prestamos', [PRESTAMO, OTRO])
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    __pruebas.reiniciar()
  })
  const ids = async (hoja: 'Movimientos' | 'Prestamos') => (await getRows(hoja)).map((r) => r.id).sort()

  it('con revertir borra EXACTAMENTE otorgamiento + abonos enlazados + marcados, y nada más', async () => {
    await eliminarPrestamo(PRESTAMO, MOVS, { revertir: true, candidatosMarcados: ['viejo1'] })
    expect(await ids('Movimientos')).toEqual(['de-otro-prestamo', 'gasto', 'otorg2', 'otra-persona', 'viejo-antes'])
    expect(await ids('Prestamos')).toEqual(['p2'])
  })

  it('con revertir y sin marcar candidatos: los abonos antiguos se quedan', async () => {
    await eliminarPrestamo(PRESTAMO, MOVS, { revertir: true })
    expect(await ids('Movimientos')).toContain('viejo1')
    expect(await ids('Movimientos')).not.toContain('nuevo1')
  })

  it('sin revertir solo se borra la ficha del préstamo (ningún movimiento)', async () => {
    const antes = await ids('Movimientos')
    await eliminarPrestamo(PRESTAMO, MOVS, { revertir: false, candidatosMarcados: ['viejo1'] })
    expect(await ids('Movimientos')).toEqual(antes)
    expect(await ids('Prestamos')).toEqual(['p2'])
  })

  it('si falla el borrado del préstamo, los movimientos borrados vuelven (rollback)', async () => {
    let n = 0
    g.interceptor = (p) => {
      // El segundo borrado (el de la ficha en Prestamos) falla.
      if (p.metodo === 'POST' && /batchUpdate/.test(p.url) && JSON.stringify(p.cuerpo).includes('deleteDimension')) {
        n++
        if (n === 2) return { status: 400, body: { error: { message: 'boom' } } }
      }
    }
    const antes = await ids('Movimientos')
    await expect(eliminarPrestamo(PRESTAMO, MOVS, { revertir: true, candidatosMarcados: ['viejo1'] })).rejects.toThrow()
    g.interceptor = null
    expect(await ids('Movimientos')).toEqual(antes)
    expect(await ids('Prestamos')).toEqual(['p1', 'p2'])
    // Los reinsertados conservan sus datos (p. ej. el origen enlazado).
    const nuevo1 = (await getRows('Movimientos')).find((m) => m.id === 'nuevo1')
    expect(nuevo1).toMatchObject({ origen: 'abono_prestamo:p1', monto: 200 })
  })
})
