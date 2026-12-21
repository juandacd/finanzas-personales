import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { useAuth } from './AuthContext'
import {
  conectarSpreadsheetId,
  crearHojaNueva,
  getSpreadsheetIdPara,
  prepararArranque,
  type ArchivoEncontrado,
} from './sheets'
import { formatFecha } from './format'

interface DataContextValor {
  /** Id del archivo de Google Sheets que actúa como base de datos. */
  spreadsheetId: string | null
  /** `true` cuando el arranque terminó y los datos están listos. */
  listo: boolean
  /** `true` mientras se busca, crea o conecta la hoja. */
  cargando: boolean
  error: string | null
  /** Reintenta el último paso tras un error. */
  reintentar: () => void
}

const DataContext = createContext<DataContextValor | null>(null)

/**
 * Estados del arranque (A-02):
 * - buscando: revisando el id guardado o buscando la hoja en Drive.
 * - eleccion: hay que preguntar (varias hojas encontradas, ninguna, o no se
 *   pudo buscar). Nunca se crea una hoja sin que el usuario lo pida.
 * - creando: creando una hoja nueva o conectando la elegida.
 * - listo: hoja conectada y preparada.
 * - error: falló algo; "Reintentar" repite el último paso.
 */
type Estado =
  | { fase: 'buscando' }
  | {
      fase: 'eleccion'
      archivos: ArchivoEncontrado[]
      motivo: 'varias' | 'ninguna' | 'fallo'
    }
  | { fase: 'creando'; texto: string }
  | { fase: 'listo'; id: string; de: string }
  | { fase: 'error'; mensaje: string }

/**
 * Prepara la base de datos (Google Sheets) al haber sesión y muestra las
 * pantallas de búsqueda, elección, carga o error hasta que esté lista. Solo
 * entonces renderiza a sus hijos.
 */
