/**
 * Pruebas de la capa de datos con un Google Sheets falso en memoria (fetch
 * simulado). Nunca tocan una hoja real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __pruebas,
  actualizarCamposPorId,
  appendRow,
  deleteRow,
  deleteRowById,
  deleteRowsByIds,
  detalleError,
  ErrorApi,
  getRows,
  getSpreadsheetIdPara,
  guardarHistorialCiclo,
  crearHojaNueva,
  prepararArranque,
  MENSAJES_ERROR,
  registrarRefrescador,
  reinsertarSiFaltan,
  resetDatos,
  setAccessToken,
  sincronizarEncabezados,
  updateRow,
  updateRowById,
} from './sheets'
import { GoogleFalso, localStorageFalso, type Peticion } from './pruebas/googleFalso'

/** Arranque con id guardado: debe quedar 'listo' (devuelve el id). */
async function arrancarListo(userId: string): Promise<string> {
  const r = await prepararArranque(userId)
  if (r.tipo !== 'listo') throw new Error(`se esperaba 'listo', llegó ${r.tipo}`)
  return r.id
}

const ENC_BOLSILLOS = ['id', 'nombre', 'porcentaje', 'tipo', 'color', 'saldo_inicial', 'activo']
const ENC_CUENTAS_MIN = ['id', 'nombre']

let g: GoogleFalso

/** Archivo de prueba con Bolsillos, Cuentas y Config. */
function archivoBase(id = 'sp-x') {
  g.crearArchivo(id, {
    Bolsillos: [
      ENC_BOLSILLOS,
      ['b1', 'Gastos', '50', 'gasto', '#111', '100', 'TRUE'],
      ['b2', 'Ahorro', '30', 'ahorro', '#222', '200', 'TRUE'],
      ['b3', 'Ocio', '20', 'gasto', '#333', '300', 'TRUE'],
    ],
    Cuentas: [ENC_CUENTAS_MIN, ['c1', 'Banco']],
    Config: [
      ['clave', 'valor'],
      ['ciclo', 'mensual'],
      ['dia_pago', '30'],
    ],
  })
  __pruebas.fijarSpreadsheet(id, 'u1')
  return id
}

function bolsillo(id: string, nombre: string, saldo = 0) {
  return { id, nombre, porcentaje: 0, tipo: 'gasto' as const, color: '#000', saldo_inicial: saldo, activo: true }
}

/** Un fetch que nunca responde hasta que lo abortan (simula Google colgado). */
function fetchColgado(): typeof fetch {
  return ((_url: string, init: RequestInit = {}) =>
    new Promise<Response>((_, rechazar) => {
      init.signal?.addEventListener('abort', () =>
        rechazar(new DOMException('The operation was aborted.', 'AbortError')),
      )
    })) as unknown as typeof fetch
}

beforeEach(() => {
  g = new GoogleFalso()
  vi.stubGlobal('fetch', g.fetch)
  vi.stubGlobal('localStorage', localStorageFalso())
  __pruebas.reiniciar()
  __pruebas.fijarEspera(async () => {})
  setAccessToken('token-1')
})

afterEach(() => {
  vi.unstubAllGlobals()
  __pruebas.reiniciar()
})

// ---------------------------------------------------------------------------
// C-07: reintentos, timeout, sin conexión y mensajes
// ---------------------------------------------------------------------------

