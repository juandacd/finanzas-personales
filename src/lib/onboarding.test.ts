/**
 * Fase 4b: asistente de primer uso. Lógica pura (condición de mostrar, reparto
 * exacto, plantillas, lista "Primeros pasos") y escrituras con el Google falso.
 * Nunca una hoja real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __pruebas,
  crearHojaNueva,
  getRows,
  leerHojas,
  resetDatos,
  setAccessToken,
  HOJAS_DEL_STORE,
} from './sheets'
import { calcularSaldosDesde, cuadreDesde } from './calculos'
import { GoogleFalso, localStorageFalso } from './pruebas/googleFalso'
import { PALETA } from './paleta'
import {
  PLANTILLAS,
  bolsillosDePlantilla,
  derivarPrimerosPasos,
  estadoOnboarding,
  mostrarPrimerosPasos,
  permisoBolsillos,
  permisoCuentas,
  repartirSaldo,
  saludoInicio,
  type DatosHoja,
} from './onboarding'
import { aplicarPlantilla, guardarCuentas, silenciarOnboarding } from './onboardingEscritura'
import type { ConfigRow, MovimientoRow } from '@/types/sheets'

let g: GoogleFalso

beforeEach(() => {
  g = new GoogleFalso()
  vi.stubGlobal('fetch', g.fetch)
  vi.stubGlobal('localStorage', localStorageFalso())
  __pruebas.reiniciar()
  __pruebas.fijarEspera(async () => {})
  setAccessToken('t')
})
afterEach(() => {
  vi.unstubAllGlobals()
  __pruebas.reiniciar()
})

const cfg = (...claves: [string, string][]): ConfigRow[] => claves.map(([clave, valor]) => ({ clave, valor }))
const mov = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, tipo: 'egreso' }) as unknown as MovimientoRow)

async function leerDatos(): Promise<DatosHoja> {
  const h = await leerHojas(HOJAS_DEL_STORE)
  return {
    bolsillos: h.Bolsillos,
    cuentas: h.Cuentas,
    categorias: h.Categorias,
    movimientos: h.Movimientos,
    gastosFijos: h.GastosFijos,
    config: h.Config,
  }
}
const configDe = async (clave: string) => (await getRows('Config')).find((c) => c.clave === clave)?.valor

// ---------------------------------------------------------------------------

describe('condición de mostrar el asistente', () => {
  it('hoja nueva (sin movimientos ni ciclo_confirmado) → mostrar', () => {
    expect(estadoOnboarding({ config: cfg(['moneda', 'COP'], ['ciclo', 'mensual']), movimientos: [] })).toBe('mostrar')
  })
  it('hoja con movimientos → silenciar, nunca mostrar', () => {
    expect(estadoOnboarding({ config: [], movimientos: mov(1) })).toBe('silenciar')
  })
  it('hoja con ciclo_confirmado (usuario existente) → silenciar', () => {
    expect(estadoOnboarding({ config: cfg(['ciclo_confirmado', 'true']), movimientos: [] })).toBe('silenciar')
  })
  it('asistente empezado: escribir ciclo_confirmado en el paso 1 NO lo anula', () => {
    expect(
      estadoOnboarding({ config: cfg(['onboarding_paso', '2'], ['ciclo_confirmado', 'true']), movimientos: [] }),
    ).toBe('mostrar')
  })
  it('completo manda sobre todo; pospuesto no se vuelve a mostrar solo', () => {
    expect(estadoOnboarding({ config: cfg(['onboarding_completo', 'true']), movimientos: mov(3) })).toBe('completo')
    expect(estadoOnboarding({ config: cfg(['onboarding_paso', '1'], ['onboarding_pospuesto', 'true']), movimientos: [] })).toBe('pospuesto')
  })
  it('silenciar escribe solo las dos marcas de Config', async () => {
    await crearHojaNueva('u')
    g.peticiones = []
    await silenciarOnboarding()
    const antes = (await getRows('Config')).length
    expect(await configDe('onboarding_completo')).toBe('true')
    expect(await configDe('onboarding_checklist_oculta')).toBe('true')
    expect(antes).toBeGreaterThan(2)
    for (const p of g.escrituras()) expect(JSON.stringify(p.cuerpo)).toMatch(/onboarding_/)
    expect(g.escrituras().every((p) => /Config/.test(p.ruta + p.url))).toBe(true)
  })
})

// ---------------------------------------------------------------------------

describe('repartirSaldo: cuentas y bolsillos cuadran al peso', () => {
  const totales = [0, 1, 7, 99, 100, 1234567, 1000001, 987654321, -5000, -1]
  for (const p of PLANTILLAS) {
    for (const modo of ['porcentaje', 'bolsillo'] as const) {
      it(`${p.id} / ${modo}: la suma es exactamente el total`, () => {
        const b = bolsillosDePlantilla(p, (() => { let n = 0; return () => `id${n++}` })())
        for (const t of totales) {
          const r = repartirSaldo(t, b, modo === 'porcentaje' ? { tipo: 'porcentaje' } : { tipo: 'bolsillo', id: b[b.length - 1].id })
          expect(Object.values(r).reduce((a, x) => a + x, 0)).toBe(t)
        }
      })
    }
  }
  it('el sobrante del redondeo va al primer bolsillo de gasto', () => {
    const b = bolsillosDePlantilla(PLANTILLAS[1], (() => { let n = 0; return () => `id${n++}` })())
    // 50/30/20 de 101 → 50 / 30 / 20 (pisos) + 1 de sobrante al primer gasto (Necesidades)
    expect(repartirSaldo(101, b, { tipo: 'porcentaje' })).toEqual({ id0: 51, id1: 30, id2: 20 })
  })
  it('un destino inexistente cae en el primer bolsillo de gasto', () => {
    const b = bolsillosDePlantilla(PLANTILLAS[2], (() => { let n = 0; return () => `id${n++}` })())
    expect(repartirSaldo(500, b, { tipo: 'bolsillo', id: 'nada' }).id0).toBe(500)
  })
})

// ---------------------------------------------------------------------------

describe('plantillas y escrituras de los pasos 2 y 3', () => {
  it('cada plantilla deja EXACTAMENTE sus bolsillos, con ids nuevos y colores de la paleta, y cuadra', async () => {
    for (const p of PLANTILLAS) {
      g = new GoogleFalso()
      vi.stubGlobal('fetch', g.fetch)
      vi.stubGlobal('localStorage', localStorageFalso())
      __pruebas.reiniciar()
      setAccessToken('t')
      await crearHojaNueva('u')
      const antes = await leerDatos()
      const idViejo = antes.bolsillos[0].id
      const con = await guardarCuentas(antes, [
        { id: antes.cuentas[0].id, nombre: 'Cuenta principal', tipo: 'banco', saldo: 1000001 },
        { id: antes.cuentas[1].id, nombre: 'Efectivo', tipo: 'efectivo', saldo: 234567 },
      ])
      expect(con).toBe('ok')
      const medio = await leerDatos()
      expect(await aplicarPlantilla(medio, p.id, 'porcentaje')).toBe('ok')
      const d = await leerDatos()
      expect(d.bolsillos.map((b) => [b.nombre, b.porcentaje, b.tipo])).toEqual(
        p.bolsillos.map((b) => [b.nombre, b.porcentaje, b.tipo]),
      )
      // Si la plantilla ya es la estructura sembrada (Simple/Personalizada) se conserva el bolsillo; si no, ids nuevos.
      if (p.bolsillos.length > 1) expect(d.bolsillos.map((b) => b.id)).not.toContain(idViejo)
      else expect(d.bolsillos.map((b) => b.id)).toEqual([idViejo])
      expect(new Set(d.bolsillos.map((b) => b.id)).size).toBe(d.bolsillos.length)
      for (const b of d.bolsillos) expect(PALETA).toContain(b.color)
      expect(d.bolsillos.reduce((a, b) => a + b.porcentaje, 0)).toBe(100)
      const saldos = calcularSaldosDesde(d.bolsillos, d.cuentas, d.movimientos)
      expect(cuadreDesde(saldos)).toMatchObject({ cuadrado: true, totalCuentas: 1234568, totalBolsillos: 1234568 })
      expect(await configDe('onboarding_bolsillos_ok')).toBe('true')
    }
  })

  it('con destino a un bolsillo concreto, todo el saldo va ahí y sigue cuadrando', async () => {
    await crearHojaNueva('u')
    const a = await leerDatos()
    await guardarCuentas(a, [{ id: a.cuentas[0].id, nombre: 'Cuenta principal', tipo: 'banco', saldo: 500000 }])
    await aplicarPlantilla(await leerDatos(), 'ahorro', 1)
    const d = await leerDatos()
    expect(d.bolsillos.map((b) => b.saldo_inicial)).toEqual([0, 500000, 0, 0])
    expect(cuadreDesde(calcularSaldosDesde(d.bolsillos, d.cuentas, d.movimientos)).cuadrado).toBe(true)
  })

  it('el paso 2 también repartirá saldos entre bolsillos del asistente: al volver atrás todo sigue cuadrado', async () => {
    await crearHojaNueva('u')
    const a = await leerDatos()
    await guardarCuentas(a, [{ id: a.cuentas[0].id, nombre: 'Cuenta principal', tipo: 'banco', saldo: 100 }])
    await aplicarPlantilla(await leerDatos(), 'cincuenta', 'porcentaje')
    const b = await leerDatos()
    await guardarCuentas(b, [{ id: b.cuentas[0].id, nombre: 'Cuenta principal', tipo: 'banco', saldo: 1001 }])
    const d = await leerDatos()
    expect(cuadreDesde(calcularSaldosDesde(d.bolsillos, d.cuentas, d.movimientos))).toMatchObject({ cuadrado: true, totalCuentas: 1001 })
  })

  it('el paso 2 agrega, renombra y quita cuentas; exige nombres válidos', async () => {
    await crearHojaNueva('u')
    const a = await leerDatos()
    g.peticiones = []
    await expect(guardarCuentas(a, [])).rejects.toThrow(/al menos una/i)
    await expect(guardarCuentas(a, [{ id: a.cuentas[0].id, nombre: ' ', tipo: 'banco', saldo: 0 }])).rejects.toThrow(/nombre/i)
    await expect(
      guardarCuentas(a, [
        { id: a.cuentas[0].id, nombre: 'A', tipo: 'banco', saldo: 0 },
        { id: null, nombre: 'a', tipo: 'banco', saldo: 0 },
      ]),
    ).rejects.toThrow(/mismo nombre/i)
    expect(g.escrituras()).toHaveLength(0)
    await guardarCuentas(a, [
      { id: a.cuentas[0].id, nombre: 'Nu', tipo: 'banco', saldo: 300 },
      { id: null, nombre: 'Nequi', tipo: 'otro', saldo: 200 },
    ])
    const d = await leerDatos()
    expect(d.cuentas.map((c) => [c.nombre, c.saldo_inicial])).toEqual([['Nu', 300], ['Nequi', 200]])
    expect(cuadreDesde(calcularSaldosDesde(d.bolsillos, d.cuentas, d.movimientos)).cuadrado).toBe(true)
  })

  it('si una escritura falla a medias, la compensación deja los bolsillos como estaban', async () => {
    await crearHojaNueva('u')
    const a = await leerDatos()
    await guardarCuentas(a, [{ id: a.cuentas[0].id, nombre: 'Cuenta principal', tipo: 'banco', saldo: 1000 }])
    const medio = await leerDatos()
    const idsAntes = medio.bolsillos.map((b) => b.id)
    let borrados = 0
    g.interceptor = (p) => {
      // Falla el borrado del bolsillo sembrado (segundo paso).
      if (p.metodo === 'POST' && /batchUpdate/.test(p.url) && JSON.stringify(p.cuerpo).includes('deleteDimension')) {
        borrados++
        if (borrados === 1) return { status: 500, body: { error: { message: 'boom' } } }
      }
    }
    __pruebas.fijarEspera(async () => {})
    await expect(aplicarPlantilla(medio, 'cincuenta', 'gasto')).rejects.toBeTruthy()
    g.interceptor = null
    const d = await leerDatos()
    expect(d.bolsillos.map((b) => b.id)).toEqual(idsAntes)
    expect(await configDe('onboarding_destino')).toBeUndefined() // el avance del paso 3 no se guardó
  })
})

// ---------------------------------------------------------------------------

describe('una hoja personalizada nunca es modificada por los pasos 2 y 3', () => {
  async function hojaPersonalizada(cambio: (d: DatosHoja) => Promise<void>) {
    await crearHojaNueva('u')
    const base = await leerDatos()
    await cambio(base)
  }

  it('con movimientos: no se escribe nada', async () => {
    await crearHojaNueva('u')
    const d = await leerDatos()
    const conMov = { ...d, movimientos: mov(1) }
    g.peticiones = []
    expect(permisoCuentas(conMov)).toBe('personalizado')
    expect(permisoBolsillos(conMov)).toBe('personalizado')
    expect(await guardarCuentas(conMov, [{ id: d.cuentas[0].id, nombre: 'X', tipo: 'banco', saldo: 5 }])).toBe('personalizado')
    expect(await aplicarPlantilla(conMov, 'cincuenta', 'porcentaje')).toBe('personalizado')
    expect(g.escrituras()).toHaveLength(0)
  })

  it('cuentas renombradas o con saldo, y bolsillos distintos a la semilla: cero escrituras', async () => {
    await hojaPersonalizada(async (base) => {
      const personal: DatosHoja = {
        ...base,
        cuentas: base.cuentas.map((c, i) => (i === 0 ? { ...c, nombre: 'Mi banco' } : c)),
        bolsillos: [{ ...base.bolsillos[0], nombre: 'Diezmo', porcentaje: 10 }, { ...base.bolsillos[0], id: 'otro-bolsillo', nombre: 'Resto', porcentaje: 90 }],
      }
      g.peticiones = []
      expect(await guardarCuentas(personal, [{ id: base.cuentas[0].id, nombre: 'Z', tipo: 'banco', saldo: 9 }])).toBe('personalizado')
      expect(await aplicarPlantilla(personal, 'ahorro', 'porcentaje')).toBe('personalizado')
      expect(g.escrituras()).toHaveLength(0)
    })
  })

  it('bolsillo sembrado con saldo o referenciado por una cuenta: personalizado', async () => {
    await crearHojaNueva('u')
    const d = await leerDatos()
    expect(permisoBolsillos({ ...d, bolsillos: [{ ...d.bolsillos[0], saldo_inicial: 5 }] })).toBe('personalizado')
    expect(permisoBolsillos({ ...d, cuentas: d.cuentas.map((c) => ({ ...c, bolsillo_fijo_id: d.bolsillos[0].id })) })).toBe('personalizado')
    expect(permisoBolsillos(d)).toBe('permitido')
    expect(permisoCuentas(d)).toBe('permitido')
  })
})

// ---------------------------------------------------------------------------

describe('lista "Primeros pasos"', () => {
  const base = { config: [] as ConfigRow[], cuentas: [], movimientos: [] as MovimientoRow[], gastosFijos: [], prestamos: [], deudas: [], inversiones: [] }
  const cuenta = (saldo: number) => ({ id: 'c', nombre: 'c', tipo: 'banco', saldo_inicial: saldo, activo: true, bolsillo_fijo_id: '' })

  it('hoja nueva: 0/4 y los opcionales no cuentan', () => {
    const p = derivarPrimerosPasos(base)
    expect([p.hechos, p.total, p.completa]).toEqual([0, 4, false])
    expect(p.items.filter((i) => !i.requerido).map((i) => i.id)).toEqual(['fijo', 'iniciales'])
  })
  it('se deriva de los datos', () => {
    const p = derivarPrimerosPasos({
      ...base,
      config: cfg(['ciclo_confirmado', 'true']),
      cuentas: [cuenta(1000)],
      movimientos: [{ id: '1', tipo: 'egreso' } as unknown as MovimientoRow],
    })
    expect(p.items.filter((i) => i.hecho).map((i) => i.id)).toEqual(['ciclo', 'cuentas', 'gasto'])
    expect([p.hechos, p.total]).toEqual([3, 4])
  })
  it('"cuentas" también se marca si el asistente pasó por esa pantalla (saldo 0)', () => {
    const p = derivarPrimerosPasos({ ...base, cuentas: [cuenta(0)], config: cfg(['onboarding_cuentas_ok', 'true']) })
    expect(p.items.find((i) => i.id === 'cuentas')?.hecho).toBe(true)
  })
  it('todos los requeridos hechos → completa y se oculta', () => {
    const p = derivarPrimerosPasos({
      ...base,
      config: cfg(['ciclo_confirmado', 'true'], ['onboarding_completo', 'true']),
      cuentas: [cuenta(5)],
      movimientos: [{ id: '1', tipo: 'egreso' }, { id: '2', tipo: 'ingreso' }] as unknown as MovimientoRow[],
    })
    expect(p.completa).toBe(true)
    expect(mostrarPrimerosPasos('completo', base.config, p)).toBe(false)
  })
  it('se muestra tras el asistente, se oculta con "Ocultar" y nunca a usuarios existentes', () => {
    const p = derivarPrimerosPasos(base)
    expect(mostrarPrimerosPasos('completo', [], p)).toBe(true)
    expect(mostrarPrimerosPasos('pospuesto', [], p)).toBe(true)
    expect(mostrarPrimerosPasos('mostrar', [], p)).toBe(false)
    expect(mostrarPrimerosPasos('completo', cfg(['onboarding_checklist_oculta', 'true']), p)).toBe(false)
    expect(mostrarPrimerosPasos('silenciar', [], p)).toBe(false)
  })
})

describe('saludo de Inicio', () => {
  it('bienvenida sin movimientos; "Hola, <primer nombre>" con movimientos', () => {
    expect(saludoInicio('Ana María Pérez', false)).toBe('Te damos la bienvenida')
    expect(saludoInicio('Ana María Pérez', true)).toBe('Hola, Ana')
    expect(saludoInicio(undefined, true)).toBe('Hola')
  })
})

void resetDatos
