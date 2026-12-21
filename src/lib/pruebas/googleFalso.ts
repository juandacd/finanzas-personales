/**
 * Google Sheets/Drive falsos, en memoria, para pruebas unitarias con `fetch`
 * simulado (vi.stubGlobal('fetch', falso.fetch)). Implementa solo lo que usa
 * src/lib/sheets.ts. Nunca se importa desde la app.
 */

export interface Peticion {
  metodo: string
  url: string
  /** Ruta decodificada tras /spreadsheets/{id} (p. ej. "/values/Bolsillos!A:A"). */
  ruta: string
  cuerpo?: unknown
}

type Respuesta = { status: number; body?: unknown }

/** Interceptor: puede devolver una respuesta (o lanzar) en lugar del comportamiento normal. */
export type Interceptor = (p: Peticion, n: number) => Respuesta | Promise<Respuesta> | undefined | void

interface Pestana {
  sheetId: number
  filas: string[][]
}

export class GoogleFalso {
  archivos = new Map<
    string,
    {
      titulo: string
      pestanas: Map<string, Pestana>
      trashed: boolean
      /** Fecha de modificación (ISO) que devuelve files.list. */
      modificado: string
      appProperties: Record<string, string>
    }
  >()
  peticiones: Peticion[] = []
  interceptor: Interceptor | null = null
  private sig = 1

  /** Crea un archivo con pestañas y filas dadas. */
  crearArchivo(
    id: string,
    pestanas: Record<string, string[][]>,
    meta: { titulo?: string; modificado?: string; trashed?: boolean; appProperties?: Record<string, string> } = {},
  ): void {
    const mapa = new Map<string, Pestana>()
    for (const [t, filas] of Object.entries(pestanas)) {
      mapa.set(t, { sheetId: this.sig++, filas: filas.map((f) => [...f]) })
    }
    this.archivos.set(id, {
      titulo: meta.titulo ?? 'Mis Finanzas - Datos',
      pestanas: mapa,
      trashed: meta.trashed ?? false,
      modificado: meta.modificado ?? '2026-01-01T00:00:00.000Z',
      appProperties: { ...(meta.appProperties ?? {}) },
    })
  }

  filas(id: string, pestana: string): string[][] {
    return this.archivos.get(id)!.pestanas.get(pestana)!.filas
  }

  /** Peticiones de escritura (no GET). */
  escrituras(): Peticion[] {
    return this.peticiones.filter((p) => p.metodo !== 'GET')
  }

  fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const metodo = (init.method ?? 'GET').toUpperCase()
    const url = String(input)
    const cuerpo = init.body ? JSON.parse(String(init.body)) : undefined
    const ruta = decodeURIComponent(url.replace(/^https:\/\/[^/]+\/[^?]*?\/spreadsheets(\/[^/?:]+)?/, '').split('?')[0])
    const p: Peticion = { metodo, url, ruta, cuerpo }
    this.peticiones.push(p)
    const n = this.peticiones.length
    if (this.interceptor) {
      const r = await this.interceptor(p, n)
      if (r) return responder(r)
    }
    return responder(this.manejar(metodo, url, cuerpo))
  }

  // El cuerpo es JSON libre que cada rama del falso interpreta a su manera.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private manejar(metodo: string, url: string, cuerpo: any): Respuesta {
    const u = new URL(url)
    // Drive: files.list (solo lo que usa la app: nombre o appProperties, trashed = false)
    if (u.hostname === 'www.googleapis.com' && u.pathname === '/drive/v3/files' && metodo === 'GET') {
      const q = u.searchParams.get('q') ?? ''
      const nombre = q.match(/name = '([^']+)'/)?.[1]
      const prop = q.match(/appProperties has \{ key='([^']+)' and value='([^']+)' \}/)
      const sinPapelera = q.includes('trashed = false')
      const files = [...this.archivos.entries()]
        .filter(([, a]) => !(sinPapelera && a.trashed))
        .filter(
          ([, a]) =>
            (nombre !== undefined && a.titulo === nombre) ||
            (prop !== null && a.appProperties[prop[1]] === prop[2]),
        )
        .sort(([, x], [, y]) => (x.modificado < y.modificado ? 1 : -1))
        .map(([id, a]) => ({
          id,
          name: a.titulo,
          modifiedTime: a.modificado,
          ...(Object.keys(a.appProperties).length ? { appProperties: a.appProperties } : {}),
        }))
      return { status: 200, body: { files } }
    }
    // Drive: files.get / files.patch (appProperties)
    if (u.hostname === 'www.googleapis.com' && u.pathname.startsWith('/drive/v3/files/')) {
      const id = decodeURIComponent(u.pathname.split('/').pop()!)
      const a = this.archivos.get(id)
      if (!a) return { status: 404, body: { error: { code: 404 } } }
      if (metodo === 'PATCH') {
        Object.assign(a.appProperties, cuerpo?.appProperties ?? {})
        return { status: 200, body: { id } }
      }
      return { status: 200, body: { id, trashed: a.trashed } }
    }
    const m = u.pathname.match(/^\/v4\/spreadsheets(?:\/([^/:]+))?(.*)$/)
    if (!m) return { status: 400, body: { error: 'ruta desconocida ' + url } }
    const [, idSp, resto] = m
    // Crear archivo
    if (!idSp && metodo === 'POST') {
      const id = `sp-${this.sig++}`
      const pestanas: Record<string, string[][]> = {}
      for (const s of cuerpo.sheets ?? []) pestanas[s.properties.title] = []
      this.crearArchivo(id, pestanas)
      return { status: 200, body: { spreadsheetId: id } }
    }
    const a = this.archivos.get(decodeURIComponent(idSp))
    if (!a) return { status: 404, body: { error: { code: 404 } } }
    const restoDec = decodeURIComponent(resto)

    // Metadatos
    if (restoDec === '' && metodo === 'GET') {
      return {
        status: 200,
        body: {
          properties: { title: a.titulo },
          sheets: [...a.pestanas.entries()].map(([title, p]) => ({
            properties: { title, sheetId: p.sheetId },
          })),
        },
      }
    }
    // batchUpdate estructural
    if (restoDec === ':batchUpdate' && metodo === 'POST') {
      for (const r of cuerpo.requests ?? []) {
        if (r.addSheet) a.pestanas.set(r.addSheet.properties.title, { sheetId: this.sig++, filas: [] })
        if (r.deleteDimension) {
          const { sheetId, startIndex, endIndex } = r.deleteDimension.range
          const pest = [...a.pestanas.values()].find((x) => x.sheetId === sheetId)
          if (!pest) return { status: 400, body: { error: 'sheetId' } }
          pest.filas.splice(startIndex, endIndex - startIndex)
        }
      }
      return { status: 200, body: {} }
    }
    // values:batchGet
    if (restoDec === '/values:batchGet' && metodo === 'GET') {
      const rangos = u.searchParams.getAll('ranges')
      const valueRanges = []
      for (const r of rangos) {
        const v = this.leer(a.pestanas, r)
        if (v === null) return { status: 400, body: { error: `Unable to parse range: ${r}` } }
        valueRanges.push(v.length ? { range: r, values: v } : { range: r })
      }
      return { status: 200, body: { valueRanges } }
    }
    // values:batchUpdate
    if (restoDec === '/values:batchUpdate' && metodo === 'POST') {
      for (const d of cuerpo.data ?? []) {
        if (!this.escribir(a.pestanas, d.range, d.values)) return { status: 400, body: { error: d.range } }
      }
      return { status: 200, body: {} }
    }
    const mv = restoDec.match(/^\/values\/(.+?)(:append)?$/)
    if (mv) {
      const [, rango, append] = mv
      if (append && metodo === 'POST') {
        const hoja = rango.split('!')[0]
        const pest = a.pestanas.get(hoja)
        if (!pest) return { status: 400, body: { error: rango } }
        for (const f of cuerpo.values) pest.filas.push([...f])
        return { status: 200, body: {} }
      }
      if (metodo === 'PUT') {
        if (!this.escribir(a.pestanas, rango, cuerpo.values)) return { status: 400, body: { error: rango } }
        return { status: 200, body: {} }
      }
      if (metodo === 'GET') {
        const v = this.leer(a.pestanas, rango)
        if (v === null) return { status: 400, body: { error: rango } }
        return { status: 200, body: v.length ? { range: rango, values: v } : { range: rango } }
      }
    }
    return { status: 400, body: { error: `no implementado: ${metodo} ${restoDec}` } }
  }

  /** Lee un rango A1 (hoja entera, "A:A", "A1:Z2", "A5", "1:1"). null si la hoja no existe. */
  private leer(pestanas: Map<string, Pestana>, rango: string): string[][] | null {
    const [hoja, a1] = rango.split('!')
    const p = pestanas.get(hoja)
    if (!p) return null
    const lim = limites(a1)
    // Una sola celda ("A5") al leer devuelve solo esa celda.
    if (a1 && !a1.includes(':') && /^[A-Z]+\d+$/.test(a1)) lim.c1 = lim.c0
    const out: string[][] = []
    for (let r = lim.f0; r <= Math.min(lim.f1, p.filas.length - 1); r++) {
      const fila = p.filas[r] ?? []
      const cel = fila.slice(lim.c0, lim.c1 + 1)
      while (cel.length && (cel[cel.length - 1] ?? '') === '') cel.pop()
      out.push(cel)
    }
    while (out.length && out[out.length - 1].length === 0) out.pop()
    return out
  }

  private escribir(pestanas: Map<string, Pestana>, rango: string, valores: string[][]): boolean {
    const [hoja, a1] = rango.split('!')
    const p = pestanas.get(hoja)
    if (!p) return false
    const lim = limites(a1)
    valores.forEach((fila, i) => {
      const r = lim.f0 + i
      while (p.filas.length <= r) p.filas.push([])
      fila.forEach((v, j) => {
        const c = lim.c0 + j
        while (p.filas[r].length <= c) p.filas[r].push('')
        p.filas[r][c] = String(v)
      })
    })
    return true
  }
}

