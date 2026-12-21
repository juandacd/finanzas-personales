/**
 * Cabeceras de seguridad (vercel.json). Falla si alguien rompe el rewrite de la
 * SPA, debilita la CSP o agrega un origen externo al código sin permitirlo en
 * la CSP.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RAIZ = join(__dirname, '..', '..')

interface Cabecera {
  key: string
  value: string
}
interface VercelJson {
  rewrites?: { source: string; destination: string }[]
  headers?: { source: string; headers: Cabecera[] }[]
}

const vercel = JSON.parse(readFileSync(join(RAIZ, 'vercel.json'), 'utf8')) as VercelJson
const cabeceras = (vercel.headers ?? []).filter((h) => h.source === '/(.*)').flatMap((h) => h.headers)
const csp = cabeceras.find(
  (h) => h.key === 'Content-Security-Policy' || h.key === 'Content-Security-Policy-Report-Only',
)

/** directiva -> fuentes */
function directivas(valor: string): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const parte of valor.split(';')) {
    const [nombre, ...fuentes] = parte.trim().split(/\s+/)
    if (nombre) m.set(nombre, fuentes)
  }
  return m
}

/** ¿La fuente CSP `fuente` permite la URL `url`? (host exacto, *.dominio, y ruta como prefijo). */
function permite(fuente: string, url: URL): boolean {
  if (!/^https:\/\//.test(fuente)) return false
  const f = new URL(fuente.replace('://*.', '://comodin.'))
  const comodin = fuente.includes('://*.')
  const hostOk = comodin
    ? url.hostname.endsWith(f.hostname.replace(/^comodin/, ''))
    : url.hostname === f.hostname
  if (!hostOk || url.protocol !== 'https:') return false
  if (f.pathname === '/' ) return true
  return f.pathname.endsWith('/') ? url.pathname.startsWith(f.pathname) : url.pathname === f.pathname
}

function archivosFuente(dir: string): string[] {
  const out: string[] = []
  for (const n of readdirSync(dir)) {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) out.push(...archivosFuente(p))
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.ts$/.test(n) && !p.includes(`${join('lib', 'pruebas')}`)) out.push(p)
  }
  return out
}

/**
 * URLs que aparecen en el código pero que la app NO carga ni llama desde la
 * página, así que no necesitan permiso en la CSP:
 * - docs.google.com: enlaces para abrir la hoja en otra pestaña y textos de ayuda.
 * - developers.google.com: comentario con la referencia de la API.
 * - www.googleapis.com/auth/…: son nombres de permisos (scopes) de OAuth, no direcciones que se llamen.
 */
function noSeCarga(url: URL): boolean {
  if (url.hostname === 'docs.google.com' || url.hostname === 'developers.google.com') return true
  if (url.hostname === 'www.googleapis.com' && url.pathname.startsWith('/auth/')) return true
  return false
}

describe('vercel.json: cabeceras de seguridad', () => {
  it('conserva el rewrite de la SPA', () => {
    expect(vercel.rewrites).toContainEqual({ source: '/(.*)', destination: '/index.html' })
  })

  it('tiene una CSP (en modo reporte o bloqueo) sin unsafe-eval, sin * suelto y con frame-ancestors none', () => {
    expect(csp).toBeDefined()
    const d = directivas(csp!.value)
    expect(csp!.value).not.toContain('unsafe-eval')
    for (const [, fuentes] of d) expect(fuentes).not.toContain('*')
    expect(d.get('frame-ancestors')).toEqual(["'none'"])
    expect(d.get('object-src')).toEqual(["'none'"])
    expect(d.get('base-uri')).toEqual(["'self'"])
    expect(d.get('form-action')).toEqual(["'self'"])
    expect(d.get('default-src')).toEqual(["'self'"])
    // Sin scripts inline: el tema se aplica con /tema.js.
    expect(d.get('script-src')).not.toContain("'unsafe-inline'")
  })

  it('incluye nosniff, Referrer-Policy y Permissions-Policy', () => {
    const v = (k: string) => cabeceras.find((h) => h.key === k)?.value
    expect(v('X-Content-Type-Options')).toBe('nosniff')
    expect(v('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    const pp = v('Permissions-Policy') ?? ''
    for (const f of ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()']) expect(pp).toContain(f)
  })

  it('index.html no tiene scripts inline (la CSP los bloquearía)', () => {
    const html = readFileSync(join(RAIZ, 'index.html'), 'utf8')
    const scripts = html.match(/<script\b[^>]*>/g) ?? []
    for (const s of scripts) expect(s).toMatch(/\bsrc=/)
  })

  it('todo origen externo que el código usa está permitido en connect-src o script-src', () => {
    const d = directivas(csp!.value)
    const permitidas = [...(d.get('connect-src') ?? []), ...(d.get('script-src') ?? [])]
    const textos = [...archivosFuente(join(RAIZ, 'src')), join(RAIZ, 'index.html')].map((p) => readFileSync(p, 'utf8'))
    const urls = new Set<string>()
    for (const t of textos) for (const m of t.matchAll(/https?:\/\/[A-Za-z0-9.-]+(?:\/[A-Za-z0-9._~\-/]*)?/g)) urls.add(m[0])
    expect(urls.size).toBeGreaterThan(0)
    const sinPermiso = [...urls]
      .map((u) => new URL(u))
      .filter((u) => !noSeCarga(u))
      .filter((u) => !permitidas.some((f) => permite(f, u)))
      .map((u) => u.href)
    expect(sinPermiso).toEqual([])
  })

  it('el comprobador de orígenes no es permisivo de más', () => {
    expect(permite('https://accounts.google.com/gsi/', new URL('https://accounts.google.com/gsi/fedcm.json'))).toBe(true)
    expect(permite('https://accounts.google.com/gsi/client', new URL('https://accounts.google.com/gsi/otro'))).toBe(false)
    expect(permite('https://sheets.googleapis.com', new URL('https://evil.example.com/'))).toBe(false)
    expect(permite('https://*.googleusercontent.com', new URL('https://lh3.googleusercontent.com/a'))).toBe(true)
  })
})
