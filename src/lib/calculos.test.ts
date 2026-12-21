/**
 * Pruebas de caracterización (E-10): fijan el comportamiento ACTUAL del motor
 * financiero antes de tocarlo. Los errores conocidos (E-07) van en su propio
 * bloque, documentando la salida actual equivocada, para que el arreglo los
 * cambie a conciencia.
 */
import { describe, expect, it } from 'vitest'
import {
  aporteSugerido,
  calcularProximoPago,
  calcularReparto,
  cicloActual,
  diasQuincenales,
  estadoGastoFijo,
  estadoMeta,
  estadoPrestamo,
  reservasPorBolsillo,
  ritmoGastoCiclo,
} from './calculos'
import { ocurrenciaAnterior } from './enlaces'
import type {
  BolsilloRow,
  ConfigRow,
  GastoFijoRow,
  MetaRow,
  MovimientoRow,
  PrestamoRow,
} from '@/types/sheets'

const d = (a: number, m: number, dia: number) => new Date(a, m - 1, dia)
const cfg = (pares: Record<string, string>): ConfigRow[] =>
  Object.entries(pares).map(([clave, valor]) => ({ clave, valor }))
const MENSUAL = cfg({ ciclo: 'mensual' })

function bolsillo(p: Partial<BolsilloRow> & { id: string }): BolsilloRow {
  return { nombre: p.id, porcentaje: 0, tipo: 'acumula', color: '#000', saldo_inicial: 0, activo: true, ...p }
}
function fijo(p: Partial<GastoFijoRow>): GastoFijoRow {
  return {
    id: 'g', nombre: 'g', monto: 100, frecuencia: 'mensual', dia: 1, bolsillo_id: 'b',
    categoria_id: '', activo: true, proximo_pago: '', ultimo_pago: '', ...p,
  }
}
function mov(p: Partial<MovimientoRow>): MovimientoRow {
  return {
    id: 'm', fecha: '2026-01-01', tipo: 'egreso', monto: 0, bolsillo_id: '', bolsillo_destino_id: '',
    cuenta_id: '', cuenta_destino_id: '', categoria_id: '', descripcion: '', gasto_fijo_id: '',
    origen: 'manual', conciliado: false, grupo_id: '', es_quincena: false, ...p,
  }
}
function meta(p: Partial<MetaRow>): MetaRow {
  return {
    id: 'meta', nombre: 'Meta', monto_objetivo: 1000, fecha_objetivo: '', bolsillo_id: 'bm',
    bolsillo_origen_default_id: '', estado: 'activa', notas: '', ...p,
  }
}
function prestamo(p: Partial<PrestamoRow>): PrestamoRow {
  return {
    id: 'p', persona: 'Ana', monto: 1000, fecha_prestamo: '2026-01-01', fecha_esperada: '',
    monto_pagado: 0, estado: 'pendiente', tipo_registro: 'en_app', movimiento_id: '', notas: '', ...p,
  }
}
const saldosCon = (bm: number) => ({ bolsillos: { bm }, cuentas: {} })

// ---------------------------------------------------------------------------