function col(letras: string): number {
  return letras.split('').reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0) - 1
}

/** Límites 0-based inclusivos de un rango A1 (sin hoja). */
function limites(a1?: string): { f0: number; f1: number; c0: number; c1: number } {
  const INF = 1e9
  if (!a1) return { f0: 0, f1: INF, c0: 0, c1: INF }
  const [ini, fin] = a1.split(':')
  const parte = (x: string) => {
    const m = x.match(/^([A-Z]*)(\d*)$/)!
    return { c: m[1] ? col(m[1]) : null, f: m[2] ? Number(m[2]) - 1 : null }
  }
  const a = parte(ini)
  const b = fin !== undefined ? parte(fin) : a
  const unaCelda = fin === undefined
  return {
    f0: a.f ?? 0,
    f1: b.f ?? INF,
    c0: a.c ?? 0,
    // "A5" sin fin: al escribir se extiende hacia la derecha; al leer, solo esa celda.
    c1: unaCelda && a.c !== null && a.f !== null ? (a.c ?? 0) + INF : b.c ?? INF,
  }
}

function responder(r: Respuesta): Response {
  return new Response(r.body === undefined ? '' : JSON.stringify(r.body), {
    status: r.status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** localStorage en memoria para pruebas en node. */
export function localStorageFalso(): Storage {
  const m = new Map<string, string>()
  return {
    get length() {
      return m.size
    },
    clear: () => m.clear(),
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  }
}
