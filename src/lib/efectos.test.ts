/**
 * E-09: la tabla única de efectos debe dar EXACTAMENTE los mismos saldos y
 * series que las tres implementaciones antiguas (copiadas y congeladas abajo).
 * Única diferencia permitida: `seriedPatrimonio` con la lista de cuentas
 * conocidas ignora cuentas inexistentes (corrección intencional).
 */
import { describe, expect, it } from 'vitest'
import { calcularSaldosDesde, seriedPatrimonio, serieSaldoBolsillo, sumarSaldos } from './calculos'
import { EFECTOS, efectoMovimiento } from './efectos'
import type { BolsilloRow, CuentaRow, MovimientoRow, TipoMovimiento } from '@/types/sheets'

// ---------------------------------------------------------------------------
// Implementaciones ANTIGUAS congeladas (copia literal de calculos.ts antes de E-09)
// ---------------------------------------------------------------------------

type MapaSaldos = Record<string, number>
function viejoAplicar(mapa: MapaSaldos, id: string, delta: number): void {
  if (id && id in mapa) mapa[id] += delta
}
function viejoAplicarMovimiento(m: MovimientoRow, bolsillos: MapaSaldos, cuentas: MapaSaldos): void {
  const monto = Number(m.monto) || 0
  switch (m.tipo) {
    case 'ingreso':
      viejoAplicar(bolsillos, m.bolsillo_id, monto)
      viejoAplicar(cuentas, m.cuenta_id, monto)
      break
    case 'egreso':
      viejoAplicar(bolsillos, m.bolsillo_id, -monto)
      viejoAplicar(cuentas, m.cuenta_id, -monto)
      break
    case 'transferencia_cuenta':
      viejoAplicar(cuentas, m.cuenta_id, -monto)
      viejoAplicar(cuentas, m.cuenta_destino_id, monto)
      break
    case 'transferencia_bolsillo':
      viejoAplicar(bolsillos, m.bolsillo_id, -monto)
      viejoAplicar(bolsillos, m.bolsillo_destino_id, monto)
      break
    case 'ajuste':
      viejoAplicar(bolsillos, m.bolsillo_id, monto)
      viejoAplicar(cuentas, m.cuenta_id, monto)
      break
    case 'prestamo_otorgado':
      viejoAplicar(bolsillos, m.bolsillo_id, -monto)
      viejoAplicar(cuentas, m.cuenta_id, -monto)
      break
    case 'prestamo_devuelto':
      viejoAplicar(bolsillos, m.bolsillo_id, monto)
      viejoAplicar(cuentas, m.cuenta_id, monto)
      break
    case 'inversion_realizada':
      viejoAplicar(bolsillos, m.bolsillo_id, -monto)
      viejoAplicar(cuentas, m.cuenta_id, -monto)
      break
    case 'inversion_retorno':
      viejoAplicar(bolsillos, m.bolsillo_id, monto)
      viejoAplicar(cuentas, m.cuenta_id, monto)
      break
    case 'deuda_recibida':
      viejoAplicar(bolsillos, m.bolsillo_id, monto)
      viejoAplicar(cuentas, m.cuenta_id, monto)
      break
    case 'deuda_pagada':
      viejoAplicar(bolsillos, m.bolsillo_id, -monto)
      viejoAplicar(cuentas, m.cuenta_id, -monto)
      break
  }
}
function viejoSaldos(bolsillosRows: BolsilloRow[], cuentasRows: CuentaRow[], movimientos: MovimientoRow[]) {
  const bolsillos: MapaSaldos = {}
  for (const b of bolsillosRows) bolsillos[b.id] = Number(b.saldo_inicial) || 0
  const cuentas: MapaSaldos = {}
  for (const c of cuentasRows) cuentas[c.id] = Number(c.saldo_inicial) || 0
  for (const m of movimientos) viejoAplicarMovimiento(m, bolsillos, cuentas)
  return { bolsillos, cuentas }
}
const fecha10 = (m: MovimientoRow): string => (m.fecha || '').slice(0, 10)
function viejoDeltaTotalCuentas(m: MovimientoRow): number {
  const monto = Number(m.monto) || 0
  switch (m.tipo) {
    case 'ingreso':
      return m.cuenta_id ? monto : 0
    case 'egreso':
      return m.cuenta_id ? -monto : 0
    case 'ajuste':
      return m.cuenta_id ? monto : 0
    case 'prestamo_otorgado':
      return m.cuenta_id ? -monto : 0
    case 'prestamo_devuelto':
      return m.cuenta_id ? monto : 0
    case 'inversion_realizada':
      return m.cuenta_id ? -monto : 0
    case 'inversion_retorno':
      return m.cuenta_id ? monto : 0
    case 'deuda_recibida':
      return m.cuenta_id ? monto : 0
    case 'deuda_pagada':
      return m.cuenta_id ? -monto : 0
    default:
      return 0
  }
}
function viejoOrdenar(movimientos: MovimientoRow[]): MovimientoRow[] {
  return [...movimientos].sort((a, b) => {
    const fa = fecha10(a)
    const fb = fecha10(b)
    if (fa !== fb) return fa < fb ? -1 : 1
    return a.id < b.id ? -1 : 1
  })
}
function viejaSeriePatrimonio(movimientos: MovimientoRow[], saldoInicialTotal: number) {
  let saldo = saldoInicialTotal
  const porFecha = new Map<string, number>()
  for (const m of viejoOrdenar(movimientos)) {
    saldo += viejoDeltaTotalCuentas(m)
    porFecha.set(fecha10(m), saldo)
  }
  return [...porFecha.entries()].map(([fecha, s]) => ({ fecha, saldo: s }))
}
function viejoDeltaBolsillo(m: MovimientoRow, id: string): number {
  const monto = Number(m.monto) || 0
  switch (m.tipo) {
    case 'ingreso':
      return m.bolsillo_id === id ? monto : 0
    case 'egreso':
      return m.bolsillo_id === id ? -monto : 0
    case 'transferencia_bolsillo':
      if (m.bolsillo_id === id) return -monto
      if (m.bolsillo_destino_id === id) return monto
      return 0
    case 'ajuste':
      return m.bolsillo_id === id ? monto : 0
    case 'prestamo_otorgado':
      return m.bolsillo_id === id ? -monto : 0
    case 'prestamo_devuelto':
      return m.bolsillo_id === id ? monto : 0
    case 'inversion_realizada':
      return m.bolsillo_id === id ? -monto : 0
    case 'inversion_retorno':
      return m.bolsillo_id === id ? monto : 0
    case 'deuda_recibida':
      return m.bolsillo_id === id ? monto : 0
    case 'deuda_pagada':
      return m.bolsillo_id === id ? -monto : 0
    default:
      return 0
  }
}
function viejaSerieBolsillo(movimientos: MovimientoRow[], bolsillo: BolsilloRow, saldoInicial: number) {
  const id = bolsillo.id
  let saldo = saldoInicial
  const porFecha = new Map<string, number>()
  for (const m of viejoOrdenar(movimientos)) {
    const delta = viejoDeltaBolsillo(m, id)
    if (delta === 0) continue
    saldo += delta
    porFecha.set(fecha10(m), saldo)
  }
  return [...porFecha.entries()].map(([fecha, s]) => ({ fecha, saldo: s }))
}

