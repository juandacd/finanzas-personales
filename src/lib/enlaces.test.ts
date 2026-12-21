import { describe, expect, it } from 'vitest'
import { calcularProximoPago } from './calculos'
import {
  movimientoEnlazado,
  ocurrenciaAnterior,
  planBorrarPagoFijo,
} from './enlaces'
import type { GastoFijoRow, MovimientoRow } from '@/types/sheets'

const base = { tipo: 'egreso' as const, gasto_fijo_id: '', origen: 'manual' }

describe('movimientoEnlazado', () => {
  it('un gasto o ingreso normal no está enlazado', () => {
    expect(movimientoEnlazado(base).enlazado).toBe(false)
    expect(movimientoEnlazado({ ...base, tipo: 'ingreso' }).enlazado).toBe(false)
    expect(movimientoEnlazado({ ...base, tipo: 'transferencia_cuenta' }).enlazado).toBe(false)
    expect(movimientoEnlazado({ ...base, tipo: 'ajuste' }).enlazado).toBe(false)
  })

  it('deuda_* y origen abono_deuda: apuntan a /deudas', () => {
    for (const tipo of ['deuda_recibida', 'deuda_pagada'] as const) {
      const r = movimientoEnlazado({ ...base, tipo })
      expect(r).toMatchObject({ enlazado: true, destino: '/deudas' })
      expect(r.motivo).toBeTruthy()
    }
    // Intereses de un abono: egreso normal con origen enlazado a la deuda.
    expect(movimientoEnlazado({ ...base, origen: 'abono_deuda:abc' })).toMatchObject({
      enlazado: true,
      destino: '/deudas',
    })
  })

  it('prestamo_* apunta a /prestamos', () => {
    for (const tipo of ['prestamo_otorgado', 'prestamo_devuelto'] as const) {
      expect(movimientoEnlazado({ ...base, tipo })).toMatchObject({
        enlazado: true,
        destino: '/prestamos',
      })
    }
  })

  it('inversion_* apunta a /inversiones', () => {
    for (const tipo of ['inversion_realizada', 'inversion_retorno'] as const) {
      expect(movimientoEnlazado({ ...base, tipo })).toMatchObject({
        enlazado: true,
        destino: '/inversiones',
      })
    }
  })

  it('un egreso con gasto_fijo_id apunta a /fijos', () => {
    expect(movimientoEnlazado({ ...base, gasto_fijo_id: 'gf1' })).toMatchObject({
      enlazado: true,
      destino: '/fijos',
    })
  })

  it('un ingreso repartido (grupo_id) no está enlazado: se puede editar', () => {
    const m = { ...base, tipo: 'ingreso' as const, origen: 'complemento_pago' }
    expect(movimientoEnlazado(m).enlazado).toBe(false)
  })
})

// --- Borrar el pago de un gasto fijo ---------------------------------------

function gf(parcial: Partial<GastoFijoRow>): GastoFijoRow {
  return {
    id: 'gf1',
    nombre: 'Arriendo',
    monto: 1000,
    frecuencia: 'mensual',
    dia: 5,
    bolsillo_id: 'b1',
    categoria_id: '',
    activo: true,
    proximo_pago: '',
    ultimo_pago: '',
    ...parcial,
  }
}

function pagoMov(id: string, fecha: string): Pick<MovimientoRow, 'id' | 'fecha' | 'gasto_fijo_id'> {
  return { id, fecha, gasto_fijo_id: 'gf1' }
}

/** Mismo cálculo que RegistrarPago en Fijos.tsx (avance del gasto al pagar). */
function avanzar(g: GastoFijoRow, fecha: string): GastoFijoRow {
  const proximoActual = g.proximo_pago?.slice(0, 10) || fecha
  const baseAvance = fecha > proximoActual ? fecha : proximoActual
  const [y, m, d] = baseAvance.split('-').map(Number)
  const sig = new Date(y, m - 1, d + 1)
  return {
    ...g,
    ultimo_pago: fecha,
    proximo_pago: calcularProximoPago(g.frecuencia, Number(g.dia) || 1, sig),
  }
}

describe('ocurrenciaAnterior', () => {
  it('mensual, quincenal, semanal y anual', () => {
    expect(ocurrenciaAnterior('mensual', 5, '2026-07-05')).toBe('2026-06-05')
    expect(ocurrenciaAnterior('mensual', 31, '2026-03-31')).toBe('2026-02-28')
    expect(ocurrenciaAnterior('quincenal', 1, '2026-06-16')).toBe('2026-06-01')
    expect(ocurrenciaAnterior('quincenal', 1, '2026-07-01')).toBe('2026-06-16')
    // 2026-06-08 es lunes (día 1)
    expect(ocurrenciaAnterior('semanal', 1, '2026-06-15')).toBe('2026-06-08')
    expect(ocurrenciaAnterior('anual', 15, '2027-03-15')).toBe('2026-03-15')
  })
})

