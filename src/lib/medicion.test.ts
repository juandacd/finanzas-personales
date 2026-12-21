/**
 * Llamadas a Google por acción, medidas con el servidor falso. Reproduce lo que
 * hace la app: DataProvider (prepararArranque) + FinanzasContext.refrescar
 * (leerHojas de las hojas del store) + la escritura de cada flujo.
 *
 * Antes de la Fase 3 (medido con el mismo método sobre el commit a60ee00):
 *   abrir la app 13, guardar gasto 11 (la pantalla esperaba las 11 antes de
 *   navegar), editar movimiento 12, borrar movimiento 13.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __pruebas,
  appendRow,
  deleteRowById,
  HOJAS_DEL_STORE,
  crearHojaNueva,
  prepararArranque,
  leerHojas,
  resetDatos,
  setAccessToken,
  updateRowById,
} from './sheets'
import { GoogleFalso, localStorageFalso } from './pruebas/googleFalso'

let g: GoogleFalso
const refrescar = () => leerHojas(HOJAS_DEL_STORE)

beforeEach(async () => {
  g = new GoogleFalso()
  vi.stubGlobal('fetch', g.fetch)
  vi.stubGlobal('localStorage', localStorageFalso())
  __pruebas.reiniciar()
  __pruebas.fijarEspera(async () => {})
  setAccessToken('t')
  // Usuario que vuelve: el archivo existe y su id está guardado.
  const id = await crearHojaNueva('u')
  for (let i = 0; i < 50; i++) g.filas(id, 'Movimientos').push([`m${i}`, '2026-01-01', 'egreso', '1000'])
  resetDatos()
  g.peticiones = []
})

afterEach(() => {
  vi.unstubAllGlobals()
  __pruebas.reiniciar()
})

describe('llamadas por acción (después de la Fase 3)', () => {
  it('abrir la app: 4 (verificar archivo, pestañas+gid, encabezados, 1 batchGet)', async () => {
    await prepararArranque('u')
    await refrescar()
    expect(g.peticiones).toHaveLength(4)
  })

  it('guardar gasto: 1 antes de navegar + 1 en segundo plano', async () => {
    await prepararArranque('u')
    const d = await refrescar()
    g.peticiones = []
    await appendRow('Movimientos', { ...d.Movimientos[0], id: 'nuevo' })
    expect(g.peticiones).toHaveLength(1) // aquí la pantalla ya navega
    await refrescar()
    expect(g.peticiones).toHaveLength(2)
  })

  it('editar movimiento: 2 antes de navegar (comprobar celda + escribir) + 1 en segundo plano', async () => {
    await prepararArranque('u')
    const d = await refrescar()
    g.peticiones = []
    await updateRowById('Movimientos', 'm10', { ...d.Movimientos[10], monto: 5 })
    expect(g.peticiones).toHaveLength(2)
    await refrescar()
    expect(g.peticiones).toHaveLength(3)
  })

  it('borrar movimiento: 2 antes de cerrar el diálogo + 1 en segundo plano', async () => {
    await prepararArranque('u')
    await refrescar()
    g.peticiones = []
    await deleteRowById('Movimientos', 'm10')
    expect(g.peticiones).toHaveLength(2)
    await refrescar()
    expect(g.peticiones).toHaveLength(3)
  })
})