// ---------------------------------------------------------------------------
// Generador pseudoaleatorio con semilla (mulberry32): reproducible
// ---------------------------------------------------------------------------

function mulberry32(semilla: number) {
  let a = semilla >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const TIPOS = Object.keys(EFECTOS) as TipoMovimiento[]
const TIPOS_RAROS = ['', 'desconocido', 'INGRESO', 'transferencia']

function escenario(azar: () => number) {
  const elegir = <T,>(xs: readonly T[]): T => xs[Math.floor(azar() * xs.length)]
  const entero = (min: number, max: number) => min + Math.floor(azar() * (max - min + 1))

  const nB = entero(1, 5)
  const nC = entero(1, 4)
  const bolsillos: BolsilloRow[] = Array.from({ length: nB }, (_, i) => ({
    id: `b${i}`, nombre: `B${i}`, porcentaje: 0, tipo: 'acumula', color: '#000',
    saldo_inicial: elegir([0, entero(-5000, 50000)]), activo: azar() < 0.8,
  }))
  const cuentas: CuentaRow[] = Array.from({ length: nC }, (_, i) => ({
    id: `c${i}`, nombre: `C${i}`, tipo: 'banco', saldo_inicial: elegir([0, entero(-5000, 50000)]),
    activo: azar() < 0.8, bolsillo_fijo_id: '',
  }))
  // Ids existentes, huérfanos (no existen) y vacíos.
  const idsB = [...bolsillos.map((b) => b.id), 'b-huerfano', 'bX', '']
  const idsC = [...cuentas.map((c) => c.id), 'c-huerfana', 'cX', '']

  const n = entero(0, 40)
  const movimientos: MovimientoRow[] = Array.from({ length: n }, (_, i) => {
    const tipo = azar() < 0.07 ? elegir(TIPOS_RAROS) : elegir(TIPOS)
    const r = azar()
    const monto = r < 0.1 ? 0 : r < 0.15 ? -entero(1, 9999) : r < 0.17 ? Number.NaN : entero(1, 200000)
    return {
      id: `m${String(i).padStart(3, '0')}`,
      fecha: `2026-0${entero(1, 3)}-${String(entero(1, 28)).padStart(2, '0')}${azar() < 0.2 ? 'T10:00:00' : ''}`,
      tipo: tipo as TipoMovimiento,
      monto,
      bolsillo_id: elegir(idsB),
      bolsillo_destino_id: azar() < 0.5 ? elegir(idsB) : '',
      cuenta_id: elegir(idsC),
      cuenta_destino_id: azar() < 0.5 ? elegir(idsC) : '',
      categoria_id: '', descripcion: '', gasto_fijo_id: '', origen: 'manual', conciliado: false, grupo_id: '',
      es_quincena: false,
    }
  })
  return { bolsillos, cuentas, movimientos, idsB }
}

// ---------------------------------------------------------------------------

describe('efectoMovimiento', () => {
  it('cubre todos los tipos de movimiento', () => {
    expect(TIPOS.sort()).toEqual([
      'ajuste', 'deuda_pagada', 'deuda_recibida', 'egreso', 'ingreso', 'inversion_realizada', 'inversion_retorno',
      'prestamo_devuelto', 'prestamo_otorgado', 'transferencia_bolsillo', 'transferencia_cuenta',
    ])
  })
  it('signos documentados', () => {
    expect(efectoMovimiento('ingreso')).toEqual({ bolsillo: 1, cuenta: 1, bolsilloDestino: 0, cuentaDestino: 0 })
    expect(efectoMovimiento('transferencia_cuenta')).toEqual({ bolsillo: 0, cuenta: -1, bolsilloDestino: 0, cuentaDestino: 1 })
    expect(efectoMovimiento('transferencia_bolsillo')).toEqual({ bolsillo: -1, cuenta: 0, bolsilloDestino: 1, cuentaDestino: 0 })
    expect(efectoMovimiento('deuda_pagada')).toEqual({ bolsillo: -1, cuenta: -1, bolsilloDestino: 0, cuentaDestino: 0 })
  })
  it('un tipo desconocido no afecta nada (ni hereda de Object.prototype)', () => {
    for (const t of ['', 'raro', 'toString', 'constructor', '__proto__']) {
      expect(efectoMovimiento(t)).toEqual({ bolsillo: 0, cuenta: 0, bolsilloDestino: 0, cuentaDestino: 0 })
    }
  })
  it('la tabla es inmutable', () => {
    expect(Object.isFrozen(EFECTOS)).toBe(true)
    expect(Object.isFrozen(EFECTOS.ingreso)).toBe(true)
  })
})

describe('igualdad con las implementaciones antiguas (2.000 listas aleatorias)', () => {
  const LISTAS = 2000
  it('saldos por bolsillo y cuenta, total, serie de patrimonio y serie de cada bolsillo son idénticos', () => {
    const azar = mulberry32(20261221)
    const tiposVistos = new Set<string>()
    let conHuerfanos = 0
    let conCero = 0
    for (let k = 0; k < LISTAS; k++) {
      const { bolsillos, cuentas, movimientos, idsB } = escenario(azar)
      for (const m of movimientos) {
        tiposVistos.add(m.tipo)
        if (m.monto === 0) conCero++
        if (/huerf|X$/.test(m.bolsillo_id + m.cuenta_id)) conHuerfanos++
      }
      const viejo = viejoSaldos(bolsillos, cuentas, movimientos)
      const nuevo = calcularSaldosDesde(bolsillos, cuentas, movimientos)
      expect(nuevo).toEqual(viejo)
      expect(sumarSaldos(nuevo.cuentas)).toBe(sumarSaldos(viejo.cuentas))

      const inicial = cuentas.reduce((a, c) => a + (Number(c.saldo_inicial) || 0), 0)
      expect(seriedPatrimonio(movimientos, inicial)).toEqual(viejaSeriePatrimonio(movimientos, inicial))

      for (const id of idsB) {
        const b: BolsilloRow = bolsillos.find((x) => x.id === id) ?? { ...bolsillos[0], id }
        const ini = Number(b.saldo_inicial) || 0
        expect(serieSaldoBolsillo(movimientos, b, ini)).toEqual(viejaSerieBolsillo(movimientos, b, ini))
      }
    }
    // El generador sí cubrió todos los casos.
    for (const t of [...TIPOS, ...TIPOS_RAROS]) expect(tiposVistos.has(t)).toBe(true)
    expect(conHuerfanos).toBeGreaterThan(1000)
    expect(conCero).toBeGreaterThan(1000)
  })

  it('CORRECCIÓN intencional: con las cuentas conocidas, el último punto del patrimonio = total de Inicio', () => {
    const azar = mulberry32(7)
    let difiereDeLoAntiguo = 0
    for (let k = 0; k < LISTAS; k++) {
      const { bolsillos, cuentas, movimientos } = escenario(azar)
      if (movimientos.length === 0) continue
      const inicial = cuentas.reduce((a, c) => a + (Number(c.saldo_inicial) || 0), 0)
      const serie = seriedPatrimonio(movimientos, inicial, cuentas.map((c) => c.id))
      const total = sumarSaldos(calcularSaldosDesde(bolsillos, cuentas, movimientos).cuentas)
      expect(serie[serie.length - 1].saldo).toBe(total)
      const antigua = viejaSeriePatrimonio(movimientos, inicial)
      if (antigua[antigua.length - 1].saldo !== total) difiereDeLoAntiguo++
    }
    // Lo antiguo sí fallaba con ids huérfanos: la corrección cambia algo real.
    expect(difiereDeLoAntiguo).toBeGreaterThan(0)
  })

  it('sin movimientos huérfanos, con y sin cuentas conocidas dan lo mismo (salvo transferencias a medias)', () => {
    const cuentas = ['c0', 'c1']
    const base = { categoria_id: '', descripcion: '', gasto_fijo_id: '', origen: 'manual', conciliado: false, grupo_id: '', es_quincena: false, bolsillo_id: '', bolsillo_destino_id: '' }
    const movs: MovimientoRow[] = [
      { ...base, id: '1', fecha: '2026-01-01', tipo: 'ingreso', monto: 100, cuenta_id: 'c0', cuenta_destino_id: '' },
      { ...base, id: '2', fecha: '2026-01-02', tipo: 'transferencia_cuenta', monto: 30, cuenta_id: 'c0', cuenta_destino_id: 'c1' },
      { ...base, id: '3', fecha: '2026-01-03', tipo: 'egreso', monto: 20, cuenta_id: 'c1', cuenta_destino_id: '' },
    ]
    expect(seriedPatrimonio(movs, 10, cuentas)).toEqual(seriedPatrimonio(movs, 10))
    expect(seriedPatrimonio(movs, 10, cuentas)).toEqual([
      { fecha: '2026-01-01', saldo: 110 },
      { fecha: '2026-01-02', saldo: 110 },
      { fecha: '2026-01-03', saldo: 90 },
    ])
  })
})
