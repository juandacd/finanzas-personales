import { describe, expect, it } from 'vitest'
import { leerSinCambiosLocales, unaALaVez } from './refresco'

function diferida() {
  let resolver!: () => void
  const promesa = new Promise<void>((r) => (resolver = r))
  return { promesa, resolver }
}

describe('unaALaVez', () => {
  it('diez pedidos durante una lectura → solo UNA lectura más al terminar', async () => {
    const pendientes: ReturnType<typeof diferida>[] = []
    const tarea = unaALaVez(async () => {
      const d = diferida()
      pendientes.push(d)
      await d.promesa
    })
    const primera = tarea()
    const otras = Array.from({ length: 10 }, () => tarea())
    expect(pendientes).toHaveLength(1)
    pendientes[0].resolver()
    await primera
    await new Promise((r) => setTimeout(r, 0))
    expect(pendientes).toHaveLength(2) // la encadenada
    pendientes[1].resolver()
    await Promise.all(otras)
    expect(pendientes).toHaveLength(2)
  })

  it('si la lectura en curso falla, la encadenada igual corre', async () => {
    let n = 0
    const tarea = unaALaVez(async () => {
      n++
      if (n === 1) throw new Error('red')
    })
    const a = tarea().catch(() => 'falló')
    const b = tarea()
    expect(await a).toBe('falló')
    await b
    expect(n).toBe(2)
  })
})

describe('leerSinCambiosLocales', () => {
  it('sin parches durante la lectura → devuelve el resultado', async () => {
    const version = 0
    expect(await leerSinCambiosLocales(async () => 'datos', () => version)).toBe('datos')
  })

  it('un parche local durante la lectura descarta ese resultado y relee', async () => {
    let version = 0
    let lecturas = 0
    const r = await leerSinCambiosLocales(async () => {
      lecturas++
      if (lecturas === 1) version++ // el usuario guardó mientras se leía
      return `lectura ${lecturas}`
    }, () => version)
    expect(r).toBe('lectura 2')
  })

  it('si siempre hay parches, no aplica nada (null) tras los intentos', async () => {
    let version = 0
    const r = await leerSinCambiosLocales(async () => {
      version++
      return 'x'
    }, () => version, 3)
    expect(r).toBeNull()
  })
})
