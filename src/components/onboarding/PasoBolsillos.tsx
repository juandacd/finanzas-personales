import { useMemo, useState } from 'react'
import { useFinanzas } from '@/lib/FinanzasContext'
import {
  PLANTILLAS,
  aDestinoSaldo,
  bolsillosDePlantilla,
  destinoAConfig,
  destinoDesdeConfig,
  permisoBolsillos,
  plantillaPorId,
  repartirSaldo,
  type DestinoConfig,
  type IdPlantilla,
} from '@/lib/onboarding'
import { aplicarPlantilla, totalSaldos } from '@/lib/onboardingEscritura'
import { formatCOP } from '@/lib/format'
import { alTeclearRadios, inputCls } from '@/components/ui'
import { useDatosHoja } from './useDatosHoja'

/** Pantalla 3: ¿Cómo quieres organizarlo? */
export default function PasoBolsillos({
  registrarAcciones,
  onAvanzar,
  onPersonalizado,
  irA,
}: {
  registrarAcciones: (a: { continuar: () => Promise<void>; puede: boolean }) => void
  onAvanzar: () => Promise<void>
  onPersonalizado: () => Promise<void>
  irA: (ruta: string) => Promise<void>
}) {
  const datos = useDatosHoja()
  const { refrescar } = useFinanzas()
  const permiso = permisoBolsillos(datos)
  const [id, setId] = useState<IdPlantilla | null>(null)
  const [destino, setDestino] = useState<DestinoConfig>(() => destinoDesdeConfig(datos.config))
  const [ayuda, setAyuda] = useState(false)

  const total = totalSaldos(datos.cuentas)
  const plantilla = id ? plantillaPorId(id) : null
  // Vista previa con ids ficticios (posición): no se escribe nada.
  const vista = useMemo(() => {
    if (!plantilla) return []
    const base = bolsillosDePlantilla(plantilla, (() => {
      let n = 0
      return () => `v${n++}`
    })())
    const reparto = repartirSaldo(total, base, aDestinoSaldo(destino, base))
    return base.map((b) => ({ ...b, saldo: reparto[b.id] }))
  }, [plantilla, total, destino])

  async function continuar() {
    if (permiso !== 'permitido') return onPersonalizado()
    if (!id) return
    const r = await aplicarPlantilla(datos, id, destino)
    await refrescar({ enSegundoPlano: true })
    if (r === 'personalizado') return onPersonalizado()
    await onAvanzar()
  }
  registrarAcciones({ continuar, puede: permiso !== 'permitido' || id !== null })

  if (permiso !== 'permitido') {
    return (
      <div className="space-y-3">
        <p className="rounded-lg bg-slate-100 p-4 text-sm text-slate-700 dark:bg-slate-700/40 dark:text-slate-200">
          <strong>Ya configuraste esto.</strong> No tocamos tus bolsillos para no cambiar lo que ya hiciste.
        </p>
        <button type="button" onClick={() => void irA('/configuracion#bolsillos')} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">
          Ver mis bolsillos en Configuración
        </button>
      </div>
    )
  }

  const opcionesDestino = plantilla ? plantilla.bolsillos : []

  return (
    <div className="space-y-4">
      <div className="text-sm text-slate-500 dark:text-slate-400">
        Cada ingreso se reparte en <strong>bolsillos</strong>.{' '}
        <button type="button" onClick={() => setAyuda((v) => !v)} className="font-medium text-brand-600 hover:underline dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">
          ¿Qué es un bolsillo?
        </button>
        {ayuda && (
          <p className="mt-2 rounded-lg bg-brand-50 p-3 text-slate-700 dark:bg-brand-900/30 dark:text-slate-200" role="note">
            Es como un sobre: apartas una parte de cada ingreso para algo, y así sabes cuánto puedes gastar de verdad.
          </p>
        )}
      </div>

      <div role="radiogroup" aria-label="Plantilla de bolsillos" className="grid gap-2" tabIndex={-1} onKeyDown={alTeclearRadios}>
        {PLANTILLAS.map((p, i) => {
          const activo = id === p.id
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={activo}
              tabIndex={activo || (!id && i === 0) ? 0 : -1}
              onClick={() => setId(p.id)}
              className={[
                'rounded-lg border p-3 text-left transition-colors',
                activo
                  ? 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-900/30'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600',
              ].join(' ')}
            >
              <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{p.titulo}</span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{p.explicacion}</span>
              <span className="mt-1.5 block text-xs text-slate-600 dark:text-slate-300">
                {p.bolsillos.map((b) => `${b.nombre} ${b.porcentaje} %`).join(' · ')}
              </span>
            </button>
          )
        })}
      </div>

      {plantilla && total !== 0 && (
        <div className="space-y-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
              ¿A qué bolsillo va lo que tienes hoy?
            </span>
            <select
              className={inputCls}
              value={destinoAConfig(destino)}
              onChange={(e) => {
                const v = e.target.value
                setDestino(v === 'porcentaje' ? 'porcentaje' : v === 'gasto' ? 'gasto' : Number(v.slice(2)))
              }}
            >
              <option value="gasto">{opcionesDestino.find((b) => b.tipo === 'gasto')?.nombre ?? 'Bolsillo de gasto'} (recomendado)</option>
              {opcionesDestino.map((b, i) => (
                <option key={b.nombre} value={`i:${i}`}>{b.nombre}</option>
              ))}
              <option value="porcentaje">Repartir según mis %</option>
            </select>
          </label>
          <ul className="space-y-1 text-sm text-slate-600 dark:text-slate-300">
            {vista.map((b) => (
              <li key={b.id} className="flex justify-between">
                <span>{b.nombre}</span>
                <span className="tabular-nums">{formatCOP(b.saldo)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
