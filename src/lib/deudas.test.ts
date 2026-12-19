import { describe, expect, it } from 'vitest'
import {
  abonoConIntereses,
  estadoDeuda,
  estadoGuardadoDeuda,
  movimientosDeDeuda,
  origenAbonoDeuda,
  planAbono,
  montoPendienteDeuda,
  patrimonioNeto,
  totalPorPagar,
} from './deudas'
import {
  calcularSaldosDesde,
  cuadreDesde,
  gastoPorBolsillo,
  gastoPorCategoria,
  ingresoPorCategoria,
  ingresoVsEgresoPorDia,
  ingresoVsEgresoPorMesRango,
  resumenCicloBolsillo,
  seriedPatrimonio,
  serieSaldoBolsillo,
  totalesPeriodo,
} from './calculos'
import { calcularAutonomia } from './autonomia'
import type { BolsilloRow, CuentaRow, DeudaRow, MovimientoRow } from '@/types/sheets'

const d = (y: number, m: number, dia: number) => new Date(y, m - 1, dia)

function deuda(extra: Partial<DeudaRow> = {}): DeudaRow {
  return {
    id: 'd1',
    acreedor: 'Carlos',
    monto: 500_000,
    fecha_deuda: '2026-05-01',
    fecha_vencimiento: '',
    monto_pagado: 0,
    estado: 'pendiente',
    tipo_registro: 'inicial',
    movimiento_id: '',
    notas: '',
    ...extra,
  }
}

function mov(tipo: MovimientoRow['tipo'], monto: number, fecha = '2026-06-10'): MovimientoRow {
  return {
    id: `${tipo}-${monto}-${fecha}`,
    fecha,
    tipo,
    monto,
    bolsillo_id: 'b1',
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
  }
}

const bolsillos: BolsilloRow[] = [
  { id: 'b1', nombre: 'Gastos', porcentaje: 100, tipo: 'gasto', color: '#f00', saldo_inicial: 1_000_000, activo: true },
]
const cuentas: CuentaRow[] = [
  { id: 'c1', nombre: 'Banco', tipo: 'banco', saldo_inicial: 1_000_000, activo: true, bolsillo_fijo_id: '' },
]

describe('montoPendienteDeuda / estadoDeuda', () => {
  it('500.000 con 120.000 pagados => pendiente 380.000 y estado parcial', () => {
    const x = deuda({ monto_pagado: 120_000 })
    expect(montoPendienteDeuda(x)).toBe(380_000)
    expect(estadoDeuda(x, d(2026, 6, 1))).toBe('parcial')
  })
  it('pendiente cuando no se ha pagado nada', () => {
    expect(estadoDeuda(deuda(), d(2026, 6, 1))).toBe('pendiente')
  })
  it('pagada cuando se pagó todo (aunque esté vencida)', () => {
    const x = deuda({ monto_pagado: 500_000, fecha_vencimiento: '2026-01-01' })
    expect(estadoDeuda(x, d(2026, 6, 1))).toBe('pagada')
    expect(montoPendienteDeuda(x)).toBe(0)
  })
  it('vencida: la fecha pasó y falta pagar (incluso con pago parcial)', () => {
    expect(estadoDeuda(deuda({ fecha_vencimiento: '2026-05-31' }), d(2026, 6, 1))).toBe('vencida')
    expect(
      estadoDeuda(deuda({ fecha_vencimiento: '2026-05-31', monto_pagado: 1 }), d(2026, 6, 1)),
    ).toBe('vencida')
  })
  it('el día de vencimiento todavía no está vencida', () => {
    expect(estadoDeuda(deuda({ fecha_vencimiento: '2026-06-01' }), d(2026, 6, 1))).toBe('pendiente')
  })
  it('un pago de más no da pendiente negativo', () => {
    expect(montoPendienteDeuda(deuda({ monto_pagado: 600_000 }))).toBe(0)
  })
})

describe('totalPorPagar', () => {
  it('suma lo pendiente de las no pagadas', () => {
    expect(
      totalPorPagar([
        deuda({ monto_pagado: 120_000 }),
        deuda({ id: 'd2', monto: 100_000 }),
        deuda({ id: 'd3', monto: 300_000, monto_pagado: 300_000 }),
      ]),
    ).toBe(480_000)
  })
  it('sin deudas es 0', () => {
    expect(totalPorPagar([])).toBe(0)
  })
})

