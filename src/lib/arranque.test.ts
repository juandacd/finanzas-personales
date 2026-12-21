/**
 * Fase 4a: semilla neutra (A-01) y arranque sin duplicados (A-02), con el
 * Google falso (Sheets + Drive files.list/get/patch). Nunca una hoja real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __pruebas,
  conectarSpreadsheetId,
  crearHojaNueva,
  datosIniciales,
  extraerIdHoja,
  getRows,
  prepararArranque,
  resetDatos,
  setAccessToken,
} from './sheets'
import { calcularSaldosDesde, cuadreDesde } from './calculos'
import { GoogleFalso, localStorageFalso } from './pruebas/googleFalso'
import type { BolsilloRow, CategoriaRow, ConfigRow, CuentaRow } from '@/types/sheets'

let g: GoogleFalso
const CLAVE = 'mf_spreadsheet_id:u'

/** Peticiones a files.list. */
const listados = () => g.peticiones.filter((p) => /\/drive\/v3\/files\?/.test(p.url))
/** Peticiones que crean un spreadsheet. */
const creaciones = () =>
  g.peticiones.filter((p) => p.metodo === 'POST' && /\/v4\/spreadsheets$/.test(p.url.split('?')[0]))

/** Simula otro dispositivo / navegador / incógnito: sin id guardado ni memoria. */
function otroDispositivo() {
  vi.stubGlobal('localStorage', localStorageFalso())
  resetDatos()
  g.peticiones = []
}

/** Copia de todas las pestañas de un archivo (para comprobar que no cambió). */
const foto = (id: string) =>
  JSON.stringify([...g.archivos.get(id)!.pestanas.entries()].map(([t, p]) => [t, p.filas]))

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

// ---------------------------------------------------------------------------
// A-01
// ---------------------------------------------------------------------------

describe('semilla neutra (A-01)', () => {
  const d = () => datosIniciales() as unknown as {
    Bolsillos: BolsilloRow[]
    Cuentas: CuentaRow[]
    Categorias: CategoriaRow[]
    Config: ConfigRow[]
  }

  it('un solo bolsillo de gasto "Gastos del día a día" al 100 %', () => {
    const { Bolsillos } = d()
    expect(Bolsillos).toHaveLength(1)
    expect(Bolsillos.filter((b) => b.tipo === 'gasto')).toHaveLength(1)
    expect(Bolsillos[0]).toMatchObject({ nombre: 'Gastos del día a día', porcentaje: 100, tipo: 'gasto', activo: true })
    expect(Bolsillos.reduce((a, b) => a + b.porcentaje, 0)).toBe(100)
  })

  it('cuentas "Cuenta principal" (banco) y "Efectivo"; categorías y Config', () => {
    const { Cuentas, Categorias, Config } = d()
    expect(Cuentas.map((c) => [c.nombre, c.tipo])).toEqual([
      ['Cuenta principal', 'banco'],
      ['Efectivo', 'efectivo'],
    ])
    expect(Categorias.filter((c) => c.tipo === 'egreso')).toHaveLength(7)
    expect(Categorias.filter((c) => c.tipo === 'ingreso').map((c) => c.nombre)).toEqual(['Salario', 'Ingreso extra'])
    const cfg = Object.fromEntries(Config.map((c) => [c.clave, c.valor]))
    expect(cfg.moneda).toBe('COP')
    expect(cfg.ciclo).toBe('mensual')
  })

  it('sin Diezmo, Ofrenda ni Bancolombia', () => {
    const texto = JSON.stringify(d())
    for (const palabra of ['Diezmo', 'Ofrenda', 'Bancolombia']) expect(texto).not.toContain(palabra)
  })

  it('una hoja nueva queda cuadrada: saldos en 0 y porcentajes que suman 100', async () => {
    await crearHojaNueva('u')
    const [bolsillos, cuentas, movimientos] = await Promise.all([
      getRows('Bolsillos'),
      getRows('Cuentas'),
      getRows('Movimientos'),
    ])
    const saldos = calcularSaldosDesde(bolsillos, cuentas, movimientos)
    expect(cuadreDesde(saldos)).toEqual({ totalCuentas: 0, totalBolsillos: 0, cuadrado: true, diferencia: 0 })
    expect(bolsillos.reduce((a, b) => a + b.porcentaje, 0)).toBe(100)
  })
})

