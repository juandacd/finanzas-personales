import { useState } from 'react'
import { appendRow, generarId } from '@/lib/sheets'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP, hoyLocal, parseMontoInput } from '@/lib/format'
import type { TipoInversion } from '@/types/sheets'
import { inputCls } from '@/components/ui'

const TIPO_OPTIONS: { key: TipoInversion; label: string }[] = [
  { key: 'accion', label: 'Acción' },
  { key: 'trading', label: 'Trading' },
  { key: 'cripto', label: 'Cripto' },
  { key: 'fondo', label: 'Fondo/CDT' },
  { key: 'abono_capital', label: 'Abono a capital' },
  { key: 'publicidad', label: 'Publicidad propia' },
  { key: 'negocio', label: 'Negocio propio' },
  { key: 'otro', label: 'Otro' },
]

export default function InversionesIniciales() {
  const { inversiones, refrescar } = useFinanzas()

  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState<TipoInversion>('fondo')
  const [monto, setMonto] = useState('')
  const [fecha, setFecha] = useState(hoyLocal())
  const [notas, setNotas] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  const iniciales = inversiones.filter((ic) => ic.inversion.tipo_registro === 'inicial')

  const montoNum = parseMontoInput(monto)
  const puede = nombre.trim().length > 0 && montoNum > 0 && !guardando

  async function crear() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    setOkMsg(null)
    try {
      await appendRow('Inversiones', {
        id: generarId(),
        nombre: nombre.trim(),
        tipo,
        monto_invertido: montoNum,
        monto_retornado: 0,
        fecha,
        estado: 'activa',
        tipo_registro: 'inicial',
        bolsillo_id: '',
        cuenta_id: '',
        movimiento_id: '',
        notas: notas.trim(),
      })
      await refrescar()
      setNombre('')
      setMonto('')
      setNotas('')
      setOkMsg('Inversión inicial agregada.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-slate-50 dark:bg-slate-700/50 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
        Inversiones que ya tenías <strong>antes</strong> de usar la app. No descuenta
        saldo (esa plata salió antes). Cuando registres un retorno, ahí sí entrará a tu
        cuenta.
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input aria-label="Nombre de la inversión"
          type="text"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre"
          className={`${inputCls} sm:text-sm`}
        />
        <select aria-label="Tipo de inversión"
          value={tipo}
          onChange={(e) => setTipo(e.target.value as TipoInversion)}
          className={`${inputCls} sm:text-sm`}
        >
          {TIPO_OPTIONS.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1">
          <span className="text-slate-400 dark:text-slate-500">$</span>
          <input aria-label="Monto invertido"
            type="text"
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="Monto invertido"
            className={`${inputCls} text-right sm:text-sm`}
          />
        </div>
        <label className="text-sm">
          <span className="mb-1 block text-slate-500 dark:text-slate-400">Fecha</span>
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className={`${inputCls} sm:text-sm`}
          />
        </label>
        <input aria-label="Notas de la inversión"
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
          {guardando ? 'Agregando…' : 'Agregar inversión inicial'}
        </button>
        {okMsg && !guardando && (
          <span className="text-sm font-medium text-green-700 dark:text-green-400">✓ {okMsg}</span>
        )}
      </div>

      {iniciales.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700/50 rounded-lg border border-slate-200 dark:border-slate-700">
          {iniciales.map(({ inversion, resultado }) => (
            <li
              key={inversion.id}
              className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
            >
              <span className="min-w-0 truncate text-slate-800 dark:text-slate-200">
                {inversion.nombre}
              </span>
              <span className="shrink-0 text-slate-500 dark:text-slate-400">
                {formatCOP(Number(inversion.monto_invertido) || 0)}
                {resultado !== 0 && (
                  <> · resultado {formatCOP(resultado)}</>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
