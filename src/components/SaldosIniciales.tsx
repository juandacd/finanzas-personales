import { useState } from 'react'
import { actualizarCamposPorId, detalleError } from '@/lib/sheets'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP, parseMontoInput } from '@/lib/format'
import { repartirSaldo } from '@/lib/onboarding'
import { Ayuda } from '@/components/ui'
import { AYUDA_COINCIDEN, TEXTO_COINCIDEN, etiquetaCuenta, textoNoCoinciden } from '@/lib/textos'

/**
 * Edición de los saldos iniciales de cuentas y bolsillos.
 *
 * Lee las filas del store (no guarda números de fila) y al guardar escribe
 * SOLO la columna `saldo_inicial` de las filas que cambiaron, ubicándolas por
 * id en ese momento (`actualizarCamposPorId`). Así, si una cuenta o bolsillo
 * se borró, renombró o movió entretanto (en otra pestaña o dispositivo), no se
 * resucita ni se pisa nada: o se guardan todos los cambios o ninguno.
 */
export default function SaldosIniciales() {
  const { cuentas, bolsillos, cargando, refrescar } = useFinanzas()
  /** id → texto editado del input. Lo no editado se muestra desde el store. */
  const [editados, setEditados] = useState<Record<string, string>>({})

  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [guardadoOk, setGuardadoOk] = useState(false)
  /** true tras el primer clic con descuadre: pide una confirmación explícita. */
  const [avisoDescuadre, setAvisoDescuadre] = useState(false)

  const texto = (id: string, saldo: number | undefined) =>
    editados[id] ?? String(saldo ?? 0)

  const totalCuentas = cuentas.reduce(
    (acc, c) => acc + parseMontoInput(texto(c.id, c.saldo_inicial)),
    0,
  )
  const totalBolsillos = bolsillos.reduce(
    (acc, b) => acc + parseMontoInput(texto(b.id, b.saldo_inicial)),
    0,
  )
  const diferencia = totalCuentas - totalBolsillos
  const cuadrado = diferencia === 0

  // Bolsillos que pueden recibir saldo repartido (activos y no metas). Los demás
  // conservan su valor; el reparto usa lo que sobra del total de cuentas, así el
  // resultado cuadra exactamente.
  const elegibles = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const primeroGasto = elegibles.find((b) => b.tipo === 'gasto') ?? elegibles[0]

  function aplicarReparto(modo: 'porcentaje' | 'todo') {
    if (elegibles.length === 0 || !primeroGasto) return
    const fijos = bolsillos
      .filter((b) => !elegibles.includes(b))
      .reduce((acc, b) => acc + parseMontoInput(texto(b.id, b.saldo_inicial)), 0)
    const reparto = repartirSaldo(
      totalCuentas - fijos,
      elegibles,
      modo === 'porcentaje' ? { tipo: 'porcentaje' } : { tipo: 'bolsillo', id: primeroGasto.id },
    )
    setGuardadoOk(false)
    setAvisoDescuadre(false)
    setEditados((prev) => {
      const sig = { ...prev }
      for (const b of elegibles) sig[b.id] = String(reparto[b.id])
      return sig
    })
  }

  function cambiarValor(id: string, t: string) {
    setGuardadoOk(false)
    setAvisoDescuadre(false)
    setEditados((prev) => ({ ...prev, [id]: t }))
  }

  /** Solo las filas cuyo valor editado difiere del guardado. */
  function cambiosDe<T extends { id: string; saldo_inicial?: number }>(filas: T[]) {
    return filas
      .filter((f) => f.id in editados && parseMontoInput(editados[f.id]) !== (f.saldo_inicial ?? 0))
      .map((f) => ({ id: f.id, valores: { saldo_inicial: parseMontoInput(editados[f.id]) } }))
  }

  async function guardar() {
    if (!cuadrado && !avisoDescuadre) {
      // Se permite guardar descuadrado, pero solo tras avisar.
      setAvisoDescuadre(true)
      return
    }
    setGuardando(true)
    setError(null)
    setGuardadoOk(false)
    try {
      const cambiosCuentas = cambiosDe(cuentas)
      const cambiosBolsillos = cambiosDe(bolsillos)
      await actualizarCamposPorId('Cuentas', cambiosCuentas)
      await actualizarCamposPorId('Bolsillos', cambiosBolsillos)
      setEditados({})
      setAvisoDescuadre(false)
      setGuardadoOk(true)
      // Propaga los cambios al store para que Inicio, Bolsillos, etc. se
      // actualicen de inmediato sin recargar la página.
      await refrescar()
    } catch (e) {
      setError(detalleError(e) || 'No se pudieron guardar los saldos.')
      // Si las cuentas se guardaron y los bolsillos no, el store debe reflejarlo.
      await refrescar().catch(() => undefined)
    } finally {
      setGuardando(false)
    }
  }

  if (cargando && cuentas.length === 0 && bolsillos.length === 0) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
        Cargando saldos…
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Cuentas */}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">Cuentas</h3>
        <div className="divide-y divide-slate-100 dark:divide-slate-700/50 rounded-lg border border-slate-200 dark:border-slate-700">
          {cuentas.map((c) => (
            <FilaSaldo
              key={c.id}
              nombre={c.nombre}
              etiqueta={etiquetaCuenta(c.tipo)}
              valor={texto(c.id, c.saldo_inicial)}
              onChange={(t) => cambiarValor(c.id, t)}
            />
          ))}
        </div>
        <TotalLinea label="Total cuentas" valor={totalCuentas} />
      </div>

      {/* Bolsillos */}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">Bolsillos</h3>
        <div className="divide-y divide-slate-100 dark:divide-slate-700/50 rounded-lg border border-slate-200 dark:border-slate-700">
          {bolsillos.map((b) => (
            <FilaSaldo
              key={b.id}
              nombre={b.nombre}
              color={b.color}
              valor={texto(b.id, b.saldo_inicial)}
              onChange={(t) => cambiarValor(b.id, t)}
            />
          ))}
        </div>
        <TotalLinea label="Total bolsillos" valor={totalBolsillos} />
        {primeroGasto && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => aplicarReparto('porcentaje')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
            >
              Repartir según mis %
            </button>
            <button
              type="button"
              onClick={() => aplicarReparto('todo')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
            >
              Todo a «{primeroGasto.nombre}»
            </button>
          </div>
        )}
      </div>

      {/* Indicador de cuadre */}
      {cuadrado ? (
        <div className="rounded-lg bg-green-50 dark:bg-green-900/30 px-4 py-3 text-sm font-medium text-green-700 dark:text-green-400">
          {TEXTO_COINCIDEN} ({formatCOP(totalCuentas)}).
        </div>
      ) : (
        <div className="rounded-lg bg-red-50 dark:bg-red-900/30 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          <p className="font-medium">
            {textoNoCoinciden(formatCOP(Math.abs(diferencia)))}{' '}
            {diferencia > 0 ? '(sobra en cuentas)' : '(sobra en bolsillos)'}
            <Ayuda texto={AYUDA_COINCIDEN} etiqueta="¿Qué significa que no coincidan?" />
          </p>
          <p className="mt-1">
            El total de cuentas debe ser igual al total de bolsillos.
          </p>
        </div>
      )}

      {avisoDescuadre && !cuadrado && (
        <p
          role="alert"
          className="rounded-lg bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300"
        >
          Cuentas y bolsillos no cuadran por {formatCOP(Math.abs(diferencia))}. Puedes guardar
          igual y ajustarlo después, pero tus saldos mostrarán esa diferencia.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="whitespace-pre-line rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400"
        >
          {error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={guardar}
          disabled={guardando}
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          {guardando
            ? 'Guardando…'
            : avisoDescuadre && !cuadrado
              ? 'Guardar de todas formas'
              : 'Guardar saldos iniciales'}
        </button>
        {guardadoOk && !guardando && (
          <span className="text-sm font-medium text-green-700 dark:text-green-400">
            ✓ Guardado
          </span>
        )}
      </div>
    </div>
  )
}

function FilaSaldo({
  nombre,
  etiqueta,
  color,
  valor,
  onChange,
}: {
  nombre: string
  etiqueta?: string
  color?: string
  valor: string
  onChange: (texto: string) => void
}) {
  const monto = parseMontoInput(valor)
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      {color && (
        <span
          className="h-6 w-6 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{nombre}</p>
        {etiqueta && <p className="text-xs text-slate-400 dark:text-slate-500">{etiqueta}</p>}
      </div>
      <div className="text-right">
        <div className="flex items-center gap-1">
          <span className="text-slate-400 dark:text-slate-500">$</span>
          <input aria-label={`Saldo inicial de ${nombre}`}
            type="text"
            inputMode="numeric"
            value={valor}
            onChange={(e) => onChange(e.target.value)}
            className="w-32 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1.5 text-right text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            placeholder="0"
          />
        </div>
        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{formatCOP(monto)}</p>
      </div>
    </div>
  )
}

function TotalLinea({ label, valor }: { label: string; valor: number }) {
  return (
    <div className="mt-2 flex justify-between px-1 text-sm">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCOP(valor)}</span>
    </div>
  )
}