describe('política de reintentos', () => {
  it('GET: reintenta ante error de red y luego funciona', async () => {
    archivoBase()
    let fallos = 0
    g.interceptor = () => {
      if (fallos < 2) {
        fallos++
        throw new TypeError('Failed to fetch')
      }
    }
    const filas = await getRows('Bolsillos')
    expect(filas).toHaveLength(3)
    expect(g.peticiones).toHaveLength(3)
  })

  it('GET: reintenta ante 429 y 5xx, máximo 3 intentos', async () => {
    archivoBase()
    g.interceptor = (_p, n) => ({ status: n === 1 ? 429 : 503, body: { error: 'x' } })
    const err = await getRows('Bolsillos').catch((e) => e)
    expect(err).toBeInstanceOf(ErrorApi)
    expect(err.codigo).toBe('servidor')
    expect(g.peticiones).toHaveLength(3)
  })

  it('GET: tras 3 errores de red, "Sin conexión" con el detalle técnico', async () => {
    archivoBase()
    g.interceptor = () => {
      throw new TypeError('Failed to fetch')
    }
    const err = await getRows('Bolsillos').catch((e) => e)
    expect(err.codigo).toBe('sin_conexion')
    expect(err.message).toBe(MENSAJES_ERROR.sin_conexion)
    expect(err.detalle).toContain('Failed to fetch')
    expect(err.cause).toBeInstanceOf(TypeError)
    expect(g.peticiones).toHaveLength(3)
  })

  it('el backoff crece exponencialmente con jitter', async () => {
    archivoBase()
    const esperas: number[] = []
    __pruebas.fijarEspera(async (ms) => void esperas.push(ms))
    g.interceptor = () => ({ status: 500 })
    await getRows('Bolsillos').catch(() => undefined)
    expect(esperas).toHaveLength(2)
    expect(esperas[0]).toBeGreaterThanOrEqual(400)
    expect(esperas[0]).toBeLessThanOrEqual(700)
    expect(esperas[1]).toBeGreaterThanOrEqual(800)
    expect(esperas[1]).toBeLessThanOrEqual(1100)
  })

  it('escritura: NO se reintenta ante 5xx (un append repetido duplicaría)', async () => {
    archivoBase()
    g.interceptor = () => ({ status: 500 })
    const err = await appendRow('Bolsillos', bolsillo('b9', 'Nuevo')).catch((e) => e)
    expect(err.codigo).toBe('servidor')
    expect(g.peticiones).toHaveLength(1)
  })

  it('escritura: NO se reintenta ante error de red; error "incierto"', async () => {
    archivoBase()
    g.interceptor = () => {
      throw new TypeError('Failed to fetch')
    }
    const err = await appendRow('Bolsillos', bolsillo('b9', 'Nuevo')).catch((e) => e)
    expect(err.codigo).toBe('incierto')
    expect(err.message).toBe(MENSAJES_ERROR.incierto_red)
    expect(g.peticiones).toHaveLength(1)
  })

  it('escritura: SÍ se reintenta ante 429 y se escribe una sola vez', async () => {
    archivoBase()
    g.interceptor = (p, n) => (n === 1 && p.metodo === 'POST' ? { status: 429 } : undefined)
    await appendRow('Bolsillos', bolsillo('b9', 'Nuevo'))
    expect(g.peticiones).toHaveLength(2)
    expect(g.filas('sp-x', 'Bolsillos').filter((f) => f[0] === 'b9')).toHaveLength(1)
  })

  it('escritura: 429 persistente → "Demasiadas solicitudes" tras 3 intentos', async () => {
    archivoBase()
    g.interceptor = () => ({ status: 429 })
    const err = await appendRow('Bolsillos', bolsillo('b9', 'Nuevo')).catch((e) => e)
    expect(err.message).toBe(MENSAJES_ERROR.limite)
    expect(g.peticiones).toHaveLength(3)
  })

  it('timeout de una lectura: reintenta y luego "Google tardó demasiado"', async () => {
    archivoBase()
    __pruebas.fijarTimeout(5)
    vi.stubGlobal('fetch', fetchColgado())
    const err = await getRows('Bolsillos').catch((e) => e)
    expect(err.codigo).toBe('tiempo_agotado')
    expect(err.message).toMatch(/Google tardó demasiado/)
  })

  it('timeout de una escritura: NO reintenta y avisa que pudo o no guardarse', async () => {
    archivoBase()
    __pruebas.fijarTimeout(5)
    let llamadas = 0
    const colgado = fetchColgado()
    vi.stubGlobal('fetch', (u: string, i: RequestInit) => {
      llamadas++
      return colgado(u, i)
    })
    const err = await appendRow('Bolsillos', bolsillo('b9', 'Nuevo')).catch((e) => e)
    expect(llamadas).toBe(1)
    expect(err.codigo).toBe('incierto')
    expect(err.message).toBe(MENSAJES_ERROR.incierto_tiempo)
    expect(err.message).toMatch(/no sabemos si el cambio se guardó/)
    expect(err.message).toMatch(/revisa antes de intentarlo de nuevo/)
  })

  it('401: refresca el token una vez y repite (también en escrituras)', async () => {
    archivoBase()
    const refrescar = vi.fn(async () => 'token-2')
    registrarRefrescador(refrescar)
    const auth: string[] = []
    const base = g.fetch
    vi.stubGlobal('fetch', (u: string, i: RequestInit = {}) => {
      auth.push(String((i.headers as Record<string, string>).Authorization))
      return auth.length === 1 ? Promise.resolve(new Response('', { status: 401 })) : base(u, i)
    })
    await appendRow('Bolsillos', bolsillo('b9', 'Nuevo'))
    expect(refrescar).toHaveBeenCalledTimes(1)
    expect(auth).toEqual(['Bearer token-1', 'Bearer token-2'])
    expect(g.filas('sp-x', 'Bolsillos').filter((f) => f[0] === 'b9')).toHaveLength(1)
  })

  it('sin conexión (navigator.onLine = false): error inmediato, sin llamar a Google', async () => {
    archivoBase()
    vi.stubGlobal('navigator', { onLine: false })
    const err = await getRows('Bolsillos').catch((e) => e)
    expect(err.codigo).toBe('sin_conexion')
    expect(err.message).toMatch(/^Sin conexión/)
    expect(g.peticiones).toHaveLength(0)
  })

  it.each([
    [403, '{"error":{"status":"PERMISSION_DENIED"}}', MENSAJES_ERROR.permiso],
    [404, '{"error":{"code":404}}', MENSAJES_ERROR.no_existe],
    [429, '', MENSAJES_ERROR.limite],
    [403, '{"error":{"reason":"rateLimitExceeded"}}', MENSAJES_ERROR.limite],
  ])('mensaje humano para HTTP %i (%s)', async (status, cuerpo, mensaje) => {
    archivoBase()
    vi.stubGlobal('fetch', async () => new Response(cuerpo, { status }))
    const err = await appendRow('Bolsillos', bolsillo('b9', 'x')).catch((e) => e)
    expect(err.message).toBe(mensaje)
    // El detalle técnico queda para Diagnóstico.
    expect(err.detalle).toContain(`HTTP ${status}`)
    expect(detalleError(err)).toContain('Detalle: HTTP')
  })
})