describe('calcularReparto', () => {
  it('reparte por porcentaje y suma exactamente el monto', () => {
    const b = [
      bolsillo({ id: 'g', tipo: 'gasto', porcentaje: 70 }),
      bolsillo({ id: 'a', porcentaje: 20 }),
      bolsillo({ id: 'c', porcentaje: 10 }),
    ]
    expect(calcularReparto(1000, b)).toEqual({ g: 700, a: 200, c: 100 })
  })
  it('redondea cada parte al peso y la diferencia va al bolsillo de gasto', () => {
    const b = [
      bolsillo({ id: 'a', porcentaje: 33 }),
      bolsillo({ id: 'g', tipo: 'gasto', porcentaje: 34 }),
      bolsillo({ id: 'c', porcentaje: 33 }),
    ]
    // 33,33 → 33 ; 34 → 34 ; 33,33 → 33 ; diferencia 0
    expect(calcularReparto(100, b)).toEqual({ a: 33, g: 34, c: 33 })
    // 3,3 → 3 ; 3,4 → 3 ; 3,3 → 3 ; diferencia 1 → gasto
    expect(calcularReparto(10, b)).toEqual({ a: 3, g: 4, c: 3 })
    // 1,65 → 2 ; 1,7 → 2 ; 1,65 → 2 ; diferencia −1 → gasto
    expect(calcularReparto(5, b)).toEqual({ a: 2, g: 1, c: 2 })
  })
  it('porcentajes que no suman 100: la diferencia completa va al bolsillo de gasto', () => {
    const b = [bolsillo({ id: 'g', tipo: 'gasto', porcentaje: 50 }), bolsillo({ id: 'a', porcentaje: 30 })]
    expect(calcularReparto(1000, b)).toEqual({ g: 700, a: 300 })
    const mas = [bolsillo({ id: 'g', tipo: 'gasto', porcentaje: 80 }), bolsillo({ id: 'a', porcentaje: 40 })]
    expect(calcularReparto(1000, mas)).toEqual({ g: 600, a: 400 })
  })
  it('sin bolsillo de gasto: usa "Gastos generales" por nombre, si no el último activo', () => {
    const conNombre = [
      bolsillo({ id: 'gg', nombre: 'Gastos  Generales', porcentaje: 50 }),
      bolsillo({ id: 'a', porcentaje: 30 }),
    ]
    expect(calcularReparto(1000, conNombre)).toEqual({ gg: 700, a: 300 })
    const sinNombre = [bolsillo({ id: 'a', porcentaje: 50 }), bolsillo({ id: 'z', porcentaje: 30 })]
    expect(calcularReparto(1000, sinNombre)).toEqual({ a: 500, z: 500 })
  })
  it('excluye bolsillos meta e inactivos (no aparecen en el resultado)', () => {
    const b = [
      bolsillo({ id: 'g', tipo: 'gasto', porcentaje: 60 }),
      bolsillo({ id: 'm', tipo: 'meta', porcentaje: 30 }),
      bolsillo({ id: 'x', porcentaje: 40, activo: false }),
    ]
    expect(calcularReparto(1000, b)).toEqual({ g: 1000 })
  })
  it('sin bolsillos activos devuelve {}; monto 0 da ceros', () => {
    expect(calcularReparto(1000, [bolsillo({ id: 'x', activo: false, porcentaje: 100 })])).toEqual({})
    expect(calcularReparto(0, [bolsillo({ id: 'g', tipo: 'gasto', porcentaje: 100 })])).toEqual({ g: 0 })
  })
  it('porcentaje no numérico cuenta como 0', () => {
    const b = [bolsillo({ id: 'g', tipo: 'gasto', porcentaje: 100 }), bolsillo({ id: 'a', porcentaje: NaN })]
    expect(calcularReparto(500, b)).toEqual({ g: 500, a: 0 })
  })
})

// ---------------------------------------------------------------------------

