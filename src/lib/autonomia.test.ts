import { describe, expect, it } from 'vitest'
import {
  calcularAutonomia,
  gastoFijoMensual,
  gastoMesVsPromedio,
  montoMensualFijo,
  type EntradaAutonomia,
} from './autonomia'
import { ingresoPorCategoria } from './calculos'
import type {
  BolsilloRow,
  CategoriaRow,
  CuentaRow,
  GastoFijoRow,
  MovimientoRow,
} from '@/types/sheets'

const d = (y: number, m: number, dia: number) => new Date(y, m - 1, dia)

function mov(fecha: string, tipo: MovimientoRow['tipo'], monto: number, extra: Partial<MovimientoRow> = {}) {
  return {
    id: `${fecha}-${tipo}-${monto}-${Math.random()}`,
    fecha,
    tipo,
    monto,
    bolsillo_id: 'gasto',
    bolsillo_destino_id: '',
    cuenta_id: 'c1',
    cuenta_destino_id: '',
    categoria_id: '',
    descripcion: '',
    gasto_fijo_id: '',
    origen: 'manual',
    conciliado: false,
    grupo_id: '',
    es_quincena: false,
    ...extra,
  } as MovimientoRow
}

const cuenta = (id: string, activo = true): CuentaRow =>
  ({ id, nombre: id, tipo: 'banco', saldo_inicial: 0, activo, bolsillo_fijo_id: '' })
const bolsillo = (id: string, tipo: BolsilloRow['tipo']): BolsilloRow =>
  ({ id, nombre: id, porcentaje: 0, tipo, color: '#000', saldo_inicial: 0, activo: true })
const fijo = (monto: number, frecuencia: string, activo = true): GastoFijoRow =>
  ({
    id: `${frecuencia}${monto}`,
    nombre: 'x',
    monto,
    frecuencia,
    dia: 1,
    bolsillo_id: 'gasto',
    categoria_id: '',
    activo,
    proximo_pago: '',
    ultimo_pago: '',
  })

function entrada(extra: Partial<EntradaAutonomia> = {}): EntradaAutonomia {
  return {
    movimientos: [],
    cuentas: [cuenta('c1'), cuenta('c2')],
    bolsillos: [bolsillo('gasto', 'gasto'), bolsillo('meta1', 'meta')],
    saldos: { cuentas: { c1: 3_000_000, c2: 1_000_000 }, bolsillos: { gasto: 3_000_000, meta1: 1_000_000 } },
    reservas: {},
    gastosFijos: [],
    hoy: d(2026, 6, 30),
    ...extra,
  }
}

describe('gastos fijos a mensual', () => {
  it('normaliza mensual, quincenal, semanal y anual', () => {
    expect(montoMensualFijo(fijo(100, 'mensual'))).toBe(100)
    expect(montoMensualFijo(fijo(100, 'quincenal'))).toBe(200)
    expect(montoMensualFijo(fijo(120, 'semanal'))).toBeCloseTo(520)
    expect(montoMensualFijo(fijo(1200, 'anual'))).toBe(100)
  })
  it('suma solo los activos', () => {
    expect(gastoFijoMensual([fijo(100, 'mensual'), fijo(500, 'mensual', false)])).toBe(100)
  })
})

