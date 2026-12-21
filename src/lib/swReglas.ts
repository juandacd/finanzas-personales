/**
 * Reglas del service worker (PWA). Son datos puros para poder probarlos.
 *
 * Estrategia conservadora: el worker SOLO precachea el "shell" estático de la
 * propia app (HTML, JS y CSS con hash, íconos). No define `runtimeCaching`: no
 * intercepta ninguna petición a Google (Sheets, Drive, accounts.google.com) ni a
 * ninguna API, así que los datos financieros nunca pasan por la caché.
 */

/** Rutas de la propia app que NO deben recibir el index.html del shell. */
export const NAVEGACION_EXCLUIDA: RegExp[] = [
  // Interruptor de emergencia: /?sin-cache=1 siempre va a la red (ver public/sin-cache.js).
  /[?&]sin-cache=/,
  // Archivos con extensión (assets, manifest, etc.): si no existen, 404 real.
  /\/[^/?]+\.[^/]+$/,
]

/** Hosts que el worker nunca debe tocar. */
const HOSTS_PROHIBIDOS = [/(^|\.)googleapis\.com$/, /(^|\.)google\.com$/, /(^|\.)googleusercontent\.com$/, /(^|\.)gstatic\.com$/]

/**
 * ¿Puede el worker responder esta URL desde su caché?
 * Solo URLs del mismo origen que la app y que no estén excluidas.
 */
export function puedeServirDesdeCache(url: string, origenApp: string): boolean {
  let u: URL
  try {
    u = new URL(url, origenApp)
  } catch {
    return false
  }
  if (u.origin !== origenApp) return false
  if (HOSTS_PROHIBIDOS.some((h) => h.test(u.hostname))) return false
  return !/[?&]sin-cache=/.test(u.pathname + u.search)
}

/** Configuración de workbox (generateSW) usada por vite.config.ts. */
export const workboxConfig = {
  // Todo el build estático: incluye los chunks diferidos de cada página.
  globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest}'],
  navigateFallback: '/index.html',
  navigateFallbackDenylist: NAVEGACION_EXCLUIDA,
  cleanupOutdatedCaches: true,
  clientsClaim: false,
  // El nuevo worker espera a que el usuario toque "Actualizar" (no recarga a mitad de una edición).
  skipWaiting: false,
  // Sin runtimeCaching a propósito: ver comentario del archivo.
  maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
}
