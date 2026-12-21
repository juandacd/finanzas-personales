import { describe, expect, it } from 'vitest'
import { formatFecha, interpretarMonto, parseDigitos, parseMontoInput } from './format'

describe('formatFecha', () => {
  const hoy = new Date(2026, 11, 21)
  it('fecha del año actual → "21 dic"', () => {
    expect(formatFecha('2026-12-21', hoy)).toBe('21 dic')
    expect(formatFecha('2026-01-05', hoy)).toBe('5 ene')
  })
  it('otro año → con el año', () => {
    expect(formatFecha('2027-01-05', hoy)).toBe('5 ene 2027')
  })
  it('yyyy-mm-dd se toma como fecha local (sin correrse un día)', () => {
    expect(formatFecha('2026-03-01', hoy)).toBe('1 mar')
  })
  it('fecha ISO con hora (Drive modifiedTime)', () => {
    expect(formatFecha('2026-11-12T15:00:00Z', hoy)).toBe('12 nov')
  })
  it('texto inválido se devuelve tal cual', () => {
    expect(formatFecha('ayer', hoy)).toBe('ayer')
  })
})

// ---------------------------------------------------------------------------
// Caracterización de parseMontoInput (E-10): comportamiento ACTUAL
// ---------------------------------------------------------------------------

describe('parseMontoInput (comportamiento actual que se conserva)', () => {
  const casos: [string, number][] = [
    ['1500000', 1500000],
    ['12.500', 12500],
    ['1.500.000', 1500000],
    ['280.622', 280622],
    ['$ 50.000', 50000],
    ['$50000', 50000],
    ['  7 ', 7],
    ['0', 0],
    ['', 0],
    ['abc', 0],
    ['-', 0],
    ['$', 0],
    ['-5000', -5000],
    ['-5.000', -5000],
    ['COP 2.000', 2000],
  ]
  for (const [entrada, salida] of casos) {
    it(`"${entrada}" → ${salida}`, () => expect(parseMontoInput(entrada)).toBe(salida))
  }
})

// ---------------------------------------------------------------------------
// B-03 (corregido). Antes: "12.500,50" → 1250050, "$ 1.500.000,00" → 150000000,
// "1.5" → 15, "1,5" → 15, "12,50" → 1250 (se borraban comas y puntos).
// ---------------------------------------------------------------------------

describe('B-03 corregido: tabla de reglas de interpretarMonto / parseMontoInput', () => {
  const tabla: [string, number, 'vacio' | 'ok' | 'invalido'][] = [
    // miles con punto o coma (grupos de 3)
    ['12.500', 12500, 'ok'],
    ['1.500.000', 1500000, 'ok'],
    ['1,500,000', 1500000, 'ok'],
    ['12,500', 12500, 'ok'],
    ['1500000', 1500000, 'ok'],
    // coma o punto decimal: se redondea; la mitad exacta hacia abajo
    ['12.500,50', 12500, 'ok'],
    ['$ 1.500.000,00', 1500000, 'ok'],
    ['1,500,000.00', 1500000, 'ok'],
    ['12.500,51', 12501, 'ok'],
    ['12.500,49', 12500, 'ok'],
    ['1.5', 1, 'ok'],
    ['1,5', 1, 'ok'],
    ['1,6', 2, 'ok'],
    ['12,50', 12, 'ok'],
    ['12.99', 13, 'ok'],
    ['0,4', 0, 'ok'],
    [',5', 0, 'ok'],
    // separador al final (mientras se escribe)
    ['12.', 12, 'ok'],
    ['1.500,', 1500, 'ok'],
    // símbolos y espacios
    ['$1.500.000', 1500000, 'ok'],
    ['COP 2.000', 2000, 'ok'],
    ['1 500 000', 1500000, 'ok'],
    ['\u00a0$\u00a050.000', 50000, 'ok'],
    // negativos (solo un "-" al inicio)
    ['-5000', -5000, 'ok'],
    ['-1.500,50', -1500, 'ok'],
    ['-0', 0, 'ok'],
    // vacío
    ['', 0, 'vacio'],
    ['   ', 0, 'vacio'],
    ['$', 0, 'vacio'],
    // no se entiende: inválido (valor = solo dígitos, como antes)
    ['abc', 0, 'invalido'],
    ['-', 0, 'invalido'],
    ['12-5', 0, 'invalido'],
    ['1.5000', 15000, 'invalido'],
    ['1.50.0', 1500, 'invalido'],
    ['1234.567', 1234567, 'invalido'],
    ['1.500,000', 1500000, 'invalido'],
    ['1,500.000,00', 150000000, 'invalido'],
    ['.', 0, 'invalido'],
    ['12a', 12, 'invalido'],
  ]
  for (const [entrada, valor, estado] of tabla) {
    it(`${JSON.stringify(entrada)} → ${valor} (${estado})`, () => {
      const r = interpretarMonto(entrada)
      expect(r.valor).toBe(valor)
      expect(r.estado).toBe(estado)
      expect(parseMontoInput(entrada)).toBe(valor)
      if (estado === 'invalido') expect(r.mensaje).toBeTruthy()
    })
  }
  it('nunca lanza, ni con entradas raras', () => {
    for (const x of [undefined, null, '∞', '١٢٣', '1e9', 'NaN', '--5', '+5']) {
      expect(() => parseMontoInput(x as unknown as string)).not.toThrow()
    }
  })
})

describe('parseDigitos (campos que se formatean solos)', () => {
  it('toma solo los dígitos', () => {
    expect(parseDigitos('1.5000')).toBe(15000)
    expect(parseDigitos('1.50')).toBe(150)
    expect(parseDigitos('')).toBe(0)
    expect(parseDigitos('abc')).toBe(0)
  })
})
