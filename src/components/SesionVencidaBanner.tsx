import { useState } from 'react'
import { useAuth } from '@/lib/AuthContext'
import { useFinanzas } from '@/lib/FinanzasContext'

/**
 * Aviso no bloqueante cuando la sesión de Google venció y no se pudo renovar
 * sola. No tapa la app: el usuario conserva lo que tenía abierto (incluso un
 * formulario a medias). Al tocar, el token se pide DENTRO del clic, que es lo
 * que permite abrir el popup de Google. Tras reconectar solo se refrescan los
 * datos: no se reintenta automáticamente ninguna escritura.
 */
export default function SesionVencidaBanner() {
  const { sesionExpirada, reconectar, error } = useAuth()
  const { refrescar } = useFinanzas()
  const [conectando, setConectando] = useState(false)

  if (!sesionExpirada) return null

  async function alTocar() {
    setConectando(true)
    try {
      if (await reconectar()) void refrescar({ enSegundoPlano: true })
    } finally {
      setConectando(false)
    }
  }

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-40 flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]"
    >
      <div className="w-full max-w-xl rounded-xl bg-amber-100 px-4 py-2.5 text-sm text-amber-900 shadow-lg ring-1 ring-amber-300 dark:bg-amber-900/90 dark:text-amber-100 dark:ring-amber-700">
        <button
          type="button"
          onClick={alTocar}
          disabled={conectando}
          className="flex w-full items-center justify-between gap-3 text-left font-medium disabled:opacity-70 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0"
        >
          <span>
            {conectando ? 'Reconectando…' : 'Tu sesión de Google venció. Toca para reconectar'}
          </span>
          <span className="shrink-0 rounded-full bg-amber-600 px-3 py-1 text-xs font-semibold text-white">
            Reconectar
          </span>
        </button>
        {error && !conectando && <p className="mt-1 text-xs">{error}</p>}
      </div>
    </div>
  )
}
