import { useEffect, useMemo, useState } from 'react'
import { appendRow, generarId, updateRowById } from '@/lib/sheets'
import { cerrarBolsillo, esUltimoGasto, reasignarPorcentaje, trasladoParaCerrar } from '@/lib/borrados'
import { Acciones, Alerta, Modal, inputCls } from '@/components/ui'
import ArchivadosConSaldo from '@/components/ArchivadosConSaldo'
import { etiquetaBolsillo } from '@/lib/textos'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP } from '@/lib/format'
import { PALETA } from '@/lib/paleta'
import type { BolsilloRow, TipoBolsillo } from '@/types/sheets'


/** Porcentaje desde texto (admite decimales con , o .). */
function parsePct(t: string): number {
  const s = t.replace(',', '.').replace(/[^\d.]/g, '')
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

interface Draft {
  key: string
  id: string
  nombre: string
  porcentaje: string
  color: string
  tipo: TipoBolsillo
  nuevo: boolean
  original?: BolsilloRow
}

function aDraft(b: BolsilloRow): Draft {
  return {
    key: b.id,
    id: b.id,
    nombre: b.nombre,
    porcentaje: String(b.porcentaje),
    color: b.color,
    tipo: b.tipo,
    nuevo: false,
    original: b,
  }
}

export default function BolsillosConfig() {
  const { bolsillos, movimientos, saldos, refrescar } = useFinanzas()

  // Solo bolsillos que participan en el reparto: activos y no-meta.
  const participantes = useMemo(
    () => bolsillos.filter((b) => b.activo && b.tipo !== 'meta'),
    [bolsillos],
  )

  const [filas, setFilas] = useState<Draft[]>(() => participantes.map(aDraft))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)
  const [aEliminar, setAEliminar] = useState<Draft | null>(null)

  // Re-sincroniza cuando cambian los bolsillos del store (tras guardar/eliminar).
  const firmaIds = participantes.map((b) => b.id).join(',')
  useEffect(() => {
    setFilas(participantes.map(aDraft))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaIds])

  const sumaPct = filas.reduce((a, f) => a + parsePct(f.porcentaje), 0)
  const sumaOk = Math.abs(sumaPct - 100) < 0.001
  const tieneGasto = filas.some((f) => f.tipo === 'gasto')
  const puedeGuardar = sumaOk && tieneGasto && !guardando

  function cambiar(key: string, campo: keyof Draft, valor: string) {
    setOkMsg(null)
    setFilas((prev) =>
      prev.map((f) => (f.key === key ? { ...f, [campo]: valor } : f)),
    )
  }

  function agregar() {
    setOkMsg(null)
    setFilas((prev) => [
      ...prev,
      {
        key: generarId(),
        id: generarId(),
        nombre: '',
        porcentaje: '0',
        color: PALETA[prev.length % PALETA.length],
        tipo: 'acumula',
        nuevo: true,
      },
    ])
  }

  function quitarNuevo(key: string) {
    setFilas((prev) => prev.filter((f) => f.key !== key))
  }

  async function guardar() {
    if (!puedeGuardar) return
    if (filas.some((f) => !f.nombre.trim())) {
      setError('Todos los bolsillos deben tener nombre.')
      return
    }
    setGuardando(true)
    setError(null)
    setOkMsg(null)
    try {
      for (const f of filas) {
        const pct = parsePct(f.porcentaje)
        if (f.nuevo) {
          const nuevo: BolsilloRow = {
            id: f.id,
            nombre: f.nombre.trim(),
            porcentaje: pct,
            tipo: f.tipo,
            color: f.color,
            saldo_inicial: 0,
            activo: true,
          }
          await appendRow('Bolsillos', nuevo)
        } else if (f.original) {
          const o = f.original
          const cambio =
            o.nombre !== f.nombre.trim() ||
            o.porcentaje !== pct ||
            o.color !== f.color ||
            o.tipo !== f.tipo
          if (cambio) {
            await updateRowById('Bolsillos', f.id, {
              ...o,
              nombre: f.nombre.trim(),
              porcentaje: pct,
              color: f.color,
              tipo: f.tipo,
            })
          }
        }
      }
      await refrescar()
      setOkMsg('Cambios guardados.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron guardar los cambios.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-4">
      <ArchivadosConSaldo clase="bolsillo" />

      <p className="rounded-lg bg-slate-50 dark:bg-slate-700/50 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
        Cambiar un porcentaje solo afecta el reparto de <strong>ingresos futuros</strong>;
        los movimientos ya registrados no se recalculan (son históricos).
      </p>

      <div className="space-y-2">
        {filas.map((f) => (
          <div
            key={f.key}
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-3"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
              <input aria-label="Nombre del bolsillo"
                type="text"
                value={f.nombre}
                onChange={(e) => cambiar(f.key, 'nombre', e.target.value)}
                placeholder="Nombre"
                className="rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
              <div className="flex items-center gap-1">
                <input aria-label="Porcentaje del bolsillo"
                  type="text"
                  inputMode="decimal"
                  value={f.porcentaje}
                  onChange={(e) => cambiar(f.key, 'porcentaje', e.target.value)}
                  className="w-20 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-2 text-right text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                />
                <span className="text-sm text-slate-400 dark:text-slate-500">%</span>
              </div>
              <select aria-label="Tipo de bolsillo"
                value={f.tipo}
                onChange={(e) => cambiar(f.key, 'tipo', e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-600 px-2 py-2 text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              >
                <option value="acumula">{etiquetaBolsillo('acumula')}</option>
                <option value="gasto">{etiquetaBolsillo('gasto')}</option>
              </select>
            </div>

            <div className="mt-2 flex items-center justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {PALETA.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => cambiar(f.key, 'color', c)}
                    className={[
                      "relative h-5 w-5 rounded-full before:absolute before:-inset-3 before:content-['']",
                      f.color === c ? 'ring-2 ring-slate-900 dark:ring-slate-100 ring-offset-1' : '',
                    ].join(' ')}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                    aria-pressed={f.color === c}
                  />
                ))}
              </div>
              <button aria-label={`${f.nuevo ? 'Quitar' : 'Eliminar'} bolsillo ${f.nombre || 'sin nombre'}`}
                type="button"
                onClick={() =>
                  f.nuevo ? quitarNuevo(f.key) : setAEliminar(f)
                }
                className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
              >
                {f.nuevo ? 'Quitar' : 'Eliminar'}
              </button>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={agregar}
        className="w-full rounded-lg border border-dashed border-slate-300 dark:border-slate-600 py-2 text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0"
      >
        + Agregar bolsillo
      </button>

      {/* Indicador de suma de porcentajes */}
      <div
        className={[
          'flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium',
          sumaOk ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400',
        ].join(' ')}
      >
        <span>Suma de porcentajes (reparto)</span>
        <span>
          {sumaOk
            ? `✓ ${sumaPct.toFixed(sumaPct % 1 === 0 ? 0 : 1)}%`
            : `${sumaPct.toFixed(sumaPct % 1 === 0 ? 0 : 1)}% (debe ser 100%)`}
        </span>
      </div>

      {!tieneGasto && (
        <p className="rounded-lg bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          Debe existir al menos un bolsillo tipo <strong>gasto</strong> (lo usan el
          velocímetro y las estadísticas de ritmo).
        </p>
      )}

      {error && (
        <p className="rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">{error}</p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={guardar}
          disabled={!puedeGuardar}
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </button>
        {okMsg && !guardando && (
          <span className="text-sm font-medium text-green-700 dark:text-green-400">✓ {okMsg}</span>
        )}
      </div>

      {aEliminar && aEliminar.original && (
        <ModalEliminar
          bolsillo={aEliminar.original}
          bolsillos={bolsillos}
          saldo={saldos.bolsillos[aEliminar.id] ?? 0}
          saldos={saldos.bolsillos}
          tieneMovimientos={movimientos.some(
            (m) =>
              m.bolsillo_id === aEliminar.id ||
              m.bolsillo_destino_id === aEliminar.id,
          )}
          onCerrar={() => setAEliminar(null)}
          onHecho={async () => {
            await refrescar()
            setAEliminar(null)
          }}
        />
      )}
    </div>
  )
}

function ModalEliminar({
  bolsillo,
  bolsillos,
  saldo,
  saldos,
  tieneMovimientos,
  onCerrar,
  onHecho,
}: {
  bolsillo: BolsilloRow
  bolsillos: BolsilloRow[]
  saldo: number
  saldos: Record<string, number>
  tieneMovimientos: boolean
  onCerrar: () => void
  onHecho: () => void | Promise<void>
}) {
  const destinos = bolsillos.filter(
    (b) => b.activo && b.tipo !== 'meta' && b.id !== bolsillo.id,
  )
  const [destinoId, setDestinoId] = useState(destinos[0]?.id ?? '')
  /** '' = proporcional; un id = todo a ese bolsillo. */
  const [pctDestino, setPctDestino] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ultimoGasto = esUltimoGasto(bolsillos, bolsillo.id)
  const pctPropio = Number(bolsillo.porcentaje) || 0
  const reparto = reasignarPorcentaje(
    bolsillos,
    bolsillo.id,
    pctDestino ? { tipo: 'uno', id: pctDestino } : { tipo: 'proporcional' },
  )
  // Regla (E-04): solo se cierra con saldo 0; positivo o negativo, se traslada.
  const destino = destinos.find((b) => b.id === destinoId)
  const traslado = trasladoParaCerrar(saldo, saldos[destinoId] ?? 0)
  const borradoFisico = !traslado && !tieneMovimientos
  const puede = !ultimoGasto && reparto.ok && (!traslado || !!destino) && !guardando

  async function confirmar() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    try {
      await cerrarBolsillo({
        bolsillo,
        bolsillos,
        saldo,
        destinoSaldoId: destinoId,
        destinoPorcentaje: pctDestino ? { tipo: 'uno', id: pctDestino } : { tipo: 'proporcional' },
        tieneMovimientos,
      })
      await onHecho()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el bolsillo.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo="Eliminar bolsillo">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {bolsillo.nombre} · {pctPropio} % · saldo {formatCOP(saldo)}
      </p>

      {ultimoGasto ? (
        <p className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          No puedes eliminarlo: es el único bolsillo de tipo <strong>gasto</strong>.
          Crea otro de tipo gasto primero.
        </p>
      ) : (
        <>
          {/* Porcentaje (E-05) */}
          {pctPropio > 0 && (
            <div className="mt-3 rounded-lg bg-slate-50 dark:bg-slate-700/50 p-3 text-sm">
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  ¿A dónde va su {pctPropio} % de cada ingreso?
                </span>
                <select value={pctDestino} onChange={(e) => setPctDestino(e.target.value)} className={inputCls}>
                  <option value="">Repartirlo entre los demás según sus %</option>
                  {destinos.map((b) => (
                    <option key={b.id} value={b.id}>
                      Todo a {b.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <ul className="mt-2 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                {destinos.map((b) => (
                  <li key={b.id} className="flex justify-between">
                    <span>{b.nombre}</span>
                    <span>
                      {Number(b.porcentaje) || 0} % → <strong>{reparto.porcentajes[b.id] ?? 0} %</strong>
                    </span>
                  </li>
                ))}
                <li className="flex justify-between border-t border-slate-200 pt-0.5 font-medium dark:border-slate-600">
                  <span>Total</span>
                  <span>{reparto.suma} %</span>
                </li>
              </ul>
            </div>
          )}
          {!reparto.ok && reparto.motivo && (
            <p className="mt-3 rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400">
              {reparto.motivo}
            </p>
          )}

          {/* Saldo (E-04) */}
          {traslado ? (
            <>
              <p className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                {traslado.sentido === 'salida' ? (
                  <>Tiene {formatCOP(saldo)} guardados. Para cerrarlo, esa plata pasa a otro bolsillo (no se pierde dinero).</>
                ) : (
                  <>
                    Está en negativo ({formatCOP(saldo)}). Para cerrarlo en 0, otro bolsillo debe cubrir esa
                    diferencia: se registra un traslado de {formatCOP(traslado.monto)} desde el bolsillo que
                    elijas hacia este.
                  </>
                )}
              </p>
              <label className="mt-3 block">
                <span className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  {traslado.sentido === 'salida' ? 'Mover el saldo a' : 'Cubrir el negativo con'}
                </span>
                <select value={destinoId} onChange={(e) => setDestinoId(e.target.value)} className={inputCls}>
                  {destinos.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nombre}
                    </option>
                  ))}
                </select>
              </label>
              {destino && (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Después: {bolsillo.nombre} {formatCOP(0)} · {destino.nombre}{' '}
                  {formatCOP(saldos[destino.id] ?? 0)} → <strong>{formatCOP(traslado.saldoDestino)}</strong>
                </p>
              )}
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Se archivará para conservar el historial.
              </p>
            </>
          ) : borradoFisico ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              No tiene saldo ni movimientos. Se eliminará por completo.
            </p>
          ) : (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              No tiene saldo pero sí movimientos históricos. Se archivará para conservar el historial.
            </p>
          )}
        </>
      )}

      {error && <Alerta>{error}</Alerta>}
      {ultimoGasto ? (
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            data-cancelar
            onClick={onCerrar}
            className="px-4 py-2 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
          >
            Cerrar
          </button>
        </div>
      ) : (
        <Acciones
          onCancelar={onCerrar}
          onConfirmar={confirmar}
          cargando={guardando}
          deshabilitado={!puede}
          textoConfirmar="Eliminar"
          peligro
        />
      )}
    </Modal>
  )
}
