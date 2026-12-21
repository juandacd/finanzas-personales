import { useState } from 'react'
import { appendRow, generarId } from '@/lib/sheets'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP, hoyLocal, parseMontoInput } from '@/lib/format'
import { inputCls } from '@/components/ui'

export default function PrestamosIniciales() {
  const { prestamos, refrescar } = useFinanzas()

  const [persona, setPersona] = useState('')
  const [monto, setMonto] = useState('')
  const [fechaPrestamo, setFechaPrestamo] = useState(hoyLocal())
  const [fechaEsperada, setFechaEsperada] = useState('')
  const [notas, setNotas] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  const iniciales = prestamos.filter((p) => p.prestamo.tipo_registro === 'inicial')

  const montoNum = parseMontoInput(monto)
  const puede = persona.trim().length > 0 && montoNum > 0 && !guardando

  async function crear() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    setOkMsg(null)
    try {
      await appendRow('Prestamos', {
        id: generarId(),
        persona: persona.trim(),
        monto: montoNum,
        fecha_prestamo: fechaPrestamo,
        fecha_esperada: fechaEsperada,
        monto_pagado: 0,
        estado: 'pendiente',
        tipo_registro: 'inicial',
        movimiento_id: '',
        notas: notas.trim(),
      })
      await refrescar()
      setPersona('')
      setMonto('')
      setFechaEsperada('')
      setNotas('')
      setOkMsg('Préstamo inicial agregado.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-slate-50 dark:bg-slate-700/50 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
        Dinero que ya te debían <strong>antes</strong> de usar la app. No descuenta
        saldo (esa plata salió antes). Cuando te paguen, regístralo en la página
        Préstamos y ahí sí entrará a tu cuenta.
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input aria-label="Persona que te debe"
          type="text"
          value={persona}
          onChange={(e) => setPersona(e.target.value)}
          placeholder="Persona"
          className={`${inputCls} sm:text-sm`}
        />
        <div className="flex items-center gap-1">
          <span className="text-slate-400 dark:text-slate-500">$</span>
          <input aria-label="Monto prestado"
            type="text"
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="Monto"
            className={`${inputCls} text-right sm:text-sm`}
          />
        </div>
        <label className="text-sm">
          <span className="mb-1 block text-slate-500 dark:text-slate-400">Fecha del préstamo</span>
          <input
            type="date"
            value={fechaPrestamo}
            onChange={(e) => setFechaPrestamo(e.target.value)}
            className={`${inputCls} sm:text-sm`}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-slate-500 dark:text-slate-400">Fecha esperada (opcional)</span>
          <input
            type="date"
            value={fechaEsperada}
            onChange={(e) => setFechaEsperada(e.target.value)}
            className={`${inputCls} sm:text-sm`}
          />
        </label>
        <input aria-label="Notas del préstamo"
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
          {guardando ? 'Agregando…' : 'Agregar préstamo inicial'}
        </button>
        {okMsg && !guardando && (
          <span className="text-sm font-medium text-green-700 dark:text-green-400">✓ {okMsg}</span>
        )}
      </div>

      {iniciales.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700/50 rounded-lg border border-slate-200 dark:border-slate-700">
          {iniciales.map(({ prestamo, pendiente }) => (
            <li
              key={prestamo.id}
              className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
            >
              <span className="min-w-0 truncate text-slate-800 dark:text-slate-200">
                {prestamo.persona}
              </span>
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