// ---------------------------------------------------------------------------
// C-06: guardia de concurrencia
// ---------------------------------------------------------------------------

describe('guardia de concurrencia', () => {
  it('camino normal: updateRowById usa 2 llamadas (ubicar + escribir)', async () => {
    archivoBase()
    await updateRowById('Bolsillos', 'b2', bolsillo('b2', 'Ahorro 2', 200))
    expect(g.peticiones.map((p) => p.metodo)).toEqual(['GET', 'PUT'])
    expect(g.filas('sp-x', 'Bolsillos')[2][1]).toBe('Ahorro 2')
  })

  it('camino normal: deleteRowById usa 3 llamadas la primera vez y 2 con el gid en caché', async () => {
    archivoBase()
    await deleteRowById('Bolsillos', 'b3')
    expect(g.peticiones).toHaveLength(3)
    g.peticiones = []
    await deleteRowById('Bolsillos', 'b2')
    expect(g.peticiones).toHaveLength(2)
    expect(g.filas('sp-x', 'Bolsillos').map((f) => f[0])).toEqual(['id', 'b1'])
  })

  it('una fila que se movió entre la lectura y la escritura no se sobrescribe', async () => {
    archivoBase()
    const filas = await getRows('Bolsillos')
    const fila = filas.findIndex((b) => b.id === 'b2') + 2 // fila 3
    // Otro dispositivo borra b1: b2 sube a la fila 2 y b3 queda en la 3.
    g.filas('sp-x', 'Bolsillos').splice(1, 1)
    await updateRow('Bolsillos', fila, { ...filas[1], nombre: 'Cambiado' }, 'b2')
    const hoja = g.filas('sp-x', 'Bolsillos')
    expect(hoja[1].slice(0, 2)).toEqual(['b2', 'Cambiado'])
    expect(hoja[2].slice(0, 2)).toEqual(['b3', 'Ocio']) // intacta
  })

  it('borrar por número de fila con id esperado: si se movió, borra la correcta', async () => {
    archivoBase()
    g.filas('sp-x', 'Bolsillos').splice(1, 0, ['b0', 'Nuevo arriba'])
    await deleteRow('Bolsillos', 3, 'b2') // b2 ahora está en la 4
    expect(g.filas('sp-x', 'Bolsillos').map((f) => f[0])).toEqual(['id', 'b0', 'b1', 'b3'])
  })

  it('una fila borrada por otro dispositivo → "Los datos cambiaron en otro dispositivo"', async () => {
    archivoBase()
    g.filas('sp-x', 'Bolsillos').splice(2, 1) // borra b2
    const e1 = await updateRowById('Bolsillos', 'b2', bolsillo('b2', 'x')).catch((e) => e)
    expect(e1.codigo).toBe('conflicto')
    expect(e1.message).toBe('Los datos cambiaron en otro dispositivo, recarga la app.')
    const e2 = await updateRow('Bolsillos', 3, bolsillo('b2', 'x'), 'b2').catch((e) => e)
    expect(e2.codigo).toBe('conflicto')
    const e3 = await deleteRow('Bolsillos', 3, 'b2').catch((e) => e)
    expect(e3.codigo).toBe('conflicto')
    expect(g.escrituras()).toHaveLength(0)
    expect(g.filas('sp-x', 'Bolsillos').map((f) => f[0])).toEqual(['id', 'b1', 'b3'])
  })

  it('un id repetido es ambiguo: no se escribe', async () => {
    archivoBase()
    g.filas('sp-x', 'Bolsillos').push(['b2', 'Duplicado'])
    const err = await updateRowById('Bolsillos', 'b2', bolsillo('b2', 'x')).catch((e) => e)
    expect(err.codigo).toBe('conflicto')
    expect(g.escrituras()).toHaveLength(0)
  })

  it('deleteRowsByIds borra en orden descendente y omite ids ausentes', async () => {
    archivoBase()
    await deleteRowsByIds('Bolsillos', ['b1', 'b3', 'no-existe'])
    const lote = g.escrituras().slice(-1)[0] as Peticion
    const inicios = (lote.cuerpo as { requests: { deleteDimension: { range: { startIndex: number } } }[] })
      .requests.map((r) => r.deleteDimension.range.startIndex)
    expect(inicios).toEqual([3, 1])
    expect(g.filas('sp-x', 'Bolsillos').map((f) => f[0])).toEqual(['id', 'b2'])
  })

  it('guardarHistorialCiclo: si Config se movió entre lectura y escritura, re-ubica', async () => {
    archivoBase()
    let insertado = false
    g.interceptor = (p) => {
      // Justo después de leer Config, otro dispositivo inserta una fila arriba.
      if (!insertado && p.metodo === 'GET' && p.url.includes('values:batchGet')) {
        insertado = true
        g.filas('sp-x', 'Config').splice(1, 0, ['otra', 'x'])
      }
    }
    await guardarHistorialCiclo([
      { desde: '2020-01-01', ciclo: 'quincenal', dia_pago: null, ventana_pago_dias: null, nota: '' },
    ])
    const cfg = g.filas('sp-x', 'Config')
    expect(cfg[1]).toEqual(['otra', 'x']) // la fila ajena no se pisó
    expect(cfg.find((f) => f[0] === 'ciclo')?.[1]).toBe('quincenal')
    expect(cfg.filter((f) => f[0] === 'ciclo')).toHaveLength(1)
    expect(cfg.find((f) => f[0] === 'historial_ciclo')?.[1]).toContain('quincenal')
  })
})