// ---------------------------------------------------------------------------
// A-02
// ---------------------------------------------------------------------------

describe('arranque sin duplicados (A-02)', () => {
  it('id guardado y válido → ninguna búsqueda en Drive (cero llamadas extra)', async () => {
    const id = await crearHojaNueva('u')
    resetDatos()
    g.peticiones = []
    expect(await prepararArranque('u')).toEqual({ tipo: 'listo', id })
    expect(listados()).toHaveLength(0)
    expect(g.peticiones).toHaveLength(3) // verificar archivo, pestañas, encabezados
  })

  it('sin id + 0 hojas → pregunta, y no crea nada hasta que el usuario elige', async () => {
    const r = await prepararArranque('u')
    expect(r).toEqual({ tipo: 'eleccion', archivos: [], motivo: 'ninguna' })
    expect(g.archivos.size).toBe(0)
    expect(g.escrituras()).toHaveLength(0)
    // "No, es mi primera vez" → crea exactamente una.
    const id = await crearHojaNueva('u')
    expect(g.archivos.size).toBe(1)
    expect(localStorage.getItem(CLAVE)).toBe(id)
  })

  it('sin id + 1 hoja → la conecta sola, sin crear otra y sin modificarla', async () => {
    const id = await crearHojaNueva('u')
    g.filas(id, 'Movimientos').push(['m1', '2026-01-01', 'egreso', '5000'])
    const antes = foto(id)
    otroDispositivo()

    const r = await prepararArranque('u')
    expect(r.tipo).toBe('listo')
    if (r.tipo !== 'listo') return
    expect(r.id).toBe(id)
    expect(r.conectadaAutomaticamente).toMatchObject({ id, nombre: 'Mis Finanzas - Datos' })
    expect(creaciones()).toHaveLength(0)
    expect(g.archivos.size).toBe(1)
    expect(localStorage.getItem(CLAVE)).toBe(id)
    expect(g.escrituras()).toHaveLength(0)
    expect(foto(id)).toBe(antes)
  })

  it('sin id + 2 hojas → pregunta con nombre y fecha; nada se crea ni se toca', async () => {
    g.crearArchivo('vieja', { Movimientos: [['id'], ['a']] }, { modificado: '2025-03-01T10:00:00Z' })
    g.crearArchivo('nueva', { Movimientos: [['id'], ['b']] }, { modificado: '2026-11-12T10:00:00Z' })
    const antes = [foto('vieja'), foto('nueva')]
    const r = await prepararArranque('u')
    expect(r.tipo).toBe('eleccion')
    if (r.tipo !== 'eleccion') return
    expect(r.motivo).toBe('varias')
    expect(r.archivos.map((a) => [a.id, a.modificado])).toEqual([
      ['nueva', '2026-11-12T10:00:00Z'],
      ['vieja', '2025-03-01T10:00:00Z'],
    ])
    expect(g.escrituras()).toHaveLength(0)
    expect([foto('vieja'), foto('nueva')]).toEqual(antes)
    expect(g.archivos.size).toBe(2)
  })

  it('al elegir una de varias, solo esa se usa; la otra queda intacta', async () => {
    g.crearArchivo('hoja-vieja-0123456789', { Movimientos: [['id'], ['a']] }, { modificado: '2025-03-01T10:00:00Z' })
    g.crearArchivo('hoja-nueva-0123456789', { Movimientos: [['id'], ['b']] }, { modificado: '2026-11-12T10:00:00Z' })
    const antesVieja = foto('hoja-vieja-0123456789')
    await conectarSpreadsheetId('u', 'hoja-nueva-0123456789')
    expect(localStorage.getItem(CLAVE)).toBe('hoja-nueva-0123456789')
    expect(foto('hoja-vieja-0123456789')).toBe(antesVieja)
  })

  it('las hojas etiquetadas por la app van primero aunque sean más viejas', async () => {
    g.crearArchivo('sin-etiqueta', {}, { modificado: '2026-12-01T00:00:00Z' })
    g.crearArchivo('etiquetada', {}, { modificado: '2026-01-01T00:00:00Z', appProperties: { app: 'mis-finanzas' } })
    const r = await prepararArranque('u')
    if (r.tipo !== 'eleccion') throw new Error(r.tipo)
    expect(r.archivos.map((a) => [a.id, a.etiquetado])).toEqual([
      ['etiquetada', true],
      ['sin-etiqueta', false],
    ])
  })

  it('una hoja renombrada pero etiquetada también se encuentra', async () => {
    g.crearArchivo('renombrada', {}, { titulo: 'Plata 2026', appProperties: { app: 'mis-finanzas' } })
    const r = await prepararArranque('u')
    expect(r).toMatchObject({ tipo: 'listo', id: 'renombrada' })
  })

  it('las hojas en la papelera no cuentan', async () => {
    g.crearArchivo('borrada', {}, { trashed: true })
    expect(await prepararArranque('u')).toMatchObject({ tipo: 'eleccion', motivo: 'ninguna' })
  })

  it.each([
    ['403', () => ({ status: 403, body: { error: { message: 'insufficientPermissions' } } })],
    ['500', () => ({ status: 500 })],
    ['red', () => {
      throw new TypeError('Failed to fetch')
    }],
  ])('si la búsqueda falla (%s) → pantalla de pregunta, sin crear', async (_n, falla) => {
    g.crearArchivo('existente', {})
    g.interceptor = (p) => (/\/drive\/v3\/files\?/.test(p.url) ? falla() : undefined)
    const r = await prepararArranque('u')
    expect(r).toMatchObject({ tipo: 'eleccion', archivos: [], motivo: 'fallo' })
    expect(creaciones()).toHaveLength(0)
    expect(g.escrituras()).toHaveLength(0)
  })

  it('id guardado pero la hoja está en la papelera → busca en Drive y encuentra la otra', async () => {
    g.crearArchivo('en-papelera', {}, { trashed: true })
    g.crearArchivo('buena', { Movimientos: [['id'], ['m']] })
    localStorage.setItem(CLAVE, 'en-papelera')
    const r = await prepararArranque('u')
    expect(listados()).toHaveLength(1)
    expect(r).toMatchObject({ tipo: 'listo', id: 'buena' })
    expect(localStorage.getItem(CLAVE)).toBe('buena')
  })

  it('una hoja nueva se etiqueta con appProperties (para encontrarla después)', async () => {
    const id = await crearHojaNueva('u')
    expect(g.archivos.get(id)!.appProperties).toEqual({ app: 'mis-finanzas' })
  })

  it('si la etiqueta falla, la creación igual termina bien', async () => {
    g.interceptor = (p) => (p.metodo === 'PATCH' ? { status: 403 } : undefined)
    const id = await crearHojaNueva('u')
    expect(g.archivos.get(id)!.appProperties).toEqual({})
    expect(g.filas(id, 'Bolsillos').length).toBeGreaterThan(1)
    expect(localStorage.getItem(CLAVE)).toBe(id)
  })
})

describe('pegar enlace o id (A-02)', () => {
  const ID = '1AbC_def-GHIjklMNOpqrSTUvwxYZ0123456789'

  it.each([
    [`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`, ID],
    [`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing`, ID],
    [`https://docs.google.com/spreadsheets/u/1/d/${ID}/`, ID],
    [`  ${ID}  `, ID],
    ['hola mundo', null],
    ['https://example.com/', null],
    ['', null],
  ])('extraerIdHoja(%j) → %j', (texto, esperado) => {
    expect(extraerIdHoja(texto)).toBe(esperado)
  })

  it('conectar con la URL completa funciona', async () => {
    g.crearArchivo(ID, { Movimientos: [['id']] })
    await conectarSpreadsheetId('u', `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`)
    expect(localStorage.getItem(CLAVE)).toBe(ID)
  })

  it('una hoja que no existe o no es de la app da un mensaje honesto', async () => {
    await expect(conectarSpreadsheetId('u', `https://docs.google.com/spreadsheets/d/${ID}/edit`)).rejects.toThrow(
      /Solo se pueden conectar hojas creadas por Mis Finanzas/,
    )
    await expect(conectarSpreadsheetId('u', 'no es un enlace')).rejects.toThrow(/no parece un enlace/)
  })
})