describe('calcularProximoPago', () => {
  describe('mensual', () => {
    it('el día de este mes si no ha pasado (incluye hoy)', () => {
      expect(calcularProximoPago('mensual', 10, d(2026, 3, 5))).toBe('2026-03-10')
      expect(calcularProximoPago('mensual', 10, d(2026, 3, 10))).toBe('2026-03-10')
    })
    it('si ya pasó, el del mes siguiente (con cambio de año)', () => {
      expect(calcularProximoPago('mensual', 10, d(2026, 3, 11))).toBe('2026-04-10')
      expect(calcularProximoPago('mensual', 10, d(2026, 12, 11))).toBe('2027-01-10')
    })
    it('día 31 en meses de 30 días y en febrero (normal y bisiesto)', () => {
      expect(calcularProximoPago('mensual', 31, d(2026, 4, 1))).toBe('2026-04-30')
      expect(calcularProximoPago('mensual', 31, d(2026, 2, 1))).toBe('2026-02-28')
      expect(calcularProximoPago('mensual', 31, d(2028, 2, 1))).toBe('2028-02-29')
      expect(calcularProximoPago('mensual', 30, d(2026, 2, 28))).toBe('2026-02-28')
      expect(calcularProximoPago('mensual', 31, d(2026, 1, 31))).toBe('2026-01-31')
    })
    it('el día acotado de este mes ya pasó → mes siguiente con su propio acotado', () => {
      expect(calcularProximoPago('mensual', 31, d(2026, 1, 31))).toBe('2026-01-31')
      // 1 de feb: el 28 de feb aún no pasa
      expect(calcularProximoPago('mensual', 31, d(2026, 2, 28))).toBe('2026-02-28')
      expect(calcularProximoPago('mensual', 29, d(2026, 3, 30))).toBe('2026-04-29')
    })
    it('frecuencia desconocida se trata como mensual; día < 1 se acota a 1', () => {
      expect(calcularProximoPago('raro', 15, d(2026, 3, 20))).toBe('2026-04-15')
      expect(calcularProximoPago('mensual', 0, d(2026, 3, 1))).toBe('2026-03-01')
    })
  })

  describe('quincenal (día <= 15)', () => {
    it('día y día+15', () => {
      expect(calcularProximoPago('quincenal', 5, d(2026, 3, 1))).toBe('2026-03-05')
      expect(calcularProximoPago('quincenal', 5, d(2026, 3, 5))).toBe('2026-03-05')
      expect(calcularProximoPago('quincenal', 5, d(2026, 3, 6))).toBe('2026-03-20')
      expect(calcularProximoPago('quincenal', 5, d(2026, 3, 21))).toBe('2026-04-05')
    })
    it('día 15 → 15 y 30, acotado en febrero', () => {
      expect(calcularProximoPago('quincenal', 15, d(2026, 4, 16))).toBe('2026-04-30')
      expect(calcularProximoPago('quincenal', 15, d(2026, 2, 16))).toBe('2026-02-28')
      expect(calcularProximoPago('quincenal', 15, d(2028, 2, 16))).toBe('2028-02-29')
    })
    it('día 1 → 1 y 16; fin de diciembre pasa a enero', () => {
      expect(calcularProximoPago('quincenal', 1, d(2026, 12, 17))).toBe('2027-01-01')
    })
  })

  describe('semanal', () => {
    it('dia = día de la semana (0 domingo); incluye hoy', () => {
      // 2026-03-04 es miércoles (3)
      expect(calcularProximoPago('semanal', 3, d(2026, 3, 4))).toBe('2026-03-04')
      expect(calcularProximoPago('semanal', 5, d(2026, 3, 4))).toBe('2026-03-06')
      expect(calcularProximoPago('semanal', 1, d(2026, 3, 4))).toBe('2026-03-09')
    })
    it('valores fuera de 0–6 se toman módulo 7', () => {
      expect(calcularProximoPago('semanal', 10, d(2026, 3, 4))).toBe('2026-03-04')
      expect(calcularProximoPago('semanal', -1, d(2026, 3, 4))).toBe('2026-03-07')
    })
  })

  describe('anual', () => {
    it('anclado al mes de la fecha base; si ya pasó, el año siguiente', () => {
      expect(calcularProximoPago('anual', 20, d(2026, 5, 10))).toBe('2026-05-20')
      expect(calcularProximoPago('anual', 20, d(2026, 5, 20))).toBe('2026-05-20')
      expect(calcularProximoPago('anual', 20, d(2026, 5, 21))).toBe('2027-05-20')
    })
    it('29 de febrero en año no bisiesto se acota al 28', () => {
      expect(calcularProximoPago('anual', 29, d(2027, 2, 1))).toBe('2027-02-28')
      expect(calcularProximoPago('anual', 29, d(2028, 2, 1))).toBe('2028-02-29')
    })
  })

  it('ignora la hora de la fecha base', () => {
    expect(calcularProximoPago('mensual', 10, new Date(2026, 2, 10, 23, 59))).toBe('2026-03-10')
  })
})