export function DataProvider({ children }: { children: ReactNode }) {
  const { token, usuario, logout } = useAuth()
  const userId = usuario?.id ?? ''
  const [estado, setEstado] = useState<Estado>(() => {
    const id = userId ? getSpreadsheetIdPara(userId) : null
    return id ? { fase: 'listo', id, de: userId } : { fase: 'buscando' }
  })
  /** Hoja conectada sola (exactamente una encontrada): aviso único. */
  const [avisoConexion, setAvisoConexion] = useState<ArchivoEncontrado | null>(null)
  const enCurso = useRef(false)
  const ultimoPaso = useRef<() => Promise<void>>(async () => undefined)
  const usuarioVigente = useRef(userId)
  usuarioVigente.current = userId

  const spreadsheetId = estado.fase === 'listo' && userId && estado.de === userId ? estado.id : null

  /** Ejecuta un paso del arranque con su estado de carga y manejo de error. */
  const ejecutar = useCallback(
    async (paso: () => Promise<void>, cargandoTexto: Estado) => {
      if (enCurso.current || !token || !userId) return
      enCurso.current = true
      ultimoPaso.current = () => ejecutar(paso, cargandoTexto)
      setEstado(cargandoTexto)
      try {
        await paso()
      } catch (e) {
        if (usuarioVigente.current === userId) {
          setEstado({
            fase: 'error',
            mensaje: e instanceof Error ? e.message : 'No se pudo preparar tu hoja.',
          })
        }
      } finally {
        enCurso.current = false
      }
    },
    [token, userId],
  )

  const arrancar = useCallback(
    () =>
      ejecutar(async () => {
        const r = await prepararArranque(userId)
        if (usuarioVigente.current !== userId) return
        if (r.tipo === 'listo') {
          if (r.conectadaAutomaticamente) setAvisoConexion(r.conectadaAutomaticamente)
          setEstado({ fase: 'listo', id: r.id, de: userId })
        } else {
          setEstado({ fase: 'eleccion', archivos: r.archivos, motivo: r.motivo })
        }
      }, { fase: 'buscando' }),
    [ejecutar, userId],
  )

  const crearNueva = useCallback(
    () =>
      ejecutar(async () => {
        const id = await crearHojaNueva(userId)
        if (usuarioVigente.current === userId) setEstado({ fase: 'listo', id, de: userId })
      }, { fase: 'creando', texto: 'Creando tu hoja en Google Drive…' }),
    [ejecutar, userId],
  )

  const conectar = useCallback(
    (texto: string) =>
      ejecutar(async () => {
        const id = await conectarSpreadsheetId(userId, texto)
        if (usuarioVigente.current === userId) setEstado({ fase: 'listo', id, de: userId })
      }, { fase: 'creando', texto: 'Conectando tu hoja…' }),
    [ejecutar, userId],
  )

  // Al cambiar de usuario (o quedar sin usuario) se olvida la hoja anterior.
  useEffect(() => {
    setEstado((e) => (e.fase === 'listo' && e.de === userId ? e : { fase: 'buscando' }))
    setAvisoConexion(null)
  }, [userId])

  useEffect(() => {
    if (token && userId && estado.fase === 'buscando' && !enCurso.current) void arrancar()
  }, [token, userId, estado.fase, arrancar])

  const valor: DataContextValor = {
    spreadsheetId,
    listo: Boolean(spreadsheetId),
    cargando: estado.fase === 'buscando' || estado.fase === 'creando',
    error: estado.fase === 'error' ? estado.mensaje : null,
    reintentar: () => void ultimoPaso.current(),
  }

  if (estado.fase === 'error') {
    return (
      <Pantalla>
        <p className="max-w-md whitespace-pre-line text-red-700 dark:text-red-400">{estado.mensaje}</p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={valor.reintentar} className={botonPrimario}>
            Reintentar
          </button>
          <button type="button" onClick={() => void arrancar()} className={botonSecundario}>
            Volver al inicio
          </button>
        </div>
      </Pantalla>
    )
  }

  if (estado.fase === 'eleccion') {
    return estado.archivos.length > 1 ? (
      <ElegirHoja
        archivos={estado.archivos}
        onUsar={(a) => void conectar(a.id)}
        onNueva={() => void crearNueva()}
      />
    ) : (
      <YaUsasLaApp
        motivo={estado.motivo}
        email={usuario?.email ?? ''}
        onPrimeraVez={() => void crearNueva()}
        onConectar={(texto) => void conectar(texto)}
        onOtraCuenta={() => void logout()}
      />
    )
  }

  if (!spreadsheetId) {
    const texto =
      estado.fase === 'creando' ? estado.texto : 'Buscando tu hoja en Google Drive…'
    return (
      <Pantalla>
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-brand-500" />
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">{texto}</p>
      </Pantalla>
    )
  }

  return (
    <DataContext.Provider value={valor}>
      {avisoConexion && (
        <AvisoConexion archivo={avisoConexion} onCerrar={() => setAvisoConexion(null)} />
      )}
      {children}
    </DataContext.Provider>
  )
}

// ---------------------------------------------------------------------------
// Pantallas
// ---------------------------------------------------------------------------

const botonPrimario =
  'min-h-[44px] sm:min-h-0 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60'
const botonSecundario =
  'min-h-[44px] sm:min-h-0 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700/50'

function Pantalla({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center dark:bg-slate-900">
      {children}
    </div>
  )
}

function Tarjeta({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8 dark:bg-slate-900">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/70 bg-white p-6 shadow-card dark:border-slate-700/70 dark:bg-slate-800">
        {children}
      </div>
    </div>
  )
}

/** Fecha de modificación de Drive (ISO con hora) en formato corto local. */
function fechaModificacion(iso: string): string {
  return iso ? formatFecha(iso) : 'fecha desconocida'
}

/**
 * Paso "¿Ya usas Mis Finanzas en otro dispositivo?" (docs/AUDITORIA.md 3.2, paso 1).
 * Aparece cuando no se encontró ninguna hoja o no se pudo buscar.
 */
