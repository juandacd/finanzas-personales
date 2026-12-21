import { useState } from 'react'
import { appendRow, generarId } from '@/lib/sheets'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP, hoyLocal, parseMontoInput } from '@/lib/format'
import { inputCls } from '@/components/ui'

export default function DeudasIniciales() {
  const { deudas, refrescar } = useFinanzas()

  const [acreedor, setAcreedor] = useState('')
  const [monto, setMonto] = useState('')
  const [fechaDeuda, setFechaDeuda] = useState(hoyLocal())
  const [fechaVence, setFechaVence] = useState('')
  const [notas, setNotas] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  const iniciales = deudas.filter((d) => d.deuda.tipo_registro === 'inicial')

  const montoNum = parseMontoInput(monto)
  const puede = acreedor.trim().length > 0 && montoNum > 0 && !guardando

  async function crear() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    setOkMsg(null)
    try {
      await appendRow('Deudas', {
        id: generarId(),
        acreedor: acreedor.trim(),
        monto: montoNum,
        fecha_deuda: fechaDeuda,
        fecha_vencimiento: fechaVence,
        monto_pagado: 0,
        estado: 'pendiente',
        tipo_registro: 'inicial',
        movimiento_id: '',
        notas: notas.trim(),
      })
      await refrescar()
      setAcreedor('')
      setMonto('')
      setFechaVence('')
      setNotas('')
      setOkMsg('Deuda inicial agregada.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-slate-50 dark:bg-slate-700/50 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
        Plata que ya debías <strong>antes</strong> de usar la app. No cambia tus
        saldos (esa plata entró antes). Cuando la pagues, regístralo en la página
        Deudas y ahí sí saldrá de tu cuenta.
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input aria-label="Acreedor"
          type="text"
          value={acreedor}
          onChange={(e) => setAcreedor(e.target.value)}
          placeholder="Acreedor (a quién le debes)"
          className={`${inputCls} sm:text-sm`}
        />
        <div className="flex items-center gap-1">
          <span className="text-slate-400 dark:text-slate-500">$</span>
          <input aria-label="Monto que debes"
            type="text"
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="Monto que debes"
            className={`${inputCls} text-right sm:text-sm`}
          />
        </div>
        <label className="text-sm">
          <span className="mb-1 block text-slate-500 dark:text-slate-400">Fecha de la deuda</span>
          <input
            type="date"
            value={fechaDeuda}
            onChange={(e) => setFechaDeuda(e.target.value)}
            className={`${inputCls} sm:text-sm`}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-slate-500 dark:text-slate-400">Vencimiento (opcional)</span>
          <input
            type="date"
            value={fechaVence}
            onChange={(e) => setFechaVence(e.target.value)}
            className={`${inputCls} sm:text-sm`}
          />
        </label>
        <input aria-label="Notas de la deuda"
          type="text"
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Notas (opcional)"
          className={`${inputCls} sm:text-sm sm:col-span-2`}
        />
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">{error}</p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={crear}
          disabled={!puede}
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          {guardando ? 'Agregando…' : 'Agregar deuda inicial'}
        </button>
        {okMsg && !guardando && (
          <span className="text-sm font-medium text-green-700 dark:text-green-400">✓ {okMsg}</span>
        )}
      </div>

      {iniciales.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700/50 rounded-lg border border-slate-200 dark:border-slate-700">
          {iniciales.map(({ deuda, pendiente }) => (
            <li key={deuda.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 truncate text-slate-800 dark:text-slate-200">{deuda.acreedor}</span>
              <span className="shrink-0 text-slate-500 dark:text-slate-400">
                pendiente {formatCOP(pendiente)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
