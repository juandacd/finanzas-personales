import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useFinanzas } from '@/lib/FinanzasContext'
import { upsertConfig } from '@/lib/sheets'
import { CLAVES_ONBOARDING, estadoOnboarding, pasoGuardado } from '@/lib/onboarding'
import { silenciarOnboarding } from '@/lib/onboardingEscritura'
import PasoCiclo from './PasoCiclo'
import PasoCuentas from './PasoCuentas'
import PasoBolsillos from './PasoBolsillos'
import PasoListo from './PasoListo'

const TITULOS = [
  '¿Cada cuánto recibes tu dinero?',
  '¿Dónde tienes tu plata hoy?',
  '¿Cómo quieres organizarlo?',
  '¡Listo!',
]

/**
 * Puerta del asistente de primer uso. No muestra nada hasta que los datos
 * cargan; a quien ya usaba la app le escribe en silencio las marcas de
 * "completo" y "checklist oculta" y no le muestra nada.
 */
export default function Asistente({ onIr }: { onIr: (ruta: string) => void }) {
  const { cargando, error, config, movimientos, refrescar } = useFinanzas()
  const estado = estadoOnboarding({ config, movimientos })
  const cargado = !cargando && !error
  const silencioHecho = useRef(false)
  const inicioHecho = useRef(false)
  const [iniciado, setIniciado] = useState(false)

  useEffect(() => {
    if (!cargado) return
    if (estado === 'silenciar' && !silencioHecho.current) {
      silencioHecho.current = true
      void silenciarOnboarding()
        .then(() => refrescar({ enSegundoPlano: true }))
        .catch(() => {
          silencioHecho.current = false
        })
    }
  }, [cargado, estado, refrescar])

  // Hoja nueva: se anota el paso 1 ANTES de mostrar nada, así escribir
  // `ciclo_confirmado` en la pantalla 1 no la confunde con una hoja de usuario existente.
  useEffect(() => {
    if (!cargado || estado !== 'mostrar' || inicioHecho.current) return
    inicioHecho.current = true
    const yaEmpezado = config.some((c) => c.clave === CLAVES_ONBOARDING.paso)
    if (yaEmpezado) {
      setIniciado(true)
      return
    }
    void upsertConfig(CLAVES_ONBOARDING.paso, '1')
      .then(() => refrescar({ enSegundoPlano: true }))
      .then(() => setIniciado(true))
      .catch(() => {
        inicioHecho.current = false
      })
  }, [cargado, estado, config, refrescar])

  if (!cargado || estado !== 'mostrar' || !iniciado) return null
  return <Pantalla onIr={onIr} />
}

function Pantalla({ onIr }: { onIr: (ruta: string) => void }) {
  const { config, refrescar } = useFinanzas()
  const [paso, setPaso] = useState(() => pasoGuardado(config))
  const [ocupado, setOcupado] = useState(false)
  const [falla, setFalla] = useState<string | null>(null)
  const acciones = useRef<{ continuar: () => Promise<void>; puede: boolean }>({
    continuar: async () => {},
    puede: true,
  })
  const [, forzar] = useState(0)

  function registrarAcciones(a: { continuar: () => Promise<void>; puede: boolean }) {
    const cambio = acciones.current.puede !== a.puede
    acciones.current = a
    if (cambio) queueMicrotask(() => forzar((n) => n + 1))
  }

  /** Guarda el avance (paso siguiente) y cambia de pantalla. */
  async function avanzarA(n: number) {
    await upsertConfig(CLAVES_ONBOARDING.paso, String(n))
    await refrescar({ enSegundoPlano: true })
    setPaso(n)
    setFalla(null)
  }
  const avanzar = () => avanzarA(Math.min(4, paso + 1))

  async function ejecutar(f: () => Promise<void>) {
    if (ocupado) return
    setOcupado(true)
    setFalla(null)
    try {
      await f()
    } catch (e) {
      setFalla(e instanceof Error ? e.message : 'No se pudo guardar. Intenta de nuevo.')
    } finally {
      setOcupado(false)
    }
  }

  async function terminar(ruta: string) {
    await upsertConfig(CLAVES_ONBOARDING.completo, 'true')
    await refrescar({ enSegundoPlano: true })
    onIr(ruta)
  }

  async function despues() {
    await upsertConfig(CLAVES_ONBOARDING.pospuesto, 'true')
    await refrescar({ enSegundoPlano: true })
  }

  /** Cierra el asistente (queda pospuesto, retomable) y navega. */
  async function irA(ruta: string) {
    await ejecutar(async () => {
      await despues()
      onIr(ruta)
    })
  }

  const ultimo = paso === 4

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-slate-50 dark:bg-slate-900" role="dialog" aria-modal="true" aria-label="Configuración inicial">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between text-sm">
          <span className="text-slate-500 dark:text-slate-400">Paso {paso} de 4</span>
          <button
            type="button"
            disabled={ocupado}
            onClick={() => void ejecutar(despues)}
            className="text-slate-500 hover:underline disabled:opacity-50 dark:text-slate-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
          >
            Hacer esto después
          </button>
        </div>
        <div className="mb-6 flex gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= paso ? 'bg-brand-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
          ))}
        </div>

        <h1 className="mb-4 text-xl font-semibold text-slate-900 dark:text-slate-100">{TITULOS[paso - 1]}</h1>

        <div className="flex-1">
          {paso === 1 && <PasoCiclo registrarAcciones={registrarAcciones} onAvanzar={avanzar} />}
          {paso === 2 && (
            <PasoCuentas registrarAcciones={registrarAcciones} onAvanzar={avanzar} onPersonalizado={avanzar} irA={irA} />
          )}
          {paso === 3 && (
            <PasoBolsillos registrarAcciones={registrarAcciones} onAvanzar={avanzar} onPersonalizado={avanzar} irA={irA} />
          )}
          {paso === 4 && <PasoListo irA={irA} />}
        </div>

        {falla && (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-400" role="alert">
            {falla}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          {!ultimo && (
            <>
              <button
                type="button"
                disabled={ocupado || paso === 1}
                onClick={() => setPaso((p) => Math.max(1, p - 1))}
                className="rounded-md px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
              >
                Atrás
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void ejecutar(avanzar)}
                className="rounded-md px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
              >
                Saltar
              </button>
              <button
                type="button"
                disabled={ocupado || !acciones.current.puede}
                onClick={() => void ejecutar(() => acciones.current.continuar())}
                className="ml-auto rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
              >
                {ocupado ? 'Guardando…' : 'Continuar'}
              </button>
            </>
          )}
          {ultimo && (
            <>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setPaso(3)}
                className="rounded-md px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
              >
                Atrás
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void ejecutar(() => terminar('/'))}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
              >
                Ir al inicio
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void ejecutar(() => terminar('/gasto'))}
                className="ml-auto rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
              >
                Registrar mi primer gasto
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
