import { useState } from 'react'
import { useFinanzas } from '@/lib/FinanzasContext'
import { guardarHistorialCiclo, upsertConfig } from '@/lib/sheets'
import { agregarRegimen, type FrecuenciaPago, type Regimen } from '@/lib/ciclo'
import { CLAVES_ONBOARDING } from '@/lib/onboarding'
import { Campo, alTeclearRadios, inputCls } from '@/components/ui'

const OPCIONES: { value: FrecuenciaPago; titulo: string; ayuda: string }[] = [
  { value: 'mensual', titulo: 'Cada mes', ayuda: 'Te pagan una vez al mes.' },
  { value: 'quincenal', titulo: 'Cada quincena', ayuda: 'Te pagan dos veces al mes.' },
  { value: 'semanal', titulo: 'Cada semana', ayuda: 'Te pagan cada semana.' },
  { value: 'libre', titulo: 'Variable o independiente', ayuda: 'Recibes dinero cualquier día.' },
]
const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

/** Pantalla 1: ¿Cada cuánto recibes tu dinero? (nada viene preseleccionado). */
export default function PasoCiclo({
  registrarAcciones,
  onAvanzar,
}: {
  registrarAcciones: (a: { continuar: () => Promise<void>; puede: boolean }) => void
  onAvanzar: () => Promise<void>
}) {
  const { config, historialCiclo } = useFinanzas()
  const [frecuencia, setFrecuencia] = useState<FrecuenciaPago | null>(null)
  const [dia, setDia] = useState('')

  const diaNum = Number(dia)
  const diaValido =
    dia.trim() === '' ||
    (frecuencia === 'mensual' && Number.isInteger(diaNum) && diaNum >= 1 && diaNum <= 31) ||
    (frecuencia === 'semanal' && Number.isInteger(diaNum) && diaNum >= 0 && diaNum <= 6)

  async function continuar() {
    if (!frecuencia) return
    const entrada: Regimen = {
      desde: '1900-01-01',
      ciclo: frecuencia,
      dia_pago:
        (frecuencia === 'mensual' || frecuencia === 'semanal') && dia.trim() !== ''
          ? Number(dia)
          : null,
      ventana_pago_dias: null,
      nota: '',
    }
    await guardarHistorialCiclo(agregarRegimen(historialCiclo, entrada, config))
    await upsertConfig(CLAVES_ONBOARDING.cicloConfirmado, 'true')
    await onAvanzar()
  }
  registrarAcciones({ continuar, puede: frecuencia !== null && diaValido })

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Un <strong>ciclo</strong> es el tiempo entre un pago y el siguiente: la app lo usa para tus
        presupuestos y estadísticas.
      </p>
      <div role="radiogroup" aria-label="Frecuencia de pago" className="grid gap-2" tabIndex={-1} onKeyDown={alTeclearRadios}>
        {OPCIONES.map((o, i) => {
          const activo = frecuencia === o.value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={activo}
              tabIndex={activo || (!frecuencia && i === 0) ? 0 : -1}
              onClick={() => {
                setFrecuencia(o.value)
                setDia('')
              }}
              className={[
                'rounded-lg border p-3 text-left transition-colors',
                activo
                  ? 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-900/30'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600',
              ].join(' ')}
            >
              <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{o.titulo}</span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{o.ayuda}</span>
            </button>
          )
        })}
      </div>
      {frecuencia === 'mensual' && (
        <Campo label="Día de pago (opcional, 1–31)">
          <input type="number" min={1} max={31} value={dia} onChange={(e) => setDia(e.target.value)} className={inputCls} />
        </Campo>
      )}
      {frecuencia === 'semanal' && (
        <Campo label="Día de pago (opcional)">
          <select value={dia} onChange={(e) => setDia(e.target.value)} className={inputCls}>
            <option value="">Sin definir</option>
            {DIAS_SEMANA.map((d, i) => (
              <option key={d} value={i}>{d}</option>
            ))}
          </select>
        </Campo>
      )}
    </div>
  )
}