describe('abonoConIntereses', () => {
  it('separa capital e intereses', () => {
    expect(abonoConIntereses(150_000, 30_000)).toEqual({ capital: 120_000, intereses: 30_000 })
    expect(abonoConIntereses(100_000, 0)).toEqual({ capital: 100_000, intereses: 0 })
    expect(abonoConIntereses(50_000, 50_000)).toEqual({ capital: 0, intereses: 50_000 })
  })
  it('rechaza intereses mayores al pago, negativos y no numéricos', () => {
    expect(() => abonoConIntereses(100, 101)).toThrow()
    expect(() => abonoConIntereses(100, -1)).toThrow()
    expect(() => abonoConIntereses(-100, 0)).toThrow()
    expect(() => abonoConIntereses(NaN, 0)).toThrow()
  })
})

describe('patrimonioNeto', () => {
  it('líquido + me deben − yo debo', () => {
    expect(patrimonioNeto(1_000_000, 200_000, 500_000)).toBe(700_000)
    expect(patrimonioNeto(0, 0, 300_000)).toBe(-300_000)
  })
})

describe('movimientos de deuda: saldos y cuadre', () => {
  it('deuda_recibida suma a bolsillo y cuenta; deuda_pagada resta; el cuadre se mantiene', () => {
    const s0 = calcularSaldosDesde(bolsillos, cuentas, [])
    expect(cuadreDesde(s0).cuadrado).toBe(true)

    const s1 = calcularSaldosDesde(bolsillos, cuentas, [mov('deuda_recibida', 500_000)])
    expect(s1.bolsillos.b1).toBe(1_500_000)
    expect(s1.cuentas.c1).toBe(1_500_000)
    expect(cuadreDesde(s1).cuadrado).toBe(true)

    const s2 = calcularSaldosDesde(bolsillos, cuentas, [
      mov('deuda_recibida', 500_000),
      mov('deuda_pagada', 120_000, '2026-06-20'),
    ])
    expect(s2.bolsillos.b1).toBe(1_380_000)
    expect(s2.cuentas.c1).toBe(1_380_000)
    expect(cuadreDesde(s2).cuadrado).toBe(true)
  })
  it('las series de patrimonio y de bolsillo las reflejan', () => {
    const movs = [mov('deuda_recibida', 500_000), mov('deuda_pagada', 120_000, '2026-06-20')]
    expect(seriedPatrimonio(movs, 1_000_000).map((p) => p.saldo)).toEqual([1_500_000, 1_380_000])
    expect(serieSaldoBolsillo(movs, bolsillos[0], 1_000_000).map((p) => p.saldo)).toEqual([
      1_500_000,
      1_380_000,
    ])
  })
})

describe('los movimientos de deuda no son ingreso ni gasto', () => {
  const movs = [
    mov('ingreso', 100),
    mov('egreso', 40),
    mov('deuda_recibida', 500_000),
    mov('deuda_pagada', 120_000),
  ]
  it('totalesPeriodo', () => {
    expect(totalesPeriodo(movs)).toEqual({ ingresos: 100, egresos: 40, neto: 60 })
  })
  it('gastoPorCategoria, gastoPorBolsillo e ingresoPorCategoria', () => {
    expect(gastoPorCategoria(movs, []).reduce((a, c) => a + c.total, 0)).toBe(40)
    expect(gastoPorBolsillo(movs, bolsillos).reduce((a, c) => a + c.total, 0)).toBe(40)
    expect(ingresoPorCategoria(movs, []).reduce((a, c) => a + c.total, 0)).toBe(100)
  })
  it('series de ingreso vs egreso por mes y por día', () => {
    const mes = ingresoVsEgresoPorMesRango(movs, '2026-06-01', '2026-06-30')
    expect([mes[0].ingresos, mes[0].egresos]).toEqual([100, 40])
    const dia = ingresoVsEgresoPorDia(movs, '2026-06-10', '2026-06-10')
    expect([dia[0].ingresos, dia[0].egresos]).toEqual([100, 40])
  })
  it('resumen del ciclo del bolsillo (ritmo de gasto)', () => {
    expect(resumenCicloBolsillo(movs, 'b1', '2026-06-01', '2026-06-30')).toEqual({
      ingresado: 100,
      gastado: 40,
    })
  })
  it('el promedio de gasto de la autonomía', () => {
    const saldos = calcularSaldosDesde(bolsillos, cuentas, movs)
    const a = calcularAutonomia({
      movimientos: movs,
      cuentas,
      bolsillos,
      saldos,
      reservas: {},
      gastosFijos: [],
      hoy: d(2026, 6, 10),
    })
    // un solo día de datos: 40 de egreso => 40 × 30 al mes
    expect(a.gastoMensualPromedio).toBe(40 * 30)
  })
})

