/**
 * Caracterización (E-10) de la (de)serialización de filas de sheets.ts:
 * objetoDesdeFila / filaDesdeObjeto con columnas de texto, número y booleano,
 * filas cortas y valores raros. Fija el comportamiento ACTUAL.
 */
import { describe, expect, it } from 'vitest'
import { __pruebas } from './sheets'

const { objetoDesdeFila, filaDesdeObjeto, columnas } = __pruebas

describe('objetoDesdeFila', () => {
  it('convierte cada columna según su tipo (Bolsillos)', () => {
    expect(objetoDesdeFila('Bolsillos', ['b1', 'Ahorro', '20', 'acumula', '#fff', '1500', 'TRUE'])).toEqual({
      id: 'b1', nombre: 'Ahorro', porcentaje: 20, tipo: 'acumula', color: '#fff', saldo_inicial: 1500, activo: true,
    })
  })
  it('acepta números y booleanos reales (UNFORMATTED_VALUE)', () => {
    const o = objetoDesdeFila('Bolsillos', ['b1', 'A', 20, 'gasto', '#000', -3.5, true])
    expect(o).toMatchObject({ porcentaje: 20, saldo_inicial: -3.5, activo: true })
  })
  it('fila corta: lo que falta queda "" (texto), 0 (número) o false (booleano)', () => {
    expect(objetoDesdeFila('Cuentas', ['c1', 'Banco'])).toEqual({
      id: 'c1', nombre: 'Banco', tipo: '', saldo_inicial: 0, activo: false, bolsillo_fijo_id: '',
    })
    expect(objetoDesdeFila('Cuentas', [])).toMatchObject({ id: '', saldo_inicial: 0, activo: false })
  })
  it('booleano: solo true o "TRUE" (sin mayúsculas ni espacios) es verdadero', () => {
    const activo = (v: unknown) => objetoDesdeFila('Bolsillos', ['', '', 0, '', '', 0, v]).activo
    expect([true, 'TRUE', 'true', ' True ', 'FALSE', 'sí', '1', 1, false, '', null, undefined].map(activo)).toEqual([
      true, true, true, true, false, false, false, false, false, false, false, false,
    ])
  })
  it('número: texto numérico según Number(); vacío → 0; texto con formato → 0 y se avisa', () => {
    const avisos: [string, string][] = []
    const num = (v: unknown) =>
      objetoDesdeFila('Cuentas', ['', '', '', v, true, ''], (c, x) => avisos.push([c, x])).saldo_inicial
    expect(num('1500')).toBe(1500)
    expect(num(' 42 ')).toBe(42)
    expect(num('1e3')).toBe(1000)
    expect(num('-7.25')).toBe(-7.25)
    expect(num('')).toBe(0)
    expect(num(null)).toBe(0)
    expect(avisos).toEqual([])
    expect(num('1.500.000')).toBe(0)
    expect(num('$ 50.000')).toBe(0)
    expect(num(Infinity)).toBe(0)
    expect(avisos).toEqual([
      ['saldo_inicial', '1.500.000'],
      ['saldo_inicial', '$ 50.000'],
      ['saldo_inicial', 'Infinity'],
    ])
  })
  it('texto: ids y fechas numéricos se quedan como texto', () => {
    const o = objetoDesdeFila('Movimientos', [12345, 46000, 'egreso', '100'])
    expect(o.id).toBe('12345')
    expect(o.fecha).toBe('46000')
    expect(o.monto).toBe(100)
    expect(o.es_quincena).toBe(false)
  })
  it('celdas sobrantes al final se ignoran', () => {
    expect(Object.keys(objetoDesdeFila('Categorias', ['k', 'n', 'egreso', '', 'extra', 'más']))).toEqual([
      'id', 'nombre', 'tipo', 'bolsillo_default_id',
    ])
  })
})

describe('filaDesdeObjeto', () => {
  it('escribe en el orden de columnas; booleanos como TRUE/FALSE; números como texto', () => {
    expect(
      filaDesdeObjeto('Bolsillos', { id: 'b', nombre: 'N', porcentaje: 12.5, tipo: 'gasto', color: '#1', saldo_inicial: -10, activo: false }),
    ).toEqual(['b', 'N', '12.5', 'gasto', '#1', '-10', 'FALSE'])
  })
  it('claves ausentes, null o undefined → ""; claves extra se ignoran', () => {
    expect(filaDesdeObjeto('Categorias', { id: 'c', nombre: null, extra: 'x' })).toEqual(['c', '', '', ''])
  })
  it('booleano con valores "truthy"/"falsy"', () => {
    const fila = (v: unknown) => filaDesdeObjeto('Bolsillos', { activo: v })[6]
    expect([true, 1, 'x', false, 0, ''].map(fila)).toEqual(['TRUE', 'TRUE', 'TRUE', 'FALSE', 'FALSE', 'FALSE'])
  })
  it('ida y vuelta conserva los valores de cada hoja', () => {
    const muestra: Record<string, unknown> = {
      Movimientos: {
        id: 'm1', fecha: '2026-03-01', tipo: 'ingreso', monto: 1500, bolsillo_id: 'b', bolsillo_destino_id: '',
        cuenta_id: 'c', cuenta_destino_id: '', categoria_id: 'k', descripcion: 'Pago, "quincena"', gasto_fijo_id: '',
        origen: 'manual', conciliado: true, grupo_id: 'g', es_quincena: true,
      },
      GastosFijos: {
        id: 'f', nombre: 'Arriendo', monto: 900000, frecuencia: 'mensual', dia: 5, bolsillo_id: 'b',
        categoria_id: 'k', activo: true, proximo_pago: '2026-04-05', ultimo_pago: '2026-03-05',
      },
    }
    for (const [hoja, obj] of Object.entries(muestra)) {
      const h = hoja as 'Movimientos' | 'GastosFijos'
      expect(objetoDesdeFila(h, filaDesdeObjeto(h, obj as Record<string, unknown>))).toEqual(obj)
    }
  })
})

describe('definición de columnas', () => {
  it('Movimientos: orden y tipos fijos (cambiarlos rompería hojas existentes)', () => {
    expect(columnas('Movimientos').map((c) => `${c.key}:${c.tipo}`)).toEqual([
      'id:string', 'fecha:string', 'tipo:string', 'monto:number', 'bolsillo_id:string', 'bolsillo_destino_id:string',
      'cuenta_id:string', 'cuenta_destino_id:string', 'categoria_id:string', 'descripcion:string', 'gasto_fijo_id:string',
      'origen:string', 'conciliado:boolean', 'grupo_id:string', 'es_quincena:boolean',
    ])
  })
})
