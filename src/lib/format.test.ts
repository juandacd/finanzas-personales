import { describe, expect, it } from 'vitest'
import { formatFecha } from './format'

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
