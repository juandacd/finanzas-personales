/**
 * Fase 3: refresco único ante 401, sesión vencida, lectura en un solo batchGet,
 * celdas sin formato e índice id → fila. Con el Google falso; nunca una hoja real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __pruebas,
  appendRow,
  getRows,
  haySesionVencida,
  HOJAS_DEL_STORE,
  leerHojas,
  MENSAJES_ERROR,
  obtenerAvisosCeldas,
  registrarAlVencerSesion,
  registrarRefrescador,
  setAccessToken,
  updateRowById,
  deleteRowById,
} from './sheets'
import { GoogleFalso, localStorageFalso } from './pruebas/googleFalso'

let g: GoogleFalso
const ENC_MOV = [
  'id', 'fecha', 'tipo', 'monto', 'bolsillo_id', 'bolsillo_destino_id', 'cuenta_id',
  'cuenta_destino_id', 'categoria_id', 'descripcion', 'gasto_fijo_id', 'origen',
  'conciliado', 'grupo_id', 'es_quincena',
]

/** Fila de Movimientos con celdas crudas (texto o valores reales). */
function filaMov(id: unknown, monto: unknown, extra: Partial<Record<string, unknown>> = {}) {
  const base: Record<string, unknown> = {
    id, fecha: '2026-03-01', tipo: 'egreso', monto, bolsillo_id: 'b1', bolsillo_destino_id: '',
    cuenta_id: 'c1', cuenta_destino_id: '', categoria_id: '', descripcion: 'x',
    gasto_fijo_id: '', origen: 'manual', conciliado: 'FALSE', grupo_id: '', es_quincena: 'FALSE',
    ...extra,
  }
  return ENC_MOV.map((k) => base[k]) as string[]
}

function archivo(movs: string[][]) {
  g.crearArchivo('sp', { Movimientos: [ENC_MOV, ...movs], Bolsillos: [['id', 'nombre']] })
  __pruebas.fijarSpreadsheet('sp', 'u')
}

/** fetch que responde 401 a todo lo que lleve el token viejo. */
function con401ParaTokenViejo(viejo: string) {
  const base = g.fetch
  vi.stubGlobal('fetch', (u: string, i: RequestInit = {}) => {
    const auth = (i.headers as Record<string, string>)?.Authorization
    if (auth === `Bearer ${viejo}`) {
      g.peticiones.push({ metodo: i.method ?? 'GET', url: u, ruta: '401' })
      return Promise.resolve(new Response('', { status: 401 }))
    }
    return base(u, i)
  })
}

beforeEach(() => {
  g = new GoogleFalso()
  vi.stubGlobal('fetch', g.fetch)
  vi.stubGlobal('localStorage', localStorageFalso())
  __pruebas.reiniciar()
  __pruebas.fijarEspera(async () => {})
  setAccessToken('viejo')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  __pruebas.reiniciar()
})

// ---------------------------------------------------------------------------
// C-01 / C-02
// ---------------------------------------------------------------------------

describe('refresco único ante 401 (C-01)', () => {
  it('10 GET en paralelo con 401 → exactamente 1 refresco y todos funcionan con el token nuevo', async () => {
    archivo([filaMov('m1', '100')])
    con401ParaTokenViejo('viejo')
    let llamadas = 0
    registrarRefrescador(async () => {
      llamadas++
      await new Promise((r) => setTimeout(r, 5)) // GIS tarda un poco
      return 'nuevo'
    })
    const res = await Promise.all(Array.from({ length: 10 }, () => getRows('Movimientos')))
    expect(llamadas).toBe(1)
    expect(res.every((r) => r.length === 1 && r[0].id === 'm1')).toBe(true)
    expect(haySesionVencida()).toBe(false)
  })

  it('un refresco fallido → 1 solo refresco, 1 solo aviso de sesión vencida, error "sesion" para todos', async () => {
    archivo([filaMov('m1', '100')])
    con401ParaTokenViejo('viejo')
    const refrescador = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 5))
      return null
    })
    const aviso = vi.fn()
    registrarRefrescador(refrescador)
    registrarAlVencerSesion(aviso)
    const res = await Promise.allSettled(Array.from({ length: 10 }, () => getRows('Movimientos')))
    expect(refrescador).toHaveBeenCalledTimes(1)
    expect(aviso).toHaveBeenCalledTimes(1)
    expect(res.every((r) => r.status === 'rejected' && r.reason.codigo === 'sesion')).toBe(true)
    expect(haySesionVencida()).toBe(true)
  })

  it('con la sesión vencida, una escritura falla al instante sin llamar a Google ni reintentar', async () => {
    archivo([])
    con401ParaTokenViejo('viejo')
    registrarRefrescador(async () => null)
    await getRows('Movimientos').catch(() => undefined) // vence la sesión
    g.peticiones = []
    const err = await appendRow('Bolsillos', { id: 'b', nombre: 'x' } as never).catch((e) => e)
    expect(err.codigo).toBe('sesion')
    expect(err.message).toBe(MENSAJES_ERROR.sesion_vencida)
    expect(g.peticiones).toHaveLength(0)
    expect(g.filas('sp', 'Bolsillos')).toHaveLength(1)
  })

  it('al reconectar (token nuevo) la sesión deja de estar vencida y todo vuelve a funcionar', async () => {
    archivo([filaMov('m1', '100')])
    con401ParaTokenViejo('viejo')
    registrarRefrescador(async () => null)
    await getRows('Movimientos').catch(() => undefined)
    expect(haySesionVencida()).toBe(true)
    setAccessToken('reconectado')
    expect(haySesionVencida()).toBe(false)
    expect(await getRows('Movimientos')).toHaveLength(1)
  })
})

