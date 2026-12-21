import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** ¿Hay red? Escucha los eventos online/offline del navegador. */
function useEnLinea(): boolean {
  const [enLinea, setEnLinea] = useState(() => navigator.onLine)
  useEffect(() => {
    const alCambiar = () => setEnLinea(navigator.onLine)
    window.addEventListener('online', alCambiar)
    window.addEventListener('offline', alCambiar)
    return () => {
      window.removeEventListener('online', alCambiar)
      window.removeEventListener('offline', alCambiar)
    }
  }, [])
  return enLinea
}

/**
 * Avisos de la app instalable: "Sin conexión" y "Hay una versión nueva".
 * La versión nueva NUNCA se aplica sola: se recarga solo cuando el usuario toca
 * "Actualizar", para no perder un formulario a medias.
 */
export default function AvisosPWA() {
  const enLinea = useEnLinea()
  const {
    needRefresh: [hayNueva],
    updateServiceWorker,
  } = useRegisterSW()

  return (
    <>
      {!enLinea && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(5.5rem,env(safe-area-inset-bottom))] sm:pb-4"
        >
          <p className="w-full max-w-xl rounded-xl bg-slate-800 px-4 py-2.5 text-sm text-white shadow-lg ring-1 ring-slate-600 dark:bg-slate-700">
            <strong>Sin conexión.</strong> Puedes ver la app, pero tus datos de Google no cargan ni se guardan hasta que vuelvas a tener internet.
          </p>
        </div>
      )}
      {hayNueva && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-40 flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]"
        >
          <div className="flex w-full max-w-xl items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-2 text-sm text-brand-900 shadow-lg ring-1 ring-brand-300 dark:bg-brand-900/90 dark:text-brand-50 dark:ring-brand-700">
            <span>Hay una versión nueva.</span>
            <button
              type="button"
              onClick={() => void updateServiceWorker(true)}
              className="min-h-[44px] rounded-lg bg-brand-500 px-4 font-medium text-white hover:bg-brand-600 sm:min-h-0 sm:py-1.5"
            >
              Actualizar
            </button>
          </div>
        </div>
      )}
    </>
  )
}
