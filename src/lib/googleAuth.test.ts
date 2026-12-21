/**
 * solicitarToken con un Google Identity Services falso (sin navegador).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __reiniciarGoogleAuth,
  ErrorToken,
  mensajeErrorGoogle,
  solicitarToken,
  tieneScopeDrive,
  TIMEOUT_SILENCIOSO_MS,
} from './googleAuth'
import type { GisTokenClientConfig, GisTokenResponse } from '@/types/gsi'

let config: GisTokenClientConfig | null = null
let prompts: (string | undefined)[] = []

function responder(token: string) {
  config!.callback({ access_token: token, expires_in: 3600, scope: 's' } as GisTokenResponse)
}

beforeEach(() => {
  __reiniciarGoogleAuth()
  config = null
  prompts = []
  vi.stubGlobal('window', {
    google: {
      accounts: {
        oauth2: {
          initTokenClient: (c: GisTokenClientConfig) => {
            config = c
            return { requestAccessToken: (o?: { prompt?: string }) => void prompts.push(o?.prompt) }
          },
          revoke: () => undefined,
        },
      },
    },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  __reiniciarGoogleAuth()
})

describe('solicitarToken (C-01)', () => {
  it('dos pedidos silenciosos a la vez comparten UNA solicitud y el mismo resultado', async () => {
    const a = solicitarToken({ silencioso: true })
    const b = solicitarToken({ silencioso: true })
    await Promise.resolve()
    await Promise.resolve()
    expect(prompts).toEqual([''])
    responder('nuevo')
    const [ra, rb] = await Promise.all([a, b])
    expect(ra.accessToken).toBe('nuevo')
    expect(rb.accessToken).toBe('nuevo')
  })

  it('un pedido interactivo durante uno silencioso no rechaza a nadie ("reemplazada")', async () => {
    const silencioso = solicitarToken({ silencioso: true })
    await new Promise((r) => setTimeout(r, 0))
    const interactivo = solicitarToken({ prompt: '' })
    await new Promise((r) => setTimeout(r, 0))
    expect(prompts).toEqual(['', '']) // se relanzó dentro del gesto
    responder('del-clic')
    expect((await silencioso).accessToken).toBe('del-clic')
    expect((await interactivo).accessToken).toBe('del-clic')
  })

  it('el login muestra el selector de cuenta (sin forzar consentimiento); reconectar no muestra nada', async () => {
    const login = solicitarToken()
    await new Promise((r) => setTimeout(r, 0))
    responder('t1')
    await login
    const reconectar = solicitarToken({ prompt: '' })
    await new Promise((r) => setTimeout(r, 0))
    responder('t2')
    await reconectar
    expect(prompts).toEqual(['select_account', ''])
  })

  it('un silencioso sin respuesta (popup bloqueado) se rechaza por tiempo, no queda colgado', async () => {
    vi.useFakeTimers()
    const p = solicitarToken({ silencioso: true }).catch((e) => e)
    await vi.advanceTimersByTimeAsync(TIMEOUT_SILENCIOSO_MS + 1)
    const err = await p
    expect(err).toBeInstanceOf(ErrorToken)
    expect(err.motivo).toBe('tiempo')
    // Después se puede volver a pedir.
    const otro = solicitarToken({ silencioso: true })
    await vi.advanceTimersByTimeAsync(0)
    responder('ok')
    expect((await otro).accessToken).toBe('ok')
  })

  it('popup_failed_to_open rechaza a todos los que esperaban con UN error', async () => {
    const a = solicitarToken({ silencioso: true }).catch((e) => e)
    const b = solicitarToken({ silencioso: true }).catch((e) => e)
    await new Promise((r) => setTimeout(r, 0))
    config!.error_callback!({ type: 'popup_failed_to_open' } as never)
    const [ea, eb] = await Promise.all([a, b])
    expect(ea).toBe(eb)
    expect(ea.motivo).toBe('gis')
    expect(prompts).toHaveLength(1)
  })
})

describe('mensajes de error de Google (A-06)', () => {
  it.each([
    ['popup_closed', /Cerraste la ventana de Google/],
    ['popup_failed_to_open', /bloqueó la ventana de Google/],
    ['access_denied', /No se concedió el permiso/],
    ['interaction_required', /confirmes tu cuenta/],
    ['codigo_raro', /No se pudo iniciar sesión con Google \(codigo_raro\)/],
  ])('%s → mensaje claro', (codigo, esperado) => {
    expect(mensajeErrorGoogle(new ErrorToken('gis', codigo))).toMatch(esperado)
  })

  it('tiempo agotado', () => {
    expect(mensajeErrorGoogle(new ErrorToken('tiempo', 'x'))).toMatch(/Google no respondió/)
  })

  it('detecta si falta el permiso de Drive', () => {
    const base = { accessToken: 't', expiraEn: 0 }
    expect(tieneScopeDrive({ ...base, scope: 'openid email https://www.googleapis.com/auth/drive.file' })).toBe(true)
    expect(tieneScopeDrive({ ...base, scope: 'openid email profile' })).toBe(false)
  })
})
