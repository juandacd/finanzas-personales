import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ejecutarConCompensacion, ErrorTransaccion, type Paso } from './transacciones'
import {
  __pruebas,
  appendRow,
  deleteRowById,
  ErrorApi,
  reinsertarSiFaltan,
  setAccessToken,
  updateRowById,
} from './sheets'
import { GoogleFalso, localStorageFalso } from './pruebas/googleFalso'

/** Pasos en memoria que registran lo que pasa. */
function pasosFalsos(n: number, falla: number | null, deshacerFalla: number[] = []) {
  const estado = new Set<number>()
  const log: string[] = []
  const pasos: Paso[] = Array.from({ length: n }, (_, i) => ({
    nombre: `paso ${i + 1}`,
    hacer: async () => {
      log.push(`hacer ${i + 1}`)
      if (i + 1 === falla) throw new Error(`falló ${i + 1}.`)
      estado.add(i + 1)
    },
    deshacer: async () => {
      log.push(`deshacer ${i + 1}`)
      if (deshacerFalla.includes(i + 1)) throw new Error('no se pudo')
      estado.delete(i + 1)
    },
    pendiente: `Arregla a mano el paso ${i + 1}.`,
  }))
  return { pasos, estado, log }
}

describe('ejecutarConCompensacion', () => {
  it('sin fallos ejecuta todo en orden y no deshace nada', async () => {
    const { pasos, estado, log } = pasosFalsos(3, null)
    await ejecutarConCompensacion(pasos)
    expect(log).toEqual(['hacer 1', 'hacer 2', 'hacer 3'])
    expect([...estado]).toEqual([1, 2, 3])
  })

  it('falla el primer paso: no hay nada que deshacer', async () => {
    const { pasos, estado, log } = pasosFalsos(3, 1)
    const err = (await ejecutarConCompensacion(pasos).catch((e) => e)) as ErrorTransaccion
    expect(err).toBeInstanceOf(ErrorTransaccion)
    expect(err.pasoFallido).toBe('paso 1')
    expect(err.rollbackCompleto).toBe(true)
    expect(err.pendientes).toEqual([])
    expect(log).toEqual(['hacer 1'])
    expect(estado.size).toBe(0)
  })

  it('falla un paso intermedio: deshace los anteriores en orden inverso', async () => {
    const { pasos, estado, log } = pasosFalsos(4, 3)
    const err = (await ejecutarConCompensacion(pasos).catch((e) => e)) as ErrorTransaccion
    expect(err.pasoFallido).toBe('paso 3')
    expect(err.rollbackCompleto).toBe(true)
    expect(log).toEqual(['hacer 1', 'hacer 2', 'hacer 3', 'deshacer 2', 'deshacer 1'])
    expect(estado.size).toBe(0) // sin estado parcial
    expect(err.message).toMatch(/No se pudo paso 3: falló 3\./)
    expect(err.message).toMatch(/No quedó ningún cambio a medias/)
    expect(err.causa).toBeInstanceOf(Error)
  })

  it('falla el último paso: deshace todos los anteriores', async () => {
    const { pasos, estado, log } = pasosFalsos(3, 3)
    const err = (await ejecutarConCompensacion(pasos).catch((e) => e)) as ErrorTransaccion
    expect(err.rollbackCompleto).toBe(true)
    expect(log.slice(-2)).toEqual(['deshacer 2', 'deshacer 1'])
    expect(estado.size).toBe(0)
  })

  it('si un deshacer falla, sigue con los demás y dice qué arreglar a mano', async () => {
    const { pasos, estado, log } = pasosFalsos(4, 4, [2])
    const err = (await ejecutarConCompensacion(pasos).catch((e) => e)) as ErrorTransaccion
    expect(err).toBeInstanceOf(ErrorTransaccion) // la compensación no lanza su propio error
    expect(err.pasoFallido).toBe('paso 4')
    expect(err.rollbackCompleto).toBe(false)
    expect(err.pendientes).toEqual(['Arregla a mano el paso 2.'])
    expect(log.slice(-3)).toEqual(['deshacer 3', 'deshacer 2', 'deshacer 1'])
    expect([...estado]).toEqual([2])
    expect(err.message).toMatch(/Corrige a mano: • Arregla a mano el paso 2\./)
  })

  it('un paso aplicado sin deshacer cuenta como pendiente', async () => {
    const pasos: Paso[] = [
      { nombre: 'a', hacer: async () => undefined, pendiente: 'Revisa A.' },
      { nombre: 'b', hacer: async () => Promise.reject(new Error('x')) },
    ]
    const err = (await ejecutarConCompensacion(pasos).catch((e) => e)) as ErrorTransaccion
    expect(err.rollbackCompleto).toBe(false)
    expect(err.pendientes).toEqual(['Revisa A.'])
  })

  it('si el paso fallido es "incierto", también intenta su propio deshacer', async () => {
    const deshacer = vi.fn(async () => undefined)
    const pasos: Paso[] = [
      {
        nombre: 'guardar',
        hacer: async () => {
          throw new ErrorApi('incierto', 'no sabemos')
        },
        deshacer,
      },
    ]
    const err = (await ejecutarConCompensacion(pasos).catch((e) => e)) as ErrorTransaccion
    expect(deshacer).toHaveBeenCalledTimes(1)
    expect(err.rollbackCompleto).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Con el Google Sheets falso: un flujo real de dos hojas (como "prestar")
// ---------------------------------------------------------------------------

describe('flujo de dos hojas contra el Google falso', () => {
  let g: GoogleFalso

  const mov = (id: string) => ({
    id,
    fecha: '2026-01-01',
    tipo: 'prestamo_otorgado' as const,
    monto: 1000,
    bolsillo_id: 'b1',
    bolsillo_destino_id: '',
    cuenta_id: 'c1',
    cuenta_destino_id: '',
    categoria_id: '',
    descripcion: 'Préstamo a Ana',
    gasto_fijo_id: '',
    origen: 'manual',
    conciliado: false,
    grupo_id: '',
    es_quincena: false,
  })
  const prestamo = (id: string, movId: string, pagado = 0) => ({
    id,
    persona: 'Ana',
    monto: 1000,
    fecha_prestamo: '2026-01-01',
    fecha_esperada: '',
    monto_pagado: pagado,
    estado: 'pendiente' as const,
    tipo_registro: 'en_app' as const,
    movimiento_id: movId,
    notas: '',
  })

  beforeEach(() => {
    g = new GoogleFalso()
    vi.stubGlobal('fetch', g.fetch)
    vi.stubGlobal('localStorage', localStorageFalso())
    __pruebas.reiniciar()
    __pruebas.fijarEspera(async () => {})
    setAccessToken('t')
    g.crearArchivo('sp', { Movimientos: [['id']], Prestamos: [['id']] })
    __pruebas.fijarSpreadsheet('sp', 'u')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    __pruebas.reiniciar()
  })

  function pasosPrestar(movId: string, prestamoId: string): Paso[] {
    return [
      {
        nombre: 'registrar la salida del dinero',
        hacer: () => appendRow('Movimientos', mov(movId)),
        deshacer: () => deleteRowById('Movimientos', movId),
      },
      {
        nombre: 'guardar el préstamo',
        hacer: () => appendRow('Prestamos', prestamo(prestamoId, movId)),
        deshacer: () => deleteRowById('Prestamos', prestamoId),
      },
    ]
  }

  it('si falla la segunda hoja, el movimiento se borra: no queda estado parcial', async () => {
    g.interceptor = (p) =>
      p.metodo === 'POST' && p.url.includes('Prestamos') ? { status: 500 } : undefined
    const err = await ejecutarConCompensacion(pasosPrestar('m1', 'p1')).catch((e) => e)
    expect(err).toBeInstanceOf(ErrorTransaccion)
    expect(err.rollbackCompleto).toBe(true)
    expect(g.filas('sp', 'Movimientos')).toEqual([['id']])
    expect(g.filas('sp', 'Prestamos')).toEqual([['id']])
  })

  it('si la segunda escritura queda "incierta" pero sí se aplicó, también se deshace', async () => {
    __pruebas.fijarTimeout(5)
    const base = g.fetch
    vi.stubGlobal('fetch', async (u: string, i: RequestInit = {}) => {
      const res = await base(u, i)
      if ((i.method ?? 'GET') === 'POST' && u.includes('Prestamos')) {
        // Google aplicó el append pero la respuesta nunca llegó.
        throw new TypeError('Failed to fetch')
      }
      return res
    })
    const err = await ejecutarConCompensacion(pasosPrestar('m1', 'p1')).catch((e) => e)
    expect(err.rollbackCompleto).toBe(true)
    expect(g.filas('sp', 'Movimientos')).toEqual([['id']])
    expect(g.filas('sp', 'Prestamos')).toEqual([['id']])
  })

  it('actualizar + restaurar copia: el préstamo vuelve a su estado anterior', async () => {
    await appendRow('Prestamos', prestamo('p1', 'm0', 100))
    const antes = prestamo('p1', 'm0', 100)
    g.interceptor = (p) =>
      p.metodo === 'POST' && p.url.includes('Movimientos') ? { status: 503 } : undefined
    const err = await ejecutarConCompensacion([
      {
        nombre: 'actualizar el préstamo',
        hacer: () => updateRowById('Prestamos', 'p1', { ...antes, monto_pagado: 600 }),
        deshacer: () => updateRowById('Prestamos', 'p1', antes),
      },
      {
        nombre: 'registrar el dinero recibido',
        hacer: () => appendRow('Movimientos', mov('m2')),
        deshacer: () => deleteRowById('Movimientos', 'm2'),
      },
    ]).catch((e) => e)
    expect(err.rollbackCompleto).toBe(true)
    expect(g.filas('sp', 'Prestamos')[1][5]).toBe('100')
  })

  it('borrar + reinsertar: si falla el segundo borrado, el primero se restaura sin duplicar', async () => {
    await appendRow('Movimientos', mov('m1'))
    await appendRow('Prestamos', prestamo('p1', 'm1'))
    g.interceptor = (p, n) => {
      // Falla el borrado de Prestamos (su lectura de columna A).
      if (p.metodo === 'GET' && p.url.includes('Prestamos') && n > 0) return { status: 403 }
    }
    const err = await ejecutarConCompensacion([
      {
        nombre: 'revertir la salida del dinero',
        hacer: () => deleteRowById('Movimientos', 'm1'),
        deshacer: () => reinsertarSiFaltan('Movimientos', [mov('m1')]),
      },
      {
        nombre: 'eliminar el préstamo',
        hacer: () => deleteRowById('Prestamos', 'p1'),
        deshacer: () => reinsertarSiFaltan('Prestamos', [prestamo('p1', 'm1')]),
      },
    ]).catch((e) => e)
    expect(err.rollbackCompleto).toBe(true)
    expect(g.filas('sp', 'Movimientos').filter((f) => f[0] === 'm1')).toHaveLength(1)
    expect(g.filas('sp', 'Prestamos').filter((f) => f[0] === 'p1')).toHaveLength(1)
  })
})