describe('calcularAutonomia', () => {
  it('sin datos de gasto: sin gastos registrados y sin meses (infinito)', () => {
    const r = calcularAutonomia(entrada())
    expect(r.sinGastos).toBe(true)
    expect(r.mesesRitmo).toBeNull()
    expect(r.diasDatos).toBe(0)
    expect(r.pocosDatos).toBe(true)
    expect(r.gastoMensualPromedio).toBe(0)
  })
  it('pocos datos: escala lo que existe a 30 días', () => {
    // 10 días de historial (21–30 jun) con 500.000 de egresos => 1.500.000/mes
    const movs = [mov('2026-06-21', 'ingreso', 9), mov('2026-06-25', 'egreso', 300_000), mov('2026-06-30', 'egreso', 200_000)]
    const r = calcularAutonomia(entrada({ movimientos: movs }))
    expect(r.diasDatos).toBe(10)
    expect(r.pocosDatos).toBe(true)
    expect(r.gastoMensualPromedio).toBeCloseTo(1_500_000)
  })
  it('90 días completos: promedio de la ventana', () => {
    const movs = [mov('2026-01-01', 'ingreso', 1), mov('2026-05-01', 'egreso', 900_000), mov('2026-03-01', 'egreso', 5_000_000)]
    const r = calcularAutonomia(entrada({ movimientos: movs }))
    expect(r.diasDatos).toBe(90)
    expect(r.pocosDatos).toBe(false)
    // el egreso de marzo queda fuera de la ventana de 90 días
    expect(r.gastoMensualPromedio).toBeCloseTo((900_000 / 90) * 30)
  })
  it('solo cuenta egresos (no transferencias, ajustes, préstamos ni inversiones)', () => {
    const movs = [
      mov('2026-06-01', 'egreso', 100_000),
      mov('2026-06-02', 'transferencia_cuenta', 999),
      mov('2026-06-02', 'transferencia_bolsillo', 999),
      mov('2026-06-02', 'ajuste', 999),
      mov('2026-06-02', 'prestamo_otorgado', 999),
      mov('2026-06-02', 'inversion_realizada', 999),
    ]
    const r = calcularAutonomia(entrada({ movimientos: movs }))
    expect(r.gastoMensualPromedio).toBeCloseTo((100_000 / 30) * 30)
  })
  it('excluye los bolsillos meta y las reservas; el interruptor los incluye', () => {
    const base = entrada({ reservas: { gasto: 200_000 } })
    expect(calcularAutonomia(base).disponible).toBe(4_000_000 - 1_000_000 - 200_000)
    expect(calcularAutonomia({ ...base, incluirMetas: true }).disponible).toBe(4_000_000 - 200_000)
  })
  it('ignora las cuentas inactivas', () => {
    const r = calcularAutonomia(entrada({ cuentas: [cuenta('c1'), cuenta('c2', false)] }))
    expect(r.disponible).toBe(3_000_000 - 1_000_000)
  })
  it('meses al ritmo actual y solo con fijos', () => {
    const movs = [mov('2026-04-02', 'egreso', 900_000), mov('2026-04-01', 'ingreso', 1)]
    const r = calcularAutonomia(
      entrada({ movimientos: movs, gastosFijos: [fijo(500_000, 'mensual'), fijo(1_200_000, 'anual')] }),
    )
    expect(r.disponible).toBe(3_000_000)
    expect(r.comprometidoMensual).toBe(600_000)
    expect(r.mesesFijos).toBeCloseTo(5)
    expect(r.mesesRitmo).toBeCloseTo(3_000_000 / ((900_000 / 90) * 30))
  })
  it('sin gastos fijos: mesesFijos es null', () => {
    expect(calcularAutonomia(entrada()).mesesFijos).toBeNull()
  })
  it('disponible negativo no da meses negativos', () => {
    const r = calcularAutonomia(
      entrada({ reservas: { gasto: 9_000_000 }, movimientos: [mov('2026-06-01', 'egreso', 1000)], gastosFijos: [fijo(100, 'mensual')] }),
    )
    expect(r.disponible).toBeLessThan(0)
    expect(r.mesesRitmo).toBe(0)
    expect(r.mesesFijos).toBe(0)
  })
})

describe('gastoMesVsPromedio', () => {
  const movs = [
    mov('2026-06-10', 'egreso', 400_000),
    mov('2026-05-10', 'egreso', 300_000),
    mov('2026-04-10', 'egreso', 600_000),
    mov('2026-02-10', 'egreso', 9_000_000), // fuera de los 3 meses previos
    mov('2026-05-11', 'egreso', 50_000, { bolsillo_id: 'otro' }),
  ]
  it('compara el mes con el promedio de los 3 meses previos', () => {
    const r = gastoMesVsPromedio(movs, 'gasto', d(2026, 6, 20))
    expect(r.mesActual).toBe(400_000)
    expect(r.promedio3Meses).toBe(300_000)
    expect(r.mesesConGasto).toBe(2)
  })
  it('sin historial previo', () => {
    expect(gastoMesVsPromedio([mov('2026-06-10', 'egreso', 1)], 'gasto', d(2026, 6, 20))).toEqual({
      mesActual: 1,
      promedio3Meses: 0,
      mesesConGasto: 0,
    })
  })
  it('cruza el cambio de año', () => {
    const r = gastoMesVsPromedio([mov('2025-12-10', 'egreso', 300_000)], 'gasto', d(2026, 1, 20))
    expect(r.promedio3Meses).toBe(100_000)
  })
})

describe('ingresoPorCategoria', () => {
  it('agrupa solo ingresos por categoría', () => {
    const cats: CategoriaRow[] = [
      { id: 'a', nombre: 'Salario Empresa A', tipo: 'ingreso', bolsillo_default_id: '' },
      { id: 'f', nombre: 'Freelance', tipo: 'ingreso', bolsillo_default_id: '' },
    ]
    const r = ingresoPorCategoria(
      [
        mov('2026-06-01', 'ingreso', 100, { categoria_id: 'a' }),
        mov('2026-06-02', 'ingreso', 50, { categoria_id: 'a' }),
        mov('2026-06-03', 'ingreso', 70, { categoria_id: 'f' }),
        mov('2026-06-04', 'ingreso', 5),
        mov('2026-06-05', 'egreso', 999, { categoria_id: 'a' }),
      ],
      cats,
    )
    expect(r.map((x) => [x.nombre, x.total])).toEqual([
      ['Salario Empresa A', 150],
      ['Freelance', 70],
      ['Sin categoría', 5],
    ])
  })
})
