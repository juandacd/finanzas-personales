/**
 * Autenticación con Google usando Google Identity Services (GIS), en el
 * navegador y sin backend. Se usa el "modelo de token" de OAuth: se obtiene un
 * access token con el que se llama a las APIs de Google (Sheets, Drive). El
 * token vive como máximo ~1 hora y se refresca de forma silenciosa cuando es
 * posible.
 *
 * Dónde se guarda: AuthContext lo persiste en localStorage (clave `mf_sesion`)
 * para que la sesión sobreviva a recargar o cerrar el navegador. Compromiso
 * aceptado: un XSS podría leerlo y usar `drive.file` durante ≤ 1 h; se mitiga con
 * la CSP de vercel.json, que no permite scripts inline ni de otros orígenes.
 *
 * Restricción real (no se puede "arreglar" sin backend): en este flujo, solo de
 * navegador, NO existen refresh tokens. "Refrescar" es pedir otro access token
 * a GIS, que puede necesitar abrir un popup; los navegadores bloquean popups que
 * no nacen de un gesto del usuario (un setTimeout o un 401 no lo son), y en el
 * móvil los temporizadores se congelan en segundo plano. Por eso el refresco
 * silencioso puede fallar, y entonces la app NO cierra la sesión: muestra
 * "Toca para reconectar" y pide el token dentro del clic (gesto permitido).
 * Sesiones largas sin interrupción requerirían el flujo de código con un
 * backend mínimo que guarde el refresh token.
 */

import type { Usuario } from '@/types'
import type {
  GisTokenClient,
  GisTokenResponse,
} from '@/types/gsi'
import {
  GOOGLE_CLIENT_ID,
  GOOGLE_SCOPES,
  USERINFO_ENDPOINT,
} from './googleConfig'

const GIS_SRC = 'https://accounts.google.com/gsi/client'

/** Resultado de una solicitud de token exitosa. */
export interface TokenResult {
  accessToken: string
  /** Marca de tiempo (ms epoch) en la que el token expira. */
  expiraEn: number
  scope: string
}

let gisPromise: Promise<void> | null = null
let tokenClient: GisTokenClient | null = null

/** Error al pedir un token, con el motivo para decidir qué hacer en la UI. */
export class ErrorToken extends Error {
  /** 'tiempo': GIS no respondió (popup bloqueado o pestaña congelada). */
  motivo: 'tiempo' | 'oauth' | 'gis'
  constructor(motivo: 'tiempo' | 'oauth' | 'gis', mensaje: string) {
    super(mensaje)
    this.name = 'ErrorToken'
    this.motivo = motivo
  }
}

/** Tiempo máximo de espera de un intento silencioso (sin gesto del usuario). */
export const TIMEOUT_SILENCIOSO_MS = 20_000

/**
 * Solicitud en curso. GIS tiene UN solo callback por cliente, así que todas las
 * peticiones simultáneas comparten la misma respuesta: si llega otra del mismo
 * tipo, se une a esta (misma promesa); si llega una interactiva mientras hay una
 * silenciosa, se relanza como interactiva y los que esperaban reciben su
 * resultado. Nunca se rechaza una solicitud por haber sido "reemplazada".
 */
let solicitudPendiente: {
  interactiva: boolean
  promesa: Promise<TokenResult>
  resolve: (r: TokenResult) => void
  reject: (e: Error) => void
  timer: ReturnType<typeof setTimeout> | null
} | null = null

function terminarPendiente(): NonNullable<typeof solicitudPendiente> | null {
  const p = solicitudPendiente
  solicitudPendiente = null
  if (p?.timer) clearTimeout(p.timer)
  return p
}

/** Carga el script de Google Identity Services una sola vez. */
export function cargarGis(): Promise<void> {
  if (gisPromise) return gisPromise

  gisPromise = new Promise<void>((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve()
      return
    }
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () =>
      reject(new Error('No se pudo cargar Google Identity Services.'))
    document.head.appendChild(script)
  })

  return gisPromise
}

function resolverExpiracion(resp: GisTokenResponse): number {
  const segundos = Number(resp.expires_in) || 3600
  return Date.now() + segundos * 1000
}

/** Inicializa (una vez) el token client de GIS. */
async function obtenerTokenClient(): Promise<GisTokenClient> {
  await cargarGis()
  const oauth2 = window.google?.accounts?.oauth2
  if (!oauth2) {
    throw new Error('Google Identity Services no está disponible.')
  }

  if (!tokenClient) {
    tokenClient = oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GOOGLE_SCOPES.join(' '),
      callback: (resp) => {
        const pendiente = terminarPendiente()
        if (!pendiente) return
        if (resp.error) {
          pendiente.reject(
            new ErrorToken('oauth', resp.error_description || resp.error),
          )
          return
        }
        pendiente.resolve({
          accessToken: resp.access_token,
          expiraEn: resolverExpiracion(resp),
          scope: resp.scope,
        })
      },
      error_callback: (err) => {
        // p. ej. popup_failed_to_open (bloqueado) o popup_closed (cerrado).
        terminarPendiente()?.reject(new ErrorToken('gis', err.type || 'error_oauth'))
      },
    })
  }

  return tokenClient
}

/**
 * Solicita un access token.
 * @param opciones.silencioso Si es `true`, intenta obtener el token sin mostrar
 *   interfaz (reutilizando la sesión de Google existente). Úsalo para refrescar.
 *   Tiene un tiempo máximo: si GIS no responde (popup bloqueado), se rechaza
 *   con `ErrorToken('tiempo')` en vez de quedar colgado.
 * @param opciones.prompt Solo interactivo. Por defecto 'select_account' (login):
 *   muestra el selector de cuenta y Google pide el consentimiento solo si aún
 *   no se concedió (antes se forzaba 'consent' en cada login). '' reutiliza la
 *   cuenta y el consentimiento previos (reconectar dentro de un clic).
 */