function YaUsasLaApp({
  motivo,
  email,
  onPrimeraVez,
  onConectar,
  onOtraCuenta,
}: {
  motivo: 'varias' | 'ninguna' | 'fallo'
  email: string
  onPrimeraVez: () => void
  onConectar: (texto: string) => void
  onOtraCuenta: () => void
}) {
  const [enlace, setEnlace] = useState('')
  const [pegar, setPegar] = useState(false)

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (enlace.trim()) onConectar(enlace)
  }

  return (
    <Tarjeta>
      <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
        ¿Ya usas Mis Finanzas en otro celular o computador?
      </h1>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
        {motivo === 'fallo'
          ? 'No pudimos buscar tu hoja en Google Drive. '
          : `No encontramos ninguna hoja de Mis Finanzas en el Drive de ${email || 'esta cuenta'}. `}
        Si ya la usas en otro dispositivo, conéctala para ver tus datos; si no, empieza
        con una hoja nueva.
      </p>

      <div className="mt-5 space-y-3">
        <button type="button" onClick={onPrimeraVez} className={`${botonPrimario} w-full py-2.5`}>
          No, es mi primera vez
        </button>

        {!pegar ? (
          <button type="button" onClick={() => setPegar(true)} className={`${botonSecundario} w-full py-2.5`}>
            Sí, pegar el enlace de mi hoja
          </button>
        ) : (
          <form onSubmit={enviar} className="space-y-2 rounded-lg border border-slate-200 p-3 text-left dark:border-slate-700">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300" htmlFor="enlace-hoja">
              Enlace de tu hoja
            </label>
            <input aria-label="Enlace o ID de tu hoja de Google"
              id="enlace-hoja"
              type="text"
              // El campo aparece solo después de tocar "pegar el enlace": llevar el foco ahí es lo esperado.
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              value={enlace}
              onChange={(e) => setEnlace(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/…"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              En el otro dispositivo abre la hoja «Mis Finanzas - Datos» en Google Sheets y copia
              la dirección de la página. Solo se puede conectar una hoja creada por esta app con
              esta misma cuenta de Google.
            </p>
            <button type="submit" disabled={!enlace.trim()} className={`${botonPrimario} w-full`}>
              Conectar
            </button>
          </form>
        )}
      </div>

      <p className="mt-5 text-xs text-slate-400 dark:text-slate-500">
        ¿Tu hoja está en otra cuenta de Google?{' '}
        <button type="button" onClick={onOtraCuenta} className="underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">
          Cerrar sesión y entrar con otra
        </button>
      </p>
    </Tarjeta>
  )
}

/** Varias hojas encontradas: el usuario elige. Nunca se borra ni toca ninguna. */
function ElegirHoja({
  archivos,
  onUsar,
  onNueva,
}: {
  archivos: ArchivoEncontrado[]
  onUsar: (a: ArchivoEncontrado) => void
  onNueva: () => void
}) {
  return (
    <Tarjeta>
      <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
        Encontramos {archivos.length} hojas de Mis Finanzas
      </h1>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
        Elige la que quieres usar en este dispositivo. Normalmente es la modificada más
        recientemente. Las demás no se tocan.
      </p>
      <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
        {archivos.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="min-w-0 text-left">
              <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{a.nombre}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Modificada el {fechaModificacion(a.modificado)}
              </p>
            </div>
            <button type="button" onClick={() => onUsar(a)} className={`${botonPrimario} shrink-0`}>
              Usar esta
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onNueva} className={`${botonSecundario} mt-4 w-full`}>
        Empezar con una hoja nueva
      </button>
    </Tarjeta>
  )
}

/** Aviso único tras conectar sola la única hoja encontrada. */
function AvisoConexion({
  archivo,
  onCerrar,
}: {
  archivo: ArchivoEncontrado
  onCerrar: () => void
}) {
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-30 flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div className="flex w-full max-w-xl items-start gap-3 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900 shadow-lg ring-1 ring-brand-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600">
        <p className="flex-1">
          Conectamos tu hoja «{archivo.nombre}» (modificada el {fechaModificacion(archivo.modificado)}).
          Si querías empezar de cero, puedes cambiarla en Diagnóstico.
        </p>
        <button type="button" onClick={onCerrar} className="shrink-0 font-semibold underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">
          Entendido
        </button>
      </div>
    </div>
  )
}

/** Hook para acceder al contexto de datos. */
export function useData(): DataContextValor {
  const ctx = useContext(DataContext)
  if (!ctx) {
    throw new Error('useData debe usarse dentro de <DataProvider>.')
  }
  return ctx
}
