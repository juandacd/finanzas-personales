import { describe, expect, it } from 'vitest'
import { agruparOtros } from './graficos'

const otros = (value: number) => ({ name: 'Otros', value })

describe('agruparOtros', () => {
  it('une las porciones menores a 5 % en "Otros" al final', () => {
    const r = agruparOtros(
      [
        { name: 'A', value: 80 },
        { name: 'B', value: 4 },
        { name: 'C', value: 3 },
        { name: 'D', value: 13 },
      ],
      otros,
    )
    expect(r.map((x) => x.name)).toEqual(['A', 'D', 'Otros'])
    expect(r[2].value).toBe(7)
  })

  it('no agrupa si solo una porción es pequeña', () => {
    const items = [
      { name: 'A', value: 96 },
      { name: 'B', value: 4 },
    ]
    expect(agruparOtros(items, otros)).toEqual(items)
  })

  it('conserva el total y tolera listas vacías o en cero', () => {
    const items = [
      { name: 'A', value: 90 },
      { name: 'B', value: 5 },
      { name: 'C', value: 2 },
      { name: 'D', value: 3 },
    ]
    const r = agruparOtros(items, otros)
    expect(r.reduce((a, x) => a + x.value, 0)).toBe(100)
    expect(agruparOtros([], otros)).toEqual([])
    expect(agruparOtros([{ name: 'A', value: 0 }], otros)).toEqual([{ name: 'A', value: 0 }])
  })
})