// ---------------------------------------------------------------------------
// C-03: actualizarCamposPorId (saldos iniciales)
// ---------------------------------------------------------------------------

describe('actualizarCamposPorId', () => {
  it('escribe solo las celdas indicadas, en 1 lectura + 1 escritura', async () => {
    archivoBase()
    await actualizarCamposPorId('Bolsillos', [
      { id: 'b1', valores: { saldo_inicial: 111 } },
      { id: 'b3', valores: { saldo_inicial: 333 } },
    ])
    expect(g.peticiones.map((p) => p.metodo)).toEqual(['GET', 'POST'])
    const data = (g.peticiones[1].cuerpo as { data: { range: string }[] }).data
    expect(data.map((d) => d.range)).toEqual(['Bolsillos!F2', 'Bolsillos!F4'])
    const hoja = g.filas('sp-x', 'Bolsillos')
    expect(hoja[1]).toEqual(['b1', 'Gastos', '50', 'gasto', '#111', '111', 'TRUE'])
    expect(hoja[3]).toEqual(['b3', 'Ocio', '20', 'gasto', '#333', '333', 'TRUE'])
  })

  it('bolsillo borrado en otro lado y luego guardar: no lo resucita ni pisa otro', async () => {
    archivoBase()
    const antes = await getRows('Bolsillos') // lo que la pantalla tenía cargado
    g.filas('sp-x', 'Bolsillos').splice(2, 1) // otro dispositivo borra b2
    const err = await actualizarCamposPorId(
      'Bolsillos',
      antes.map((b) => ({ id: b.id, valores: { saldo_inicial: 999 } })),
    ).catch((e) => e)
    expect(err.codigo).toBe('conflicto')
    expect(g.escrituras()).toHaveLength(0) // nada a medias
    expect(g.filas('sp-x', 'Bolsillos')).toEqual([
      ENC_BOLSILLOS,
      ['b1', 'Gastos', '50', 'gasto', '#111', '100', 'TRUE'],
      ['b3', 'Ocio', '20', 'gasto', '#333', '300', 'TRUE'],
    ])
  })

  it('bolsillo renombrado en otro lado: guardar el saldo conserva el nombre nuevo', async () => {
    archivoBase()
    g.filas('sp-x', 'Bolsillos')[2][1] = 'Ahorro renombrado'
    g.filas('sp-x', 'Bolsillos').splice(1, 0, ['b0', 'Insertado arriba'])
    await actualizarCamposPorId('Bolsillos', [{ id: 'b2', valores: { saldo_inicial: 5 } }])
    const b2 = g.filas('sp-x', 'Bolsillos').find((f) => f[0] === 'b2')!
    expect(b2[1]).toBe('Ahorro renombrado')
    expect(b2[5]).toBe('5')
    expect(g.filas('sp-x', 'Bolsillos')[1]).toEqual(['b0', 'Insertado arriba'])
  })

  it('no permite cambiar el id ni columnas desconocidas', async () => {
    archivoBase()
    await expect(
      actualizarCamposPorId('Bolsillos', [{ id: 'b1', valores: { id: 'otro' } }]),
    ).rejects.toThrow()
    await expect(
      actualizarCamposPorId('Bolsillos', [{ id: 'b1', valores: { inventada: 1 } as never }]),
    ).rejects.toThrow()
    expect(g.escrituras()).toHaveLength(0)
  })

  it('sin cambios no hace ninguna llamada', async () => {
    archivoBase()
    await actualizarCamposPorId('Bolsillos', [])
    expect(g.peticiones).toHaveLength(0)
  })
})