describe('estadoGastoFijo', () => {
  const hoy = d(2026, 3, 10)
  it('usa proximo_pago guardado (recortado a yyyy-mm-dd) y clasifica', () => {
    expect(estadoGastoFijo(fijo({ proximo_pago: '2026-03-09' }), hoy)).toEqual({ proximoPago: '2026-03-09', diasRestantes: -1, estado: 'vencido' })
    expect(estadoGastoFijo(fijo({ proximo_pago: '2026-03-10T00:00:00' }), hoy)).toEqual({ proximoPago: '2026-03-10', diasRestantes: 0, estado: 'vence_hoy' })
    expect(estadoGastoFijo(fijo({ proximo_pago: '2026-03-17' }), hoy).estado).toBe('proximo')
    expect(estadoGastoFijo(fijo({ proximo_pago: '2026-03-18' }), hoy)).toEqual({ proximoPago: '2026-03-18', diasRestantes: 8, estado: 'futuro' })
  })
  it('sin proximo_pago lo calcula desde hoy, para cada frecuencia', () => {
    expect(estadoGastoFijo(fijo({ frecuencia: 'mensual', dia: 10 }), hoy).estado).toBe('vence_hoy')
    expect(estadoGastoFijo(fijo({ frecuencia: 'mensual', dia: 9 }), hoy).proximoPago).toBe('2026-04-09')
    expect(estadoGastoFijo(fijo({ frecuencia: 'quincenal', dia: 1 }), hoy).proximoPago).toBe('2026-03-16')
    expect(estadoGastoFijo(fijo({ frecuencia: 'semanal', dia: 3 }), hoy).proximoPago).toBe('2026-03-11')
    expect(estadoGastoFijo(fijo({ frecuencia: 'anual', dia: 12 }), hoy)).toEqual({ proximoPago: '2026-03-12', diasRestantes: 2, estado: 'proximo' })
  })
  it('proximo_pago solo con espacios se ignora; día 0 o inválido usa 1', () => {
    expect(estadoGastoFijo(fijo({ proximo_pago: '  ', dia: 0 }), hoy).proximoPago).toBe('2026-04-01')
    expect(estadoGastoFijo(fijo({ dia: NaN }), hoy).proximoPago).toBe('2026-04-01')
  })
  it('límite de "hoy": la hora del día no cambia el estado', () => {
    expect(estadoGastoFijo(fijo({ proximo_pago: '2026-03-10' }), new Date(2026, 2, 10, 23, 59)).estado).toBe('vence_hoy')
  })
})

// ---------------------------------------------------------------------------

