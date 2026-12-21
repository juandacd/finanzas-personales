import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useFinanzas } from '@/lib/FinanzasContext'
import { upsertConfig } from '@/lib/sheets'
import {
  CLAVES_ONBOARDING,
  derivarPrimerosPasos,
  estadoOnboarding,
  mostrarPrimerosPasos,
} from '@/lib/onboarding'

/** Tarjeta "Primeros pasos" de Inicio: se deriva de los datos, no guarda estado propio. */
export default function PrimerosPasos() {
  const { cargando, error, config, cuentas, movimientos, gastosFijos, prestamos, deudas, inversiones, refrescar } =
    useFinanzas()
  const [ocupado, setOcupado] = useState(false)
  const [falla, setFalla] = useState<string | null>(null)

  const estado = estadoOnboarding({ config, movimientos })
  const pasos = derivarPrimerosPasos({ config, cuentas, movimientos, gastosFijos, prestamos, deudas, inversiones })
  if (cargando || error || !mostrarPrimerosPasos(estado, config, pasos)) return null

  async function escribir(clave: string, valor: string) {
    if (ocupado) return
    setOcupado(true)
    setFalla(null)
    try {
      await upsertConfig(clave, valor)
      await refrescar({ enSegundoPlano: true })
    } catch (e) {
      setFalla(e instanceof Error ? e.message : 'No se pudo guardar. Intenta de nuevo.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800" aria-label="Primeros pasos">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Primeros pasos <span className="font-normal text-slate-500 dark:text-slate-400">({pasos.hechos}/{pasos.total})</span>
        </h2>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => void escribir(CLAVES_ONBOARDING.checklistOculta, 'true')}
          className="text-sm text-slate-500 hover:underline disabled:opacity-50 dark:text-slate-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
        >
          Ocultar
        </button>
      </div>
      <ul className="mt-3 space-y-2">
        {pasos.items.map((i) => (
          <li key={i.id} className="flex items-center gap-2 text-sm">
            <span aria-hidden="true" className={i.hecho ? 'text-green-600' : 'text-slate-400'}>{i.hecho ? '✓' : '○'}</span>
            <Link
              to={i.to}
              className={i.hecho ? 'text-slate-400 line-through dark:text-slate-500' : 'text-slate-800 hover:underline dark:text-slate-200'}
            >
              {i.titulo}
            </Link>
          </li>
        ))}
      </ul>
      {estado === 'pospuesto' && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => void escribir(CLAVES_ONBOARDING.pospuesto, 'false')}
          className="mt-3 text-sm font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
        >
          Continuar asistente
        </button>
      )}
      {falla && <p className="mt-2 text-sm text-red-600" role="alert">{falla}</p>}
    </section>
  )
}