describe('reinsertarSiFaltan (deshacer de un borrado)', () => {
  it('solo reinserta lo que falta: no duplica si el borrado no llegó a aplicarse', async () => {
    archivoBase()
    const filas = await getRows('Bolsillos')
    await reinsertarSiFaltan('Bolsillos', filas)
    expect(g.filas('sp-x', 'Bolsillos')).toHaveLength(4)
    g.filas('sp-x', 'Bolsillos').splice(2, 1)
    expect(await reinsertarSiFaltan('Bolsillos', filas)).toBe(1)
    expect(g.filas('sp-x', 'Bolsillos').map((f) => f[0])).toEqual(['id', 'b1', 'b3', 'b2'])
  })
})

// ---------------------------------------------------------------------------
// A-09: bootstrap
// ---------------------------------------------------------------------------

describe('bootstrap', () => {
  it('crea el archivo, guarda el id ANTES de sembrar y siembra todo', async () => {
    let idAlSembrar: string | null = 'sin-ver'
    g.interceptor = (p) => {
      if (p.url.endsWith('/values:batchUpdate')) {
        idAlSembrar = localStorage.getItem('mf_spreadsheet_id:u1')
      }
    }
    const id = await crearHojaNueva('u1')
    expect(idAlSembrar).toBe(id)
    expect(g.filas(id, 'Bolsillos')[0]).toEqual(ENC_BOLSILLOS)
    expect(g.filas(id, 'Bolsillos').length).toBeGreaterThan(1) // datos iniciales
    expect(g.filas(id, 'Categorias').length).toBeGreaterThan(1)
  })

  it('si la siembra falla, el reintento reutiliza el archivo y la completa', async () => {
    let fallar = true
    g.interceptor = (p) => {
      if (fallar && p.url.endsWith('/values:batchUpdate')) {
        fallar = false
        return { status: 500 }
      }
    }
    const err = (await crearHojaNueva('u1').catch((e: unknown) => e)) as ErrorApi
    expect(err).toBeInstanceOf(ErrorApi)
    expect(err.message).toMatch(/al reintentar se terminará de preparar sin crear otra/)
    expect(g.archivos.size).toBe(1)
    const [idCreado] = [...g.archivos.keys()]
    expect(localStorage.getItem('mf_spreadsheet_id:u1')).toBe(idCreado)
    expect(getSpreadsheetIdPara('u1')).toBeNull() // no se da por listo

    const id = await arrancarListo('u1')
    expect(id).toBe(idCreado)
    expect(g.archivos.size).toBe(1) // no se creó otro
    expect(g.filas(id, 'Bolsillos').length).toBeGreaterThan(1)
  })

  it('la siembra es idempotente: una segunda pasada no escribe nada', async () => {
    const id = await crearHojaNueva('u1')
    const copia = JSON.stringify([...g.archivos.get(id)!.pestanas.entries()].map(([t, p]) => [t, p.filas]))
    g.peticiones = []
    expect(await sincronizarEncabezados()).toEqual([])
    expect(g.escrituras()).toHaveLength(0)
    expect(JSON.stringify([...g.archivos.get(id)!.pestanas.entries()].map(([t, p]) => [t, p.filas]))).toBe(copia)
  })

  it('una hoja con datos nunca se toca (ni se siembra aunque otras estén vacías)', async () => {
    const id = await crearHojaNueva('u1')
    // El usuario borró todos los bolsillos de ejemplo salvo uno propio, vació
    // Categorias (solo encabezado) y una pestaña desapareció.
    const pest = g.archivos.get(id)!.pestanas
    pest.get('Bolsillos')!.filas = [ENC_BOLSILLOS, ['mio', 'Mío', '100', 'gasto', '#000', '0', 'TRUE']]
    pest.get('Categorias')!.filas = [pest.get('Categorias')!.filas[0]]
    pest.delete('Deudas')
    const antes = JSON.stringify([...pest.entries()].map(([t, p]) => [t, p.filas]))

    resetDatos()
    g.peticiones = []
    await arrancarListo('u1')

    // Solo se recrea Deudas (encabezado); nada más cambia.
    expect(pest.get('Deudas')!.filas).toHaveLength(1)
    const despues = JSON.parse(JSON.stringify([...pest.entries()].map(([t, p]) => [t, p.filas])))
      .filter(([t]: [string]) => t !== 'Deudas')
    expect(JSON.stringify(despues)).toBe(antes)
    expect(pest.get('Bolsillos')!.filas).toHaveLength(2)
  })

  it('archivo con datos en una hoja: las pestañas existentes vacías no reciben datos de ejemplo', async () => {
    g.crearArchivo('sp-viejo', {
      Movimientos: [['id'], ['m1']],
      Bolsillos: [],
    })
    localStorage.setItem('mf_spreadsheet_id:u1', 'sp-viejo')
    await arrancarListo('u1')
    // Bolsillos recibe encabezado (estaba vacía) pero no datos de ejemplo.
    expect(g.filas('sp-viejo', 'Bolsillos')).toEqual([ENC_BOLSILLOS])
    expect(g.filas('sp-viejo', 'Movimientos')[1]).toEqual(['m1'])
  })
})