// ---------------------------------------------------------------------------
// C-05 / C-08
// ---------------------------------------------------------------------------

describe('lectura en un solo batchGet sin formato (C-05, C-08)', () => {
  it('todas las hojas del store en 1 petición values:batchGet con UNFORMATTED_VALUE', async () => {
    g.crearArchivo('sp', Object.fromEntries(HOJAS_DEL_STORE.map((h) => [h, [['id']]])))
    __pruebas.fijarSpreadsheet('sp', 'u')
    const d = await leerHojas(HOJAS_DEL_STORE)
    expect(g.peticiones).toHaveLength(1)
    const url = decodeURIComponent(g.peticiones[0].url)
    expect(url).toContain('values:batchGet')
    expect(url).toContain('valueRenderOption=UNFORMATTED_VALUE')
    expect(url).toContain('dateTimeRenderOption=FORMATTED_STRING')
    for (const h of HOJAS_DEL_STORE) expect(url).toContain(`ranges=${h}`)
    expect(Object.keys(d).sort()).toEqual([...HOJAS_DEL_STORE].sort())
  })

  it('números guardados como texto y como número real se leen igual', async () => {
    archivo([filaMov('m1', '1500000'), filaMov('m2', 1500000 as unknown as string)])
    const movs = await getRows('Movimientos')
    expect(movs.map((m) => m.monto)).toEqual([1500000, 1500000])
    expect(obtenerAvisosCeldas()).toEqual([])
  })

  it('un id o una fecha que parecen número siguen siendo texto', async () => {
    archivo([
      filaMov(12345 as unknown as string, '1', { fecha: 20260301, descripcion: 42, grupo_id: 7 }),
    ])
    const [m] = await getRows('Movimientos')
    expect(m.id).toBe('12345')
    expect(typeof m.id).toBe('string')
    expect(m.fecha).toBe('20260301')
    expect(m.descripcion).toBe('42')
    expect(m.grupo_id).toBe('7')
  })

  it('booleanos: true real y "TRUE" texto', async () => {
    archivo([
      filaMov('a', '1', { conciliado: true }),
      filaMov('b', '1', { conciliado: 'TRUE' }),
      filaMov('c', '1', { conciliado: ' true ' }),
      filaMov('d', '1', { conciliado: false }),
      filaMov('e', '1', { conciliado: '' }),
    ])
    const movs = await getRows('Movimientos')
    expect(movs.map((m) => m.conciliado)).toEqual([true, true, true, false, false])
  })

  it('"1.500.000" da 0 como antes, pero con aviso visible (consola una vez + contador)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    archivo([filaMov('m1', '1.500.000'), filaMov('m2', '$ 50.000'), filaMov('m3', '')])
    const movs = await getRows('Movimientos')
    expect(movs.map((m) => m.monto)).toEqual([0, 0, 0]) // vacío → 0 en silencio
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('Movimientos: 2 celda(s)')
    expect(String(warn.mock.calls[0][0])).toContain('fila 2, monto = "1.500.000"')
    expect(obtenerAvisosCeldas()).toEqual([
      {
        hoja: 'Movimientos',
        celdas: 2,
        ejemplos: [
          { fila: 2, columna: 'monto', valor: '1.500.000' },
          { fila: 3, columna: 'monto', valor: '$ 50.000' },
        ],
      },
    ])
    // Una segunda lectura con lo mismo no repite el aviso en consola.
    await getRows('Movimientos')
    expect(warn).toHaveBeenCalledTimes(1)
    // Al corregirlo, el contador vuelve a 0.
    g.filas('sp', 'Movimientos')[1][3] = '1500000'
    g.filas('sp', 'Movimientos')[2][3] = '50000'
    await getRows('Movimientos')
    expect(obtenerAvisosCeldas()).toEqual([])
  })
})