export async function solicitarToken(
  opciones: { silencioso?: boolean; prompt?: '' | 'select_account' | 'consent' } = {},
): Promise<TokenResult> {
  const client = await obtenerTokenClient()
  const interactiva = !opciones.silencioso
  const prompt = opciones.silencioso ? '' : (opciones.prompt ?? 'select_account')

  const actual = solicitudPendiente
  if (actual && (actual.interactiva || !interactiva)) {
    // Ya hay una del mismo tipo (o una interactiva, que sirve para todos): unirse.
    return actual.promesa
  }
  if (actual && interactiva) {
    // Había una silenciosa (sin gesto, quizá bloqueada): se relanza como
    // interactiva; quienes esperaban la silenciosa reciben este resultado.
    if (actual.timer) clearTimeout(actual.timer)
    actual.timer = null
    actual.interactiva = true
    client.requestAccessToken({ prompt })
    return actual.promesa
  }

  let resolve!: (r: TokenResult) => void
  let reject!: (e: Error) => void
  const promesa = new Promise<TokenResult>((res, rej) => {
    resolve = res
    reject = rej
  })
  const pendiente: NonNullable<typeof solicitudPendiente> = {
    interactiva,
    promesa,
    resolve,
    reject,
    timer: null,
  }
  if (!interactiva) {
    pendiente.timer = setTimeout(() => {
      if (solicitudPendiente === pendiente) {
        terminarPendiente()?.reject(
          new ErrorToken('tiempo', 'Google no respondió al renovar la sesión.'),
        )
      }
    }, TIMEOUT_SILENCIOSO_MS)
  }
  solicitudPendiente = pendiente
  // prompt: '' permite que Google reutilice el consentimiento previo y no
  // muestre interfaz si ya fue concedido (clave para el refresco silencioso).
  client.requestAccessToken({ prompt })
  return promesa
}

/** Solo para pruebas: olvida el cliente y la solicitud en curso. */
export function __reiniciarGoogleAuth(): void {
  terminarPendiente()
  tokenClient = null
  gisPromise = null
}

/** Scope sin el cual la app no puede guardar nada. */
export const SCOPE_DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file'

/** ¿El token incluye el permiso de Drive? (con consentimiento granular se puede desmarcar). */
export function tieneScopeDrive(token: TokenResult): boolean {
  return token.scope.split(/\s+/).includes(SCOPE_DRIVE_FILE)
}

/**
 * Traduce un error de Google Identity Services / OAuth a un mensaje claro en
 * español con lo que se puede hacer (A-06). Los códigos llegan como
 * `ErrorToken.message` (p. ej. 'popup_closed', 'access_denied').
 */
export function mensajeErrorGoogle(e: unknown): string {
  const codigo = e instanceof Error ? e.message : String(e ?? '')
  if (e instanceof ErrorToken && e.motivo === 'tiempo') {
    return 'Google no respondió. Revisa tu conexión a internet y vuelve a intentarlo.'
  }
  switch (codigo) {
    case 'popup_closed':
      return 'Cerraste la ventana de Google antes de terminar. Vuelve a intentarlo cuando quieras.'
    case 'popup_failed_to_open':
      return (
        'Tu navegador bloqueó la ventana de Google. Permite las ventanas emergentes para este ' +
        'sitio (en la barra de direcciones) y vuelve a intentarlo.'
      )
    case 'access_denied':
      return (
        'No se concedió el permiso. La app lo necesita para crear y usar su propia hoja en tu ' +
        'Drive; no puede ver tus otros archivos. Vuelve a intentarlo y acepta el permiso.'
      )
    case 'interaction_required':
    case 'login_required':
    case 'consent_required':
      return 'Google necesita que confirmes tu cuenta. Vuelve a intentarlo.'
    case 'invalid_client':
    case 'unauthorized_client':
    case 'idpiframe_initialization_failed':
    case 'origin_mismatch':
      return (
        'La app no está bien configurada en Google para esta dirección. Avisa a quien la ' +
        'administra.'
      )
    case 'No se pudo cargar Google Identity Services.':
    case 'Google Identity Services no está disponible.':
      return (
        'No se pudo cargar el inicio de sesión de Google. Revisa tu conexión o desactiva los ' +
        'bloqueadores de anuncios para este sitio y recarga la página.'
      )
    case 'No se pudo obtener el perfil del usuario.':
      return 'Entraste, pero no pudimos leer tu perfil de Google. Vuelve a intentarlo.'
    default:
      return `No se pudo iniciar sesión con Google${codigo ? ` (${codigo})` : ''}. Vuelve a intentarlo.`
  }
}

/** Obtiene el perfil (nombre, correo, foto) usando el access token. */
export async function obtenerPerfil(accessToken: string): Promise<Usuario> {
  const res = await fetch(USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) {
    throw new Error('No se pudo obtener el perfil del usuario.')
  }
  const data = (await res.json()) as {
    sub: string
    name?: string
    email: string
    picture?: string
  }
  return {
    id: data.sub,
    nombre: data.name ?? data.email,
    email: data.email,
    fotoUrl: data.picture,
  }
}

/** Revoca el access token en Google (cierre de sesión completo). */
export function revocarToken(accessToken: string): Promise<void> {
  return new Promise((resolve) => {
    const oauth2 = window.google?.accounts?.oauth2
    if (!oauth2) {
      resolve()
      return
    }
    oauth2.revoke(accessToken, () => resolve())
  })
}