describe('reservasPorBolsillo', () => {
  // Sin ingresos ancla y ciclo mensual sin día de pago: el ciclo es el mes calendario.
  const hoy = d(2026, 3, 10)
  it('horizonte = fin del ciclo actual (mes calendario aquí)', () => {
    expect(cicloActual([], hoy, [], MENSUAL)).toMatchObject({ inicio: '2026-03-01', fin: '2026-03-31' })
  })
  it('reserva lo vencido y lo que cae dentro del ciclo; no lo posterior', () => {
    const g = [
      fijo({ id: '1', bolsillo_id: 'a', monto: 100, proximo_pago: '2026-02-20' }),
      fijo({ id: '2', bolsillo_id: 'a', monto: 50, proximo_pago: '2026-03-31' }),
      fijo({ id: '3', bolsillo_id: 'b', monto: 70, proximo_pago: '2026-04-01' }),
    ]
    expect(reservasPorBolsillo(g, hoy, [], [], MENSUAL)).toEqual({ a: 150 })
  })
  it('ignora inactivos y los que no tienen bolsillo', () => {
    const g = [
      fijo({ id: '1', bolsillo_id: 'a', monto: 100, proximo_pago: '2026-03-15', activo: false }),
      fijo({ id: '2', bolsillo_id: '', monto: 100, proximo_pago: '2026-03-15' }),
      fijo({ id: '3', bolsillo_id: 'c', monto: 5, proximo_pago: '2026-03-15' }),
    ]
    expect(reservasPorBolsillo(g, hoy, [], [], MENSUAL)).toEqual({ c: 5 })
  })
  it('sin proximo_pago lo calcula desde hoy', () => {
    const g = [
      fijo({ id: '1', bolsillo_id: 'a', monto: 10, dia: 20 }), // 2026-03-20: dentro
      fijo({ id: '2', bolsillo_id: 'a', monto: 99, dia: 5 }), // 2026-04-05: fuera
    ]
    expect(reservasPorBolsillo(g, hoy, [], [], MENSUAL)).toEqual({ a: 10 })
  })
  it('el horizonte sigue al ciclo anclado al ingreso de pago', () => {
    const movs = [mov({ id: 'q', tipo: 'ingreso', fecha: '2026-03-05', monto: 1000, es_quincena: true })]
    const fin = cicloActual(movs, hoy, [], MENSUAL).fin
    const g = [fijo({ id: '1', bolsillo_id: 'a', monto: 1, proximo_pago: fin }), fijo({ id: '2', bolsillo_id: 'a', monto: 2, proximo_pago: '2026-04-30' })]
    expect(fin).toBe('2026-04-04')
    expect(reservasPorBolsillo(g, hoy, movs, [], MENSUAL)).toEqual({ a: 1 })
  })
})

// ---------------------------------------------------------------------------

describe('metas: aporteSugerido y estadoMeta', () => {
  const hoy = d(2026, 3, 1)
  it('sin fecha: aporte = faltante completo', () => {
    expect(aporteSugerido(meta({}), saldosCon(300), hoy, MENSUAL)).toEqual({ aporte: 700, periodosRestantes: null, diasRestantes: null })
  })
  it('con fecha: faltante entre periodos (redondeo hacia arriba), mínimo 1', () => {
    // 2026-03-01 → 2026-05-30 = 90 días; mensual = 30 días → 3 periodos
    expect(aporteSugerido(meta({ fecha_objetivo: '2026-05-30' }), saldosCon(0), hoy, MENSUAL)).toEqual({ aporte: 334, periodosRestantes: 3, diasRestantes: 90 })
    // semanal: 90 / 7 → 13 periodos
    expect(aporteSugerido(meta({ fecha_objetivo: '2026-05-30' }), saldosCon(0), hoy, cfg({ ciclo: 'semanal' })).periodosRestantes).toBe(13)
    // fecha pasada → 1 periodo
    expect(aporteSugerido(meta({ fecha_objetivo: '2026-02-01' }), saldosCon(0), hoy, MENSUAL)).toEqual({ aporte: 1000, periodosRestantes: 1, diasRestantes: -28 })
  })
  it('ya cumplida: aporte 0', () => {
    expect(aporteSugerido(meta({ fecha_objetivo: '2026-05-30' }), saldosCon(1500), hoy, MENSUAL).aporte).toBe(0)
  })
  it('estadoMeta: cumplida, sin_fecha, atrasada (pasada o < 7 días) y en_camino', () => {
    expect(estadoMeta(meta({ fecha_objetivo: '2026-01-01' }), saldosCon(1000), hoy)).toBe('cumplida')
    expect(estadoMeta(meta({}), saldosCon(10), hoy)).toBe('sin_fecha')
    expect(estadoMeta(meta({ fecha_objetivo: '2026-02-28' }), saldosCon(10), hoy)).toBe('atrasada')
    expect(estadoMeta(meta({ fecha_objetivo: '2026-03-07' }), saldosCon(10), hoy)).toBe('atrasada')
    expect(estadoMeta(meta({ fecha_objetivo: '2026-03-08' }), saldosCon(10), hoy)).toBe('en_camino')
  })
  it('objetivo 0 nunca está cumplida', () => {
    expect(estadoMeta(meta({ monto_objetivo: 0 }), saldosCon(10), hoy)).toBe('sin_fecha')
  })
})