describe('índice id → fila (C-05)', () => {
  const movs = () => Array.from({ length: 20 }, (_, i) => filaMov(`m${i}`, String(i)))

  it('tras leer, actualizar no relee la columna A: comprueba solo la celda y escribe', async () => {
    archivo(movs())
    const [, , m2] = await getRows('Movimientos')
    g.peticiones = []
    await updateRowById('Movimientos', 'm2', { ...m2, monto: 999 })
    const urls = g.peticiones.map((p) => `${p.metodo} ${decodeURIComponent(p.url)}`)
    expect(urls).toHaveLength(2)
    expect(urls[0]).toContain('values:batchGet?ranges=Movimientos!A4')
    expect(urls[0]).not.toContain('A:A')
    expect(urls[1]).toMatch(/^PUT .*Movimientos!A4/)
    expect(g.filas('sp', 'Movimientos')[3][3]).toBe('999')
  })

  it('la escritura invalida el índice: la siguiente ubica con la columna A', async () => {
    archivo(movs())
    const filas = await getRows('Movimientos')
    await updateRowById('Movimientos', 'm2', { ...filas[2], monto: 1 })
    g.peticiones = []
    await updateRowById('Movimientos', 'm3', { ...filas[3], monto: 2 })
    expect(decodeURIComponent(g.peticiones[0].url)).toContain('Movimientos!A:A')
  })

  it('índice desactualizado (otro dispositivo insertó arriba): la guardia re-ubica y no pisa otra fila', async () => {
    archivo(movs())
    const filas = await getRows('Movimientos')
    g.filas('sp', 'Movimientos').splice(1, 0, filaMov('ajena', '7'))
    await updateRowById('Movimientos', 'm2', { ...filas[2], monto: 555 })
    const hoja = g.filas('sp', 'Movimientos')
    expect(hoja[1][0]).toBe('ajena')
    expect(hoja[1][3]).toBe('7')
    expect(hoja.find((f) => f[0] === 'm2')![3]).toBe('555')
    expect(hoja.find((f) => f[0] === 'm1')![3]).toBe('1')
  })

  it('índice desactualizado (otro dispositivo borró la fila): conflicto, nada escrito', async () => {
    archivo(movs())
    const filas = await getRows('Movimientos')
    g.filas('sp', 'Movimientos').splice(3, 1) // borra m2
    g.peticiones = []
    const err = await updateRowById('Movimientos', 'm2', filas[2]).catch((e) => e)
    expect(err.codigo).toBe('conflicto')
    expect(g.escrituras()).toHaveLength(0)
  })

  it('borrar con índice: comprueba la celda y borra; un id que ya no está no es error', async () => {
    archivo(movs())
    await getRows('Movimientos')
    await deleteRowById('Movimientos', 'm5')
    expect(g.filas('sp', 'Movimientos').some((f) => f[0] === 'm5')).toBe(false)
    await getRows('Movimientos')
    g.filas('sp', 'Movimientos').splice(1, 1) // otro borra m0
    expect(await deleteRowById('Movimientos', 'm0')).toBe(false)
    expect(g.filas('sp', 'Movimientos')).toHaveLength(19)
  })

  it('un id repetido en el índice nunca se usa como pista', async () => {
    archivo([...movs(), filaMov('m4', '44')])
    const filas = await getRows('Movimientos')
    const err = await updateRowById('Movimientos', 'm4', filas[4]).catch((e) => e)
    expect(err.codigo).toBe('conflicto')
    expect(g.escrituras()).toHaveLength(0)
  })
})