describe('planAbono', () => {
  it('abono de 100.000 con 20.000 de intereses: la deuda baja 80.000', () => {
    const r = planAbono(deuda({ monto_pagado: 0 }), 100_000, 20_000)
    expect(r).toEqual({
      capital: 80_000,
      intereses: 20_000,
      nuevoPagado: 80_000,
      nuevoEstado: 'parcial',
    })
  })
  it('pagar lo que falta deja la deuda pagada', () => {
    const r = planAbono(deuda({ monto_pagado: 120_000 }), 380_000, 0)
    expect(r.nuevoPagado).toBe(500_000)
    expect(r.nuevoEstado).toBe('pagada')
  })
  it('capital + intereses puede superar lo pendiente; el capital no', () => {
    expect(planAbono(deuda({ monto_pagado: 120_000 }), 400_000, 20_000).capital).toBe(380_000)
    expect(() => planAbono(deuda({ monto_pagado: 120_000 }), 400_001, 20_000)).toThrow()
  })
  it('rechaza abonos sin capital, intereses mayores al pago y negativos', () => {
    expect(() => planAbono(deuda(), 20_000, 20_000)).toThrow()
    expect(() => planAbono(deuda(), 100, 200)).toThrow()
    expect(() => planAbono(deuda(), 100, -1)).toThrow()
    expect(() => planAbono(deuda(), 0, 0)).toThrow()
  })
})

describe('estadoGuardadoDeuda y movimientos enlazados', () => {
  it('estado a guardar', () => {
    expect(estadoGuardadoDeuda(0, 100)).toBe('pendiente')
    expect(estadoGuardadoDeuda(50, 100)).toBe('parcial')
    expect(estadoGuardadoDeuda(100, 100)).toBe('pagada')
  })
  it('encuentra el movimiento recibido y los abonos (capital e intereses) de la deuda', () => {
    const recibido = { ...mov('deuda_recibida', 300_000), id: 'rec' }
    const abono = { ...mov('deuda_pagada', 80_000), id: 'a1', origen: origenAbonoDeuda('d1') }
    const interes = { ...mov('egreso', 20_000), id: 'a2', origen: origenAbonoDeuda('d1') }
    const otra = { ...mov('deuda_pagada', 5), id: 'x', origen: origenAbonoDeuda('otra') }
    const ajeno = { ...mov('egreso', 7), id: 'y' }
    const r = movimientosDeDeuda({ id: 'd1', movimiento_id: 'rec' }, [recibido, abono, interes, otra, ajeno])
    expect(r.map((m) => m.id).sort()).toEqual(['a1', 'a2', 'rec'])
    // deuda inicial: sin movimiento recibido
    expect(movimientosDeDeuda({ id: 'd1', movimiento_id: '' }, [recibido, abono]).map((m) => m.id)).toEqual(['a1'])
  })
  it('revertir todo deja los saldos en el punto de partida', () => {
    const movs = [
      { ...mov('deuda_recibida', 300_000), id: 'rec' },
      { ...mov('deuda_pagada', 80_000), id: 'a1', origen: origenAbonoDeuda('d1') },
      { ...mov('egreso', 20_000), id: 'a2', origen: origenAbonoDeuda('d1') },
    ]
    const enlazados = new Set(movimientosDeDeuda({ id: 'd1', movimiento_id: 'rec' }, movs).map((m) => m.id))
    const s = calcularSaldosDesde(bolsillos, cuentas, movs.filter((m) => !enlazados.has(m.id)))
    expect(s.bolsillos.b1).toBe(1_000_000)
    expect(s.cuentas.c1).toBe(1_000_000)
    expect(cuadreDesde(s).cuadrado).toBe(true)
  })
})