describe('estadoPrestamo', () => {
  const hoy = d(2026, 3, 10)
  it('pagado, vencido, parcial y pendiente', () => {
    expect(estadoPrestamo(prestamo({ monto_pagado: 1000 }), hoy)).toBe('pagado')
    expect(estadoPrestamo(prestamo({ monto_pagado: 1200 }), hoy)).toBe('pagado')
    expect(estadoPrestamo(prestamo({ fecha_esperada: '2026-03-09', monto_pagado: 500 }), hoy)).toBe('vencido')
    expect(estadoPrestamo(prestamo({ fecha_esperada: '2026-03-10', monto_pagado: 500 }), hoy)).toBe('parcial')
    expect(estadoPrestamo(prestamo({}), hoy)).toBe('pendiente')
  })
  it('monto 0 no cuenta como pagado', () => {
    expect(estadoPrestamo(prestamo({ monto: 0 }), hoy)).toBe('pendiente')
  })
})

// ---------------------------------------------------------------------------

describe('ritmoGastoCiclo', () => {
  const b = [bolsillo({ id: 'g', tipo: 'gasto', porcentaje: 100 }), bolsillo({ id: 'a', porcentaje: 0 })]
  const hoy = d(2026, 3, 10)
  it('suma ingresos y egresos del bolsillo de gasto en el ciclo, y proyecta', () => {
    const movs = [
      mov({ id: '1', fecha: '2026-03-02', tipo: 'egreso', monto: 100, bolsillo_id: 'g' }),
      mov({ id: '2', fecha: '2026-03-10', tipo: 'egreso', monto: 200, bolsillo_id: 'g' }),
      mov({ id: '3', fecha: '2026-03-05', tipo: 'ingreso', monto: 1000, bolsillo_id: 'g' }),
      mov({ id: '4', fecha: '2026-03-11', tipo: 'egreso', monto: 999, bolsillo_id: 'g' }), // después de hoy
      mov({ id: '5', fecha: '2026-02-28', tipo: 'egreso', monto: 999, bolsillo_id: 'g' }), // antes del ciclo
      mov({ id: '6', fecha: '2026-03-03', tipo: 'egreso', monto: 999, bolsillo_id: 'a' }), // otro bolsillo
      mov({ id: '7', fecha: '2026-03-03', tipo: 'transferencia_bolsillo', monto: 999, bolsillo_id: 'g' }),
    ]
    expect(ritmoGastoCiclo(movs, b, hoy, [], MENSUAL)).toEqual({
      gastado: 300,
      diasTranscurridos: 10,
      diasTotales: 31,
      proyeccionFinCiclo: 930,
      ingresadoCiclo: 1000,
    })
  })
  it('sin bolsillo de gasto: ceros con los días totales del ciclo', () => {
    expect(ritmoGastoCiclo([], [bolsillo({ id: 'a' })], hoy, [], MENSUAL)).toEqual({
      gastado: 0, diasTranscurridos: 0, diasTotales: 31, proyeccionFinCiclo: 0, ingresadoCiclo: 0,
    })
  })
  it('usa el primer bolsillo de gasto aunque esté inactivo', () => {
    const inactivo = [bolsillo({ id: 'x', tipo: 'gasto', activo: false }), bolsillo({ id: 'g', tipo: 'gasto' })]
    const movs = [mov({ fecha: '2026-03-02', tipo: 'egreso', monto: 50, bolsillo_id: 'x' })]
    expect(ritmoGastoCiclo(movs, inactivo, hoy, [], MENSUAL).gastado).toBe(50)
  })
})