describe('planBorrarPagoFijo', () => {
  it('sin gasto fijo (ya borrado) se borra el movimiento sin más', () => {
    expect(planBorrarPagoFijo(undefined, pagoMov('p1', '2026-06-05'), [])).toEqual({
      accion: 'borrar_solo',
    })
  })

  it('pago puntual: restaura el vencimiento cubierto y deja ultimo_pago vacío', () => {
    const antes = gf({ proximo_pago: '2026-06-05' })
    const despues = avanzar(antes, '2026-06-05')
    expect(despues.proximo_pago).toBe('2026-07-05')
    const plan = planBorrarPagoFijo(despues, pagoMov('p1', '2026-06-05'), [
      pagoMov('p1', '2026-06-05'),
    ])
    expect(plan).toEqual({ accion: 'restaurar', ultimo_pago: '', proximo_pago: '2026-06-05' })
  })

  it('pago anticipado: restaura el vencimiento original', () => {
    const antes = gf({ proximo_pago: '2026-06-05' })
    const despues = avanzar(antes, '2026-06-01')
    const plan = planBorrarPagoFijo(despues, pagoMov('p2', '2026-06-01'), [
      pagoMov('p2', '2026-06-01'),
    ])
    expect(plan).toEqual({ accion: 'restaurar', ultimo_pago: '', proximo_pago: '2026-06-05' })
  })

  it('con pagos previos, ultimo_pago vuelve a la fecha del pago anterior', () => {
    const g1 = avanzar(gf({ proximo_pago: '2026-05-05' }), '2026-05-05')
    const g2 = avanzar(g1, '2026-06-04')
    expect(g2.proximo_pago).toBe('2026-07-05')
    const plan = planBorrarPagoFijo(g2, pagoMov('b', '2026-06-04'), [
      pagoMov('a', '2026-05-05'),
      pagoMov('b', '2026-06-04'),
    ])
    expect(plan).toEqual({
      accion: 'restaurar',
      ultimo_pago: '2026-05-05',
      proximo_pago: '2026-06-05',
    })
  })

  it('ida y vuelta para todas las frecuencias (pago puntual y anticipado)', () => {
    const casos: [GastoFijoRow, string][] = [
      [gf({ frecuencia: 'mensual', dia: 31, proximo_pago: '2026-02-28' }), '2026-02-28'],
      [gf({ frecuencia: 'quincenal', dia: 1, proximo_pago: '2026-06-16' }), '2026-06-14'],
      [gf({ frecuencia: 'semanal', dia: 1, proximo_pago: '2026-06-08' }), '2026-06-08'],
      [gf({ frecuencia: 'anual', dia: 15, proximo_pago: '2026-03-15' }), '2026-03-10'],
    ]
    for (const [antes, fechaPago] of casos) {
      const despues = avanzar(antes, fechaPago)
      const plan = planBorrarPagoFijo(despues, pagoMov('p', fechaPago), [pagoMov('p', fechaPago)])
      expect(plan).toEqual({
        accion: 'restaurar',
        ultimo_pago: '',
        proximo_pago: antes.proximo_pago,
      })
    }
  })

  it('pago atrasado: no se puede reconstruir el vencimiento, se bloquea', () => {
    const antes = gf({ proximo_pago: '2026-01-05' })
    const despues = avanzar(antes, '2026-03-20') // pagó tarde; próximo = 2026-04-05
    expect(despues.proximo_pago).toBe('2026-04-05')
    const plan = planBorrarPagoFijo(despues, pagoMov('p', '2026-03-20'), [
      pagoMov('p', '2026-03-20'),
    ])
    expect(plan.accion).toBe('bloqueado')
  })

  it('un pago que no es el último se borra sin tocar el gasto fijo', () => {
    const g = avanzar(avanzar(gf({ proximo_pago: '2026-05-05' }), '2026-05-05'), '2026-06-05')
    const plan = planBorrarPagoFijo(g, pagoMov('a', '2026-05-05'), [
      pagoMov('a', '2026-05-05'),
      pagoMov('b', '2026-06-05'),
    ])
    expect(plan).toEqual({ accion: 'borrar_solo' })
  })

  it('si el gasto no refleja este pago como último, se borra sin tocarlo', () => {
    // Estado ya restaurado (p. ej. un intento anterior falló al borrar el movimiento).
    const g = gf({ proximo_pago: '2026-06-05', ultimo_pago: '' })
    const plan = planBorrarPagoFijo(g, pagoMov('p', '2026-06-05'), [pagoMov('p', '2026-06-05')])
    expect(plan).toEqual({ accion: 'borrar_solo' })
  })
})