// ---------------------------------------------------------------------------
// C-10: cambio de usuario
// ---------------------------------------------------------------------------

describe('cambio de usuario', () => {
  it('login A, logout, login B: B no reutiliza el archivo de A', async () => {
    const idA = await crearHojaNueva('A')
    expect(getSpreadsheetIdPara('A')).toBe(idA)
    expect(getSpreadsheetIdPara('B')).toBeNull()

    // Logout (AuthContext.cerrarLocal llama a esto).
    setAccessToken(null)
    resetDatos()
    expect(getSpreadsheetIdPara('A')).toBeNull()

    setAccessToken('token-B')
    // (El Drive falso es uno solo; en la realidad cada cuenta tiene el suyo.)
    const idB = await crearHojaNueva('B')
    expect(idB).not.toBe(idA)
    expect(getSpreadsheetIdPara('B')).toBe(idB)
    // Las escrituras de B van a su archivo.
    await appendRow('Bolsillos', bolsillo('bB', 'De B'))
    expect(g.filas(idB, 'Bolsillos').some((f) => f[0] === 'bB')).toBe(true)
    expect(g.filas(idA, 'Bolsillos').some((f) => f[0] === 'bB')).toBe(false)
  })

  it('aun sin reset, otro usuario no hereda el archivo en memoria', async () => {
    const idA = await crearHojaNueva('A')
    expect(getSpreadsheetIdPara('B')).toBeNull()
    // B tiene su id guardado: prepararArranque no reutiliza el archivo en memoria de A.
    const idB = await crearHojaNueva('B')
    resetDatos()
    __pruebas.fijarSpreadsheet(idA, 'A')
    expect(await arrancarListo('B')).toBe(idB)
  })
})