// ---------------------------------------------------------------------------
// E-07 (corregido): quincenal con día > 15
// Antes: día 20 daba 20 y fin de mes (2026-03-21 → 2026-03-31). Ahora: 5 y 20.
// ---------------------------------------------------------------------------

describe('E-07 corregido: quincenal con día > 15 usa (día − 15, día)', () => {
  it('día 20 da 5 y 20 (antes: 20 y fin de mes)', () => {
    expect(calcularProximoPago('quincenal', 20, d(2026, 3, 1))).toBe('2026-03-05')
    expect(calcularProximoPago('quincenal', 20, d(2026, 3, 6))).toBe('2026-03-20')
    expect(calcularProximoPago('quincenal', 20, d(2026, 3, 21))).toBe('2026-04-05')
  })
  it('diasQuincenales en los bordes', () => {
    expect(diasQuincenales(1)).toEqual([1, 16])
    expect(diasQuincenales(15)).toEqual([15, 30])
    expect(diasQuincenales(16)).toEqual([1, 16])
    expect(diasQuincenales(20)).toEqual([5, 20])
    expect(diasQuincenales(30)).toEqual([15, 30])
    expect(diasQuincenales(31)).toEqual([16, 31])
    expect(diasQuincenales(0)).toEqual([1, 16])
    expect(diasQuincenales(45)).toEqual([16, 31])
  })
  it('día 1 y 15 no cambian', () => {
    expect(calcularProximoPago('quincenal', 1, d(2026, 3, 2))).toBe('2026-03-16')
    expect(calcularProximoPago('quincenal', 15, d(2026, 3, 16))).toBe('2026-03-30')
  })
  it('día 16: 1 y 16', () => {
    expect(calcularProximoPago('quincenal', 16, d(2026, 3, 2))).toBe('2026-03-16')
    expect(calcularProximoPago('quincenal', 16, d(2026, 3, 17))).toBe('2026-04-01')
  })
  it('día 30: 15 y 30; en febrero el 30 se acota al 28/29', () => {
    expect(calcularProximoPago('quincenal', 30, d(2026, 4, 16))).toBe('2026-04-30')
    expect(calcularProximoPago('quincenal', 30, d(2026, 2, 16))).toBe('2026-02-28')
    expect(calcularProximoPago('quincenal', 30, d(2028, 2, 16))).toBe('2028-02-29')
    expect(calcularProximoPago('quincenal', 30, d(2026, 3, 1))).toBe('2026-03-15')
  })
  it('día 31: 16 y 31; en meses de 30 días el 31 se acota al 30', () => {
    expect(calcularProximoPago('quincenal', 31, d(2026, 4, 1))).toBe('2026-04-16')
    expect(calcularProximoPago('quincenal', 31, d(2026, 4, 17))).toBe('2026-04-30')
    expect(calcularProximoPago('quincenal', 31, d(2026, 2, 17))).toBe('2026-02-28')
    expect(calcularProximoPago('quincenal', 31, d(2026, 12, 31))).toBe('2026-12-31')
    expect(calcularProximoPago('quincenal', 31, d(2027, 1, 1))).toBe('2027-01-16')
  })
  it('la ocurrencia anterior (borrar el pago de un fijo) sigue las mismas fechas', () => {
    expect(ocurrenciaAnterior('quincenal', 20, '2026-03-20')).toBe('2026-03-05')
    expect(ocurrenciaAnterior('quincenal', 20, '2026-03-05')).toBe('2026-02-20')
    expect(ocurrenciaAnterior('quincenal', 31, '2026-03-16')).toBe('2026-02-28')
  })
  it('estadoGastoFijo y reservas usan la regla nueva cuando no hay proximo_pago', () => {
    expect(estadoGastoFijo(fijo({ frecuencia: 'quincenal', dia: 25 }), d(2026, 3, 1)).proximoPago).toBe('2026-03-10')
  })
})
