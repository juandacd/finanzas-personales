/**
 * Fase 5b: borrados seguros (E-04, E-05, E-06). Funciones puras y escrituras
 * con el Google falso; nunca una hoja real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  archivadosConSaldo,
  cambiosReasignarCategoria,
  cerrarBolsillo,
  cerrarCuenta,
  destinosCategoria,
  eliminarCategoria,
  enLotes,
  esUltimoGasto,
  movimientoDeCierre,
  reactivar,
  reasignarPorcentaje,
  textoArchivados,
  trasladoParaCerrar,
  usosCategoria,
} from './borrados'
import { calcularSaldosDesde } from './calculos'
import { __pruebas, appendRows, crearHojaNueva, getRows, setAccessToken } from './sheets'
import { GoogleFalso, localStorageFalso } from './pruebas/googleFalso'
import type { BolsilloRow, CategoriaRow, CuentaRow, GastoFijoRow, MovimientoRow } from '@/types/sheets'

function bol(p: Partial<BolsilloRow> & { id: string }): BolsilloRow {
  return { nombre: p.id, porcentaje: 0, tipo: 'acumula', color: '#000', saldo_inicial: 0, activo: true, ...p }
}
function cta(p: Partial<CuentaRow> & { id: string }): CuentaRow {
  return { nombre: p.id, tipo: 'banco', saldo_inicial: 0, activo: true, bolsillo_fijo_id: '', ...p }
}
function mov(p: Partial<MovimientoRow> & { id: string }): MovimientoRow {
  return {
    fecha: '2026-03-01', tipo: 'egreso', monto: 0, bolsillo_id: '', bolsillo_destino_id: '', cuenta_id: '',
    cuenta_destino_id: '', categoria_id: '', descripcion: '', gasto_fijo_id: '', origen: 'manual',
    conciliado: false, grupo_id: '', es_quincena: false, ...p,
  }
}
function fijo(p: Partial<GastoFijoRow> & { id: string }): GastoFijoRow {
  return {
    nombre: p.id, monto: 10, frecuencia: 'mensual', dia: 1, bolsillo_id: '', categoria_id: '', activo: true,
    proximo_pago: '', ultimo_pago: '', ...p,
  }
}
const suma = (r: Record<string, number>) => Object.values(r).reduce((a, x) => a + x, 0)

// ===========================================================================
// E-04
// ===========================================================================

describe('E-04: traslado para cerrar con saldo 0', () => {
  it('saldo 0: no hace falta traslado', () => {
    expect(trasladoParaCerrar(0)).toBeNull()
    expect(trasladoParaCerrar(NaN)).toBeNull()
  })
  it('saldo positivo: sale del que se cierra hacia el destino', () => {
    expect(trasladoParaCerrar(5000, 1000)).toEqual({ monto: 5000, sentido: 'salida', saldoCerrada: 0, saldoDestino: 6000 })
  })
  it('saldo negativo: el destino lo cubre (entra al que se cierra por |saldo|)', () => {
    expect(trasladoParaCerrar(-3000, 10000)).toEqual({ monto: 3000, sentido: 'entrada', saldoCerrada: 0, saldoDestino: 7000 })
  })

  for (const clase of ['cuenta', 'bolsillo'] as const) {
    for (const saldo of [12345, -12345]) {
      it(`${clase} con saldo ${saldo}: el movimiento deja al cerrado en 0 y el destino con la suma`, () => {
        const bolsillos = [bol({ id: 'x', saldo_inicial: clase === 'bolsillo' ? saldo : 0 }), bol({ id: 'd', saldo_inicial: 50000 })]
        const cuentas = [cta({ id: 'x', saldo_inicial: clase === 'cuenta' ? saldo : 0 }), cta({ id: 'd', saldo_inicial: 50000 })]
        const m = movimientoDeCierre({ clase, cerradaId: 'x', destinoId: 'd', nombre: 'X', saldo, id: 'm1', fecha: '2026-03-01' })!
        expect(m.monto).toBe(12345)
        expect(m.tipo).toBe(clase === 'cuenta' ? 'transferencia_cuenta' : 'transferencia_bolsillo')
        expect(m.descripcion).toBe(`Cierre de ${clase} X${saldo < 0 ? ' (cubre saldo negativo)' : ''}`)
        const s = calcularSaldosDesde(bolsillos, cuentas, [m])
        const mapa = clase === 'cuenta' ? s.cuentas : s.bolsillos
        expect(mapa.x).toBe(0)
        expect(mapa.d).toBe(50000 + saldo)
      })
    }
  }

  it('archivados con saldo ≠ 0 y el texto del aviso', () => {
    const cuentas = [cta({ id: 'a' }), cta({ id: 'b', nombre: 'Vieja', activo: false }), cta({ id: 'c', activo: false })]
    const bolsillos = [bol({ id: 'x', nombre: 'Viejo', activo: false }), bol({ id: 'm', tipo: 'meta', activo: false })]
    const r = archivadosConSaldo(cuentas, bolsillos, { cuentas: { a: 100, b: -500, c: 0 }, bolsillos: { x: 200, m: 300 } })
    expect(r.cuentas).toEqual([{ id: 'b', nombre: 'Vieja', saldo: -500, esMeta: false }])
    expect(r.bolsillos.map((b) => [b.id, b.esMeta])).toEqual([['x', false], ['m', true]])
    expect([r.totalCuentas, r.totalBolsillos, r.hay]).toEqual([-500, 500, true])
    expect(textoArchivados(r)).toMatch(/^Tienes -\$\s?500 en una cuenta archivada y \$\s?500 en bolsillos archivados$/)
    const vacio = archivadosConSaldo(cuentas, [], { cuentas: { a: 5 }, bolsillos: {} })
    expect(vacio.hay).toBe(false)
    expect(textoArchivados(vacio)).toBe('')
  })
})

// ===========================================================================
// E-05
// ===========================================================================

describe('E-05: a dónde va el porcentaje', () => {
  const base = [
    bol({ id: 'g', tipo: 'gasto', porcentaje: 60 }),
    bol({ id: 'a', porcentaje: 20 }),
    bol({ id: 'd', nombre: 'Diezmo', porcentaje: 10 }),
    bol({ id: 'i', porcentaje: 10 }),
    bol({ id: 'm', tipo: 'meta', porcentaje: 50 }),
    bol({ id: 'x', porcentaje: 30, activo: false }),
  ]
  it('proporcional: enteros que suman exactamente 100 (metas e inactivos no participan)', () => {
    const r = reasignarPorcentaje(base, 'd', { tipo: 'proporcional' })
    // 10 % entre 60/20/10 (90): 6,67 / 2,22 / 1,11 → 6 / 2 / 1 + 1 por mayor resto (g)
    expect(r).toEqual({ porcentajes: { g: 67, a: 22, i: 11 }, suma: 100, ok: true })
  })
  it('proporcional con muchos repartos: siempre enteros y 100', () => {
    for (let n = 2; n <= 9; n++) {
      const pcts = Array.from({ length: n }, (_, i) => (i === 0 ? 100 - 7 * (n - 1) : 7))
      const bs = pcts.map((p, i) => bol({ id: `b${i}`, tipo: i === 1 ? 'gasto' : 'acumula', porcentaje: p }))
      for (let q = 0; q < n; q++) {
        if (q === 1) continue // el único gasto
        const r = reasignarPorcentaje(bs, `b${q}`, { tipo: 'proporcional' })
        expect(r.ok).toBe(true)
        expect(suma(r.porcentajes)).toBe(100)
        for (const v of Object.values(r.porcentajes)) expect(Number.isInteger(v)).toBe(true)
      }
    }
  })
  it('proporcional con los demás en 0 %: por partes iguales', () => {
    const bs = [bol({ id: 'q', porcentaje: 100 }), bol({ id: 'g', tipo: 'gasto' }), bol({ id: 'a' }), bol({ id: 'b' })]
    expect(reasignarPorcentaje(bs, 'q', { tipo: 'proporcional' }).porcentajes).toEqual({ g: 34, a: 33, b: 33 })
  })
  it('con decimales trabaja en centésimas y suma 100 exacto', () => {
    const bs = [bol({ id: 'g', tipo: 'gasto', porcentaje: 62.5 }), bol({ id: 'a', porcentaje: 25 }), bol({ id: 'q', porcentaje: 12.5 })]
    const r = reasignarPorcentaje(bs, 'q', { tipo: 'proporcional' })
    expect(r).toMatchObject({ ok: true, suma: 100 })
    expect(r.porcentajes).toEqual({ g: 71.43, a: 28.57 })
  })
  it('elegir un bolsillo: recibe todo el porcentaje', () => {
    expect(reasignarPorcentaje(base, 'd', { tipo: 'uno', id: 'a' })).toEqual({ porcentajes: { g: 60, a: 30, i: 10 }, suma: 100, ok: true })
  })
  it('elegir un bolsillo que no participa: bloquea', () => {
    expect(reasignarPorcentaje(base, 'd', { tipo: 'uno', id: 'm' }).ok).toBe(false)
    expect(reasignarPorcentaje(base, 'd', { tipo: 'uno', id: 'd' }).ok).toBe(false)
  })
  it('bolsillo con 0 %: no cambia nada', () => {
    const bs = [...base.slice(0, 4), bol({ id: 'z', porcentaje: 0 })]
    expect(reasignarPorcentaje(bs, 'z', { tipo: 'proporcional' }).porcentajes).toEqual({ g: 60, a: 20, d: 10, i: 10 })
  })
  it('si los activos no sumaban 100, bloquea con un motivo', () => {
    const bs = [bol({ id: 'g', tipo: 'gasto', porcentaje: 50 }), bol({ id: 'a', porcentaje: 30 })]
    const r = reasignarPorcentaje(bs, 'a', { tipo: 'proporcional' })
    expect(r.ok).toBe(false)
    expect(r.suma).toBe(80)
    expect(r.motivo).toMatch(/80 %/)
  })
  it('el último bolsillo de gasto no se puede quitar (como hoy)', () => {
    expect(esUltimoGasto(base, 'g')).toBe(true)
    expect(esUltimoGasto(base, 'a')).toBe(false)
    expect(reasignarPorcentaje(base, 'g', { tipo: 'proporcional' })).toMatchObject({ ok: false, motivo: expect.stringMatching(/único bolsillo de tipo gasto/) })
    const dosGastos = [...base, bol({ id: 'g2', tipo: 'gasto', porcentaje: 0 })]
    expect(esUltimoGasto(dosGastos, 'g')).toBe(false)
    // Un gasto inactivo no cuenta.
    expect(esUltimoGasto([...base, bol({ id: 'g3', tipo: 'gasto', activo: false })], 'g')).toBe(true)
  })
})

// ===========================================================================
// E-06
// ===========================================================================

describe('E-06: reasignar una categoría', () => {
  const cats: CategoriaRow[] = [
    { id: 'k1', nombre: 'Comida', tipo: 'egreso', bolsillo_default_id: '' },
    { id: 'k2', nombre: 'Mercado', tipo: 'egreso', bolsillo_default_id: '' },
    { id: 'k3', nombre: 'Salario', tipo: 'ingreso', bolsillo_default_id: '' },
  ]
  const movs = [
    mov({ id: '1', categoria_id: 'k1' }),
    mov({ id: '2', categoria_id: 'k2' }),
    mov({ id: '3', categoria_id: 'k1' }),
    mov({ id: '4', categoria_id: '' }),
  ]
  const fijos = [fijo({ id: 'f1', categoria_id: 'k1' }), fijo({ id: 'f2', categoria_id: 'k3' })]

  it('destinos: solo del mismo tipo, sin la que se borra', () => {
    expect(destinosCategoria(cats[0], cats).map((c) => c.id)).toEqual(['k2'])
    expect(destinosCategoria(cats[2], cats)).toEqual([])
  })
  it('cuenta usos en movimientos y gastos fijos', () => {
    expect(usosCategoria('k1', movs, fijos)).toEqual({ movimientos: 2, gastosFijos: 1 })
    expect(usosCategoria('k9', movs, fijos)).toEqual({ movimientos: 0, gastosFijos: 0 })
  })
  it('mover a otra categoría: solo las filas que la usan, con el valor anterior para deshacer', () => {
    expect(cambiosReasignarCategoria('k1', 'k2', movs, fijos)).toEqual({
      movimientos: [{ id: '1', nuevo: 'k2', anterior: 'k1' }, { id: '3', nuevo: 'k2', anterior: 'k1' }],
      gastosFijos: [{ id: 'f1', nuevo: 'k2', anterior: 'k1' }],
    })
  })
  it('dejar sin categoría', () => {
    expect(cambiosReasignarCategoria('k1', '', movs, fijos).movimientos.map((c) => c.nuevo)).toEqual(['', ''])
  })
  it('no se puede mover a la misma categoría', () => {
    expect(() => cambiosReasignarCategoria('k1', 'k1', movs, fijos)).toThrow()
  })
  it('lotes', () => {
    expect(enLotes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(enLotes([], 2)).toEqual([])
  })
})

// ===========================================================================
// Escrituras (Google falso)
// ===========================================================================

describe('escrituras con el Google falso', () => {
  let g: GoogleFalso
  beforeEach(async () => {
    g = new GoogleFalso()
    vi.stubGlobal('fetch', g.fetch)
    vi.stubGlobal('localStorage', localStorageFalso())
    __pruebas.reiniciar()
    __pruebas.fijarEspera(async () => {})
    setAccessToken('t')
    await crearHojaNueva('u')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    __pruebas.reiniciar()
  })
  const saldos = async () =>
    calcularSaldosDesde(await getRows('Bolsillos'), await getRows('Cuentas'), await getRows('Movimientos'))

  it('cerrar una cuenta con saldo NEGATIVO: queda en 0 e inactiva; el total no cambia', async () => {
    const [principal] = await getRows('Cuentas')
    const rota = cta({ id: 'cuenta-rota', nombre: 'Rota', saldo_inicial: -4000 })
    await appendRows('Cuentas', [rota])
    const antes = await saldos()
    await cerrarCuenta({ cuenta: rota, saldo: -4000, destinoId: principal.id, tieneMovimientos: false })
    const despues = await saldos()
    expect(despues.cuentas['cuenta-rota']).toBe(0)
    expect(despues.cuentas[principal.id]).toBe(antes.cuentas[principal.id] - 4000)
    expect((await getRows('Cuentas')).find((c) => c.id === 'cuenta-rota')?.activo).toBe(false)
  })

  it('cerrar una cuenta sin saldo ni movimientos: se borra', async () => {
    const [, efectivo] = await getRows('Cuentas')
    await cerrarCuenta({ cuenta: efectivo, saldo: 0, destinoId: '', tieneMovimientos: false })
    expect((await getRows('Cuentas')).map((c) => c.id)).not.toContain(efectivo.id)
  })

  it('cerrar con saldo sin destino: error y nada escrito', async () => {
    const [principal] = await getRows('Cuentas')
    g.peticiones = []
    await expect(cerrarCuenta({ cuenta: principal, saldo: 10, destinoId: '', tieneMovimientos: false })).rejects.toThrow(/Elige/)
    expect(g.escrituras()).toHaveLength(0)
  })

  it('cerrar un bolsillo con porcentaje: reparte el %, traslada el saldo y lo archiva con 0 %', async () => {
    const [gasto] = await getRows('Bolsillos')
    const extra = [
      bol({ id: 'ahorro-1', porcentaje: 20 }),
      bol({ id: 'diezmo-1', porcentaje: 10, saldo_inicial: 777 }),
    ]
    await appendRows('Bolsillos', extra)
    // La semilla tiene el bolsillo de gasto al 100 %: se ajusta a 70.
    const { actualizarCamposPorId } = await import('./sheets')
    await actualizarCamposPorId('Bolsillos', [{ id: gasto.id, valores: { porcentaje: 70 } }])
    const bolsillos = await getRows('Bolsillos')
    await cerrarBolsillo({
      bolsillo: bolsillos.find((b) => b.id === 'diezmo-1')!,
      bolsillos,
      saldo: 777,
      destinoSaldoId: gasto.id,
      destinoPorcentaje: { tipo: 'proporcional' },
      tieneMovimientos: false,
    })
    const despues = await getRows('Bolsillos')
    const pcts = Object.fromEntries(despues.filter((b) => b.activo).map((b) => [b.id, b.porcentaje]))
    expect(pcts).toEqual({ [gasto.id]: 78, 'ahorro-1': 22 })
    expect(despues.find((b) => b.id === 'diezmo-1')).toMatchObject({ activo: false, porcentaje: 0 })
    const s = await saldos()
    expect(s.bolsillos['diezmo-1']).toBe(0)
    expect(s.bolsillos[gasto.id]).toBe(777)
  })

  it('si archivar el bolsillo falla, se deshacen el traslado y el reparto', async () => {
    const [gasto] = await getRows('Bolsillos')
    const { actualizarCamposPorId } = await import('./sheets')
    await actualizarCamposPorId('Bolsillos', [{ id: gasto.id, valores: { porcentaje: 90 } }])
    await appendRows('Bolsillos', [bol({ id: 'q-bolsillo', porcentaje: 10, saldo_inicial: 50 })])
    const bolsillos = await getRows('Bolsillos')
    const movsAntes = (await getRows('Movimientos')).length
    let n = 0
    g.interceptor = (p) => {
      if (p.metodo === 'POST' && /values:batchUpdate/.test(p.url)) {
        n++
        if (n === 2) return { status: 400, body: { error: { message: 'boom' } } } // el de archivar
      }
    }
    await expect(
      cerrarBolsillo({
        bolsillo: bolsillos.find((b) => b.id === 'q-bolsillo')!,
        bolsillos,
        saldo: 50,
        destinoSaldoId: gasto.id,
        destinoPorcentaje: { tipo: 'uno', id: gasto.id },
        tieneMovimientos: false,
      }),
    ).rejects.toThrow()
    g.interceptor = null
    const despues = await getRows('Bolsillos')
    expect(despues.map((b) => [b.id, b.porcentaje, b.activo])).toEqual(bolsillos.map((b) => [b.id, b.porcentaje, b.activo]))
    expect((await getRows('Movimientos')).length).toBe(movsAntes)
  })

  it('reactivar un bolsillo lo deja activo con 0 %', async () => {
    await appendRows('Bolsillos', [bol({ id: 'arch-1', porcentaje: 15, activo: false })])
    await reactivar('bolsillo', 'arch-1')
    expect((await getRows('Bolsillos')).find((b) => b.id === 'arch-1')).toMatchObject({ activo: true, porcentaje: 0 })
  })

  it('borrar una categoría en uso: mueve movimientos y fijos por lotes y luego la borra', async () => {
    const cats = await getRows('Categorias')
    const [k1, k2] = cats.filter((c) => c.tipo === 'egreso')
    const movs = Array.from({ length: 7 }, (_, i) => mov({ id: `mv-${i}`, categoria_id: i < 5 ? k1.id : k2.id }))
    await appendRows('Movimientos', movs)
    await appendRows('GastosFijos', [fijo({ id: 'fijo-1', categoria_id: k1.id })])
    const progreso: string[] = []
    await eliminarCategoria(k1, k2.id, movs, [fijo({ id: 'fijo-1', categoria_id: k1.id })], (p) => progreso.push(`${p.hechos}/${p.total}`), 2)
    expect(progreso).toEqual(['2/6', '4/6', '5/6', '6/6'])
    expect((await getRows('Movimientos')).every((m) => m.categoria_id === k2.id)).toBe(true)
    expect((await getRows('GastosFijos'))[0].categoria_id).toBe(k2.id)
    expect((await getRows('Categorias')).map((c) => c.id)).not.toContain(k1.id)
  })

  it('si falla un lote, los ya escritos vuelven a la categoría original y la categoría sigue', async () => {
    const [k1] = (await getRows('Categorias')).filter((c) => c.tipo === 'egreso')
    const movs = Array.from({ length: 5 }, (_, i) => mov({ id: `mv-${i}`, categoria_id: k1.id }))
    await appendRows('Movimientos', movs)
    let n = 0
    g.interceptor = (p) => {
      if (p.metodo === 'POST' && /values:batchUpdate/.test(p.url)) {
        n++
        if (n === 3) return { status: 400, body: { error: { message: 'boom' } } }
      }
    }
    await expect(eliminarCategoria(k1, '', movs, [], undefined, 2)).rejects.toThrow()
    g.interceptor = null
    expect((await getRows('Movimientos')).map((m) => m.categoria_id)).toEqual(movs.map(() => k1.id))
    expect((await getRows('Categorias')).map((c) => c.id)).toContain(k1.id)
  })
})
