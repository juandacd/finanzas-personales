/**
 * PWA: el manifest cumple lo mínimo para poder instalarse, los íconos existen y
 * el service worker no puede tocar Google ni ninguna API.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NAVEGACION_EXCLUIDA, puedeServirDesdeCache, workboxConfig } from './swReglas'

const RAIZ = join(__dirname, '..', '..')
const manifest = JSON.parse(readFileSync(join(RAIZ, 'public', 'manifest.webmanifest'), 'utf8')) as {
  name: string
  short_name: string
  lang: string
  display: string
  start_url: string
  theme_color: string
  background_color: string
  icons: { src: string; sizes: string; type: string; purpose?: string }[]
}

describe('manifest.webmanifest', () => {
  it('tiene los campos requeridos', () => {
    expect(manifest.name).toBe('Mis Finanzas')
    expect(manifest.short_name).toBeTruthy()
    expect(manifest.lang).toBe('es')
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBe('/')
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i)
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('declara íconos 192, 512 y 512 maskable, y los archivos existen', () => {
    const tiene = (tam: string, purpose: string) =>
      manifest.icons.some((i) => i.sizes === tam && (i.purpose ?? 'any') === purpose && i.type === 'image/png')
    expect(tiene('192x192', 'any')).toBe(true)
    expect(tiene('512x512', 'any')).toBe(true)
    expect(tiene('512x512', 'maskable')).toBe(true)
    for (const i of manifest.icons) expect(existsSync(join(RAIZ, 'public', i.src))).toBe(true)
  })

  it('index.html enlaza el manifest, el apple-touch-icon y la meta de iOS', () => {
    const html = readFileSync(join(RAIZ, 'index.html'), 'utf8')
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"')
    expect(html).toContain('rel="apple-touch-icon"')
    expect(html).toContain('apple-mobile-web-app-capable')
    expect(existsSync(join(RAIZ, 'public', 'icons', 'apple-touch-icon.png'))).toBe(true)
  })
})

describe('service worker: qué puede interceptar', () => {
  const origen = 'https://mis-finanzas.vercel.app'

  it('nunca sirve desde caché peticiones a Google ni a otros orígenes', () => {
    for (const u of [
      'https://sheets.googleapis.com/v4/spreadsheets/abc/values/Movimientos',
      'https://www.googleapis.com/drive/v3/files',
      'https://oauth2.googleapis.com/revoke',
      'https://accounts.google.com/gsi/client',
      'https://lh3.googleusercontent.com/a/foto',
      'https://api.otro-servicio.com/datos',
    ]) {
      expect(puedeServirDesdeCache(u, origen)).toBe(false)
    }
  })

  it('sí permite el shell de la propia app', () => {
    expect(puedeServirDesdeCache('/assets/index-abc.js', origen)).toBe(true)
    expect(puedeServirDesdeCache(`${origen}/movimientos`, origen)).toBe(true)
  })

  it('/?sin-cache=1 nunca se sirve desde caché', () => {
    expect(puedeServirDesdeCache('/?sin-cache=1', origen)).toBe(false)
    expect(NAVEGACION_EXCLUIDA.some((r) => r.test('/?sin-cache=1'))).toBe(true)
  })

  it('la configuración no define caché de ejecución (runtimeCaching) y no espera ni reclama sola', () => {
    expect('runtimeCaching' in workboxConfig).toBe(false)
    expect(workboxConfig.skipWaiting).toBe(false)
    expect(workboxConfig.clientsClaim).toBe(false)
    expect(workboxConfig.navigateFallback).toBe('/index.html')
    expect(workboxConfig.cleanupOutdatedCaches).toBe(true)
    // Ningún patrón de precache menciona dominios de Google.
    expect(JSON.stringify(workboxConfig.globPatterns)).not.toMatch(/google/i)
  })

  it('el sw.js generado (si hay build) no menciona Google', () => {
    const sw = join(RAIZ, 'dist', 'sw.js')
    if (!existsSync(sw)) return
    expect(readFileSync(sw, 'utf8')).not.toMatch(/googleapis|accounts\.google/)
  })
})
