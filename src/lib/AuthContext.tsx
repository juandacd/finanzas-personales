import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Usuario } from '@/types'
import {
  cargarGis,
  obtenerPerfil,
  mensajeErrorGoogle,
  revocarToken,
  solicitarToken,
  tieneScopeDrive,
} from './googleAuth'
import {
  marcarSesionVencida,
  registrarAlVencerSesion,
  registrarRefrescador,
  resetDatos,
  setAccessToken,
} from './sheets'

interface AuthContextValor {
  /** Usuario autenticado, o `null` si no hay sesión. */
  usuario: Usuario | null
  /** Access token vigente para llamar a las APIs de Google, o `null`. */
  token: string | null
  /** `true` si hay una sesión activa con token válido. */
  estaAutenticado: boolean
  /** `true` mientras se restaura/intenta la sesión al arrancar la app. */
  inicializando: boolean
  /** `true` mientras se procesa un inicio de sesión manual. */
  cargando: boolean
  /** Último mensaje de error de autenticación, si lo hubo. */
  error: string | null
  /**
   * `true` si el token venció y el refresco silencioso falló. La sesión NO se
   * cierra (se conservan usuario, datos y formularios): se muestra un aviso
   * para reconectar con un toque.
   */
  sesionExpirada: boolean
  /**
   * Pide un token nuevo. Llamar DENTRO de un clic (el gesto permite el popup de
   * Google). Devuelve true si se reconectó con la misma cuenta.
   */
  reconectar: () => Promise<boolean>
  /** Inicia sesión con Google (muestra el selector de cuenta/consentimiento). */
  login: () => Promise<void>
  /** Cierra la sesión y revoca el token. */
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValor | null>(null)

/** Refresca el token este número de milisegundos ANTES de que expire. */
const MARGEN_REFRESCO_MS = 60_000

/**
 * Clave en localStorage. Se usa localStorage (no sessionStorage) para que la
 * sesión sobreviva al cerrar y reabrir el navegador (p. ej. Safari en iPhone)
 * mientras el token siga vigente.
 */
const SS_KEY = 'mf_sesion'

interface SesionGuardada {
  access_token: string
  /** Marca de tiempo (ms epoch) en que expira el token. */
  expires_at: number
  usuario: Usuario
}

function leerSesion(): SesionGuardada | null {
  try {
    const raw = localStorage.getItem(SS_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as SesionGuardada
    if (!s.access_token || !s.expires_at || !s.usuario) return null
    return s
  } catch {
    return null
  }
}

function guardarSesion(s: SesionGuardada): void {
  try {
    localStorage.setItem(SS_KEY, JSON.stringify(s))
  } catch {
    /* localStorage puede no estar disponible; no es crítico. */
  }
}

function limpiarSesionStorage(): void {
  try {
    localStorage.removeItem(SS_KEY)
  } catch {
    /* ignorar */
  }
}

/** ¿La sesión guardada sigue vigente (con margen de seguridad)? */
function sesionVigente(s: SesionGuardada | null): s is SesionGuardada {
  return !!s && s.expires_at - Date.now() > MARGEN_REFRESCO_MS
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Restauración síncrona desde localStorage: si hay token vigente, lo
  // establecemos en la capa de datos ANTES de que los hijos monten sus efectos.
  const [token, setToken] = useState<string | null>(() => {
    const s = leerSesion()
    if (sesionVigente(s)) {
      setAccessToken(s.access_token)
      return s.access_token
    }
    return null
  })
  const [usuario, setUsuario] = useState<Usuario | null>(() => {
    const s = leerSesion()
    return sesionVigente(s) ? s.usuario : null
  })
  const [expiresAt, setExpiresAt] = useState<number>(() => {
    const s = leerSesion()
    return sesionVigente(s) ? s.expires_at : 0
  })
  // Solo necesitamos "inicializar" (intento silencioso) si no restauramos token.
  const [inicializando, setInicializando] = useState<boolean>(() => {
    return !sesionVigente(leerSesion())
  })
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sesionExpirada, setSesionExpirada] = useState(false)

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Refresco silencioso en curso, compartido por el temporizador, el 401 y visibilitychange. */
  const refrescoEnCurso = useRef<Promise<string | null> | null>(null)
  const expiresAtRef = useRef(expiresAt)
  expiresAtRef.current = expiresAt
  const usuarioRef = useRef(usuario)
  usuarioRef.current = usuario

  const limpiarTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const cerrarLocal = useCallback(() => {
    limpiarTimer()
    limpiarSesionStorage()
    setAccessToken(null)
    // Olvida el archivo de la cuenta anterior para que otra no lo herede.
    resetDatos()
    marcarSesionVencida(false)
    setSesionExpirada(false)
    setToken(null)
    setUsuario(null)
    setExpiresAt(0)
  }, [limpiarTimer])

  /**
   * La sesión venció y no se pudo renovar sin interfaz. NO se cierra sesión
   * (antes se llamaba a cerrarLocal y se perdía todo lo que el usuario tenía
   * abierto): se marca vencida para que las escrituras fallen al instante con
   * el error de sesión y la UI muestre "Toca para reconectar".
   */
  const marcarVencida = useCallback(() => {
    limpiarTimer()
    marcarSesionVencida(true)
    setSesionExpirada(true)
  }, [limpiarTimer])

  /** Aplica una sesión: fija el token (sync en la capa de datos) y el estado. */
  const aplicarSesion = useCallback(
    (accessToken: string, expira: number, user?: Usuario) => {
      setAccessToken(accessToken)
      setToken(accessToken)
      setExpiresAt(expira)
      if (user) setUsuario(user)
    },
    [],
  )

  // Referencia estable a programarRefresco (se definen mutuamente).
  const programarRef = useRef<(expira: number) => void>(() => undefined)

  /**
   * Refresco silencioso single-flight: si ya hay uno en curso, devuelve esa
   * misma promesa. Si falla, marca la sesión vencida (sin cerrarla).
   */
  const refrescarSesion = useCallback((): Promise<string | null> => {
    if (refrescoEnCurso.current) return refrescoEnCurso.current
    const p = (async () => {
      try {
        const res = await solicitarToken({ silencioso: true })
        aplicarSesion(res.accessToken, res.expiraEn)
        programarRef.current(res.expiraEn)
        return res.accessToken
      } catch {
        if (usuarioRef.current) marcarVencida()
        return null
      } finally {
        refrescoEnCurso.current = null
      }
    })()
    refrescoEnCurso.current = p
    return p
  }, [aplicarSesion, marcarVencida])

  /** Programa un refresco silencioso del token 60s antes de expirar. */
  const programarRefresco = useCallback(
    (expira: number) => {
      limpiarTimer()
      const espera = Math.max(0, expira - Date.now() - MARGEN_REFRESCO_MS)
      timerRef.current = setTimeout(() => {
        void refrescarSesion()
      }, espera)
    },
    [limpiarTimer, refrescarSesion],
  )
  programarRef.current = programarRefresco

  /** Reconectar tras un vencimiento: DEBE llamarse dentro del clic del usuario. */
  const reconectar = useCallback(async (): Promise<boolean> => {
    setError(null)
    try {
      const res = await solicitarToken({ prompt: '' })
      // Comprueba que sea la misma cuenta: con otra, la hoja no sería accesible
      // (scope drive.file) y se mezclarían sesiones.
      const perfil = await obtenerPerfil(res.accessToken)
      const anterior = usuarioRef.current
      if (anterior && perfil.id !== anterior.id) {
        void revocarToken(res.accessToken)
        setError(
          `Entraste con otra cuenta (${perfil.email}). Toca de nuevo y elige ${anterior.email}, o cierra sesión.`,
        )
        return false
      }
      aplicarSesion(res.accessToken, res.expiraEn, perfil)
      setSesionExpirada(false)
      programarRefresco(res.expiraEn)
      return true
    } catch (e) {
      setError(mensajeErrorGoogle(e))
      return false
    }
  }, [aplicarSesion, programarRefresco])

  const login = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      // 'select_account': selector de cuenta; el consentimiento solo aparece si
      // todavía no se había concedido (antes se forzaba en cada login).
      const res = await solicitarToken({ prompt: 'select_account' })
      if (!tieneScopeDrive(res)) {
        // Con el consentimiento granular se puede desmarcar el permiso de Drive.
        void revocarToken(res.accessToken)
        setError(
          'Falta el permiso de Google Drive. Vuelve a entrar y deja marcada la casilla de ' +
            'Drive: la app solo podrá ver la hoja que ella misma crea.',
        )
        cerrarLocal()
        return
      }
      const perfil = await obtenerPerfil(res.accessToken)
      aplicarSesion(res.accessToken, res.expiraEn, perfil)
      programarRefresco(res.expiraEn)
    } catch (e) {
      setError(mensajeErrorGoogle(e))
      cerrarLocal()
    } finally {
      setCargando(false)
    }
  }, [aplicarSesion, programarRefresco, cerrarLocal])

  const logout = useCallback(async () => {
    const actual = token
    cerrarLocal()
    setError(null)
    if (actual) {
      try {
        await revocarToken(actual)
      } catch {
        /* Aunque falle la revocación remota, la sesión local ya se cerró. */
      }
    }
  }, [token, cerrarLocal])

  // Arranque: precarga GIS y, si no hay token restaurado, intenta un refresco
  // silencioso; solo si falla se mostrará el botón "Entrar con Google".
  useEffect(() => {
    cargarGis().catch(() => {
      /* Se reportará al intentar iniciar sesión. */
    })

    if (token) {
      // Token restaurado y vigente: solo reprogramar el refresco.
      programarRefresco(expiresAt)
      return
    }

    let cancelado = false
    ;(async () => {
      try {
        const res = await solicitarToken({ silencioso: true })
        const perfil = await obtenerPerfil(res.accessToken)
        if (cancelado) return
        aplicarSesion(res.accessToken, res.expiraEn, perfil)
        programarRefresco(res.expiraEn)
      } catch {
        /* Silencioso falló: se mostrará la pantalla de login. */
      } finally {
        if (!cancelado) setInicializando(false)
      }
    })()

    return () => {
      cancelado = true
    }
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persiste la sesión en localStorage ante cualquier cambio de token/usuario.
  useEffect(() => {
    if (token && usuario && expiresAt) {
      guardarSesion({ access_token: token, expires_at: expiresAt, usuario })
    }
  }, [token, usuario, expiresAt])

  // Mantiene sincronizado el token con la capa de datos (por si cambia por efecto).
  useEffect(() => {
    setAccessToken(token)
  }, [token])

  // La capa de datos usa el MISMO refresco compartido ante un 401, y avisa si
  // la sesión quedó vencida.
  useEffect(() => {
    registrarRefrescador(refrescarSesion)
    registrarAlVencerSesion(() => {
      if (usuarioRef.current) marcarVencida()
    })
    return () => {
      registrarRefrescador(null)
      registrarAlVencerSesion(null)
    }
  }, [refrescarSesion, marcarVencida])

  // Al volver a la pestaña (el móvil congela los temporizadores en segundo
  // plano): si el token venció o está por vencer, refresca ya.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return
      if (!usuarioRef.current || sesionExpirada) return
      if (expiresAtRef.current - Date.now() <= MARGEN_REFRESCO_MS) void refrescarSesion()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [refrescarSesion, sesionExpirada])

  // Limpia el temporizador al desmontar.
  useEffect(() => limpiarTimer, [limpiarTimer])

  const valor: AuthContextValor = {
    usuario,
    token,
    estaAutenticado: Boolean(token && usuario),
    inicializando,
    cargando,
    error,
    sesionExpirada,
    reconectar,
    login,
    logout,
  }

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}

/** Hook para acceder al contexto de autenticación. */
export function useAuth(): AuthContextValor {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de <AuthProvider>.')
  }
  return ctx
}
