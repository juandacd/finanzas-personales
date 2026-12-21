import { describe, expect, it } from 'vitest'
import { EFECTOS } from './efectos'
import {
  ETIQUETA_BOLSILLO,
  ETIQUETA_CATEGORIA,
  ETIQUETA_CUENTA,
  ETIQUETA_MOVIMIENTO,
  etiquetaBolsillo,
  etiquetaCategoria,
  etiquetaCuenta,
  etiquetaMovimiento,
  textoNoCoinciden,
} from './textos'

describe('textos: etiquetas en lenguaje claro', () => {
  it('todo TipoMovimiento tiene etiqueta (falla si se agrega un tipo sin ella)', () => {
    // EFECTOS está tipado con Record<TipoMovimiento, …>: es la lista completa de tipos.
    for (const tipo of Object.keys(EFECTOS)) {
      expect(ETIQUETA_MOVIMIENTO[tipo as keyof typeof ETIQUETA_MOVIMIENTO], tipo).toBeTruthy()
    }
    expect(Object.keys(ETIQUETA_MOVIMIENTO).sort()).toEqual(Object.keys(EFECTOS).sort())
  })
  it('ninguna etiqueta es un slug ni dice "Egreso"', () => {
    for (const [tipo, e] of Object.entries(ETIQUETA_MOVIMIENTO)) {
      expect(e).not.toBe(tipo)
      expect(e).not.toMatch(/egreso|_|transf\.|\.$/i)
    }
    expect(ETIQUETA_MOVIMIENTO.egreso).toBe('Gasto')
    expect(ETIQUETA_CATEGORIA.egreso).toBe('Gasto')
  })
  it('tipos de bolsillo', () => {
    expect(ETIQUETA_BOLSILLO).toEqual({ acumula: 'Ahorro', gasto: 'Gasto', meta: 'Meta' })
    expect(etiquetaBolsillo('acumula')).toBe('Ahorro')
  })
  it('tipos de cuenta (banco, efectivo, otro) y valores desconocidos legibles', () => {
    expect(ETIQUETA_CUENTA.banco).toBe('Banco')
    expect(ETIQUETA_CUENTA.efectivo).toBe('Efectivo')
    expect(etiquetaCuenta('otro')).toBe('Otra')
    expect(etiquetaCuenta('billetera')).toBe('Billetera')
  })
  it('un tipo desconocido se muestra legible, sin guiones bajos', () => {
    expect(etiquetaMovimiento('pago_raro')).toBe('Pago raro')
    expect(etiquetaMovimiento('ingreso')).toBe('Ingreso')
    expect(etiquetaBolsillo('nuevo')).toBe('Nuevo')
    expect(etiquetaCategoria('egreso')).toBe('Gasto')
  })
  it('frase de descuadre', () => {
    expect(textoNoCoinciden('$ 500')).toBe('No coinciden: diferencia de $ 500')
  })
})
