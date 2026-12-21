import { useEffect, useMemo, useState } from 'react'
import { appendRow, generarId, updateRowById } from '@/lib/sheets'
import { cerrarCuenta, trasladoParaCerrar } from '@/lib/borrados'
import { Acciones, Alerta, Modal, inputCls } from '@/components/ui'
import ArchivadosConSaldo from '@/components/ArchivadosConSaldo'
import { etiquetaCuenta } from '@/lib/textos'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP, parseMontoInput } from '@/lib/format'
import type { CuentaRow } from '@/types/sheets'

const TIPOS = ['banco', 'efectivo', 'otro']

interface Draft {
  key: string
  id: string
  nombre: string
  tipo: string
  /** Bolsillo fijo de la cuenta ('' = repartir por %). */
  bolsilloFijoId: string
  original: CuentaRow
}

function aDraft(c: CuentaRow): Draft {
  return {
    key: c.id,
    id: c.id,
    nombre: c.nombre,
    tipo: c.tipo,
    bolsilloFijoId: c.bolsillo_fijo_id ?? '',
    original: c,
  }
}

export default function CuentasConfig() {
  const { cuentas, bolsillos, movimientos, saldos, refrescar } = useFinanzas()
  // Destinos posibles de la regla de ruteo (las metas tienen su propio flujo).
  const bolsillosRuta = useMemo(
    () => bolsillos.filter((b) => b.activo && b.tipo !== 'meta'),
    [bolsillos],
  )

  const activas = useMemo(() => cuentas.filter((c) => c.activo), [cuentas])

  const [filas, setFilas] = useState<Draft[]>(() => activas.map(aDraft))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  // Formulario de creación.
  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState('banco')
  const [saldoInicial, setSaldoInicial] = useState('')
  const [creando, setCreando] = useState(false)

  const [aEliminar, setAEliminar] = useState<CuentaRow | null>(null)

  // Re-sincroniza cuando cambian las cuentas del store (tras guardar/eliminar).
  const firmaIds = activas.map((c) => c.id).join(',')
  useEffect(() => {
    setFilas(activas.map(aDraft))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaIds])

  function cambiar(
    key: string,
    campo: 'nombre' | 'tipo' | 'bolsilloFijoId',
    valor: string,
  ) {
    setOkMsg(null)
    setFilas((prev) =>
      prev.map((f) => (f.key === key ? { ...f, [campo]: valor } : f)),
    )
  }

  const puedeGuardar =
    !guardando && filas.every((f) => f.nombre.trim().length > 0)

  async function guardar() {
    if (!puedeGuardar) return
    setGuardando(true)
    setError(null)
    setOkMsg(null)
    try {
      for (const f of filas) {
        const o = f.original
        if (
          o.nombre !== f.nombre.trim() ||
          o.tipo !== f.tipo ||
          (o.bolsillo_fijo_id ?? '') !== f.bolsilloFijoId
        ) {
          await updateRowById('Cuentas', f.id, {
            ...o,
            nombre: f.nombre.trim(),
            tipo: f.tipo,
            bolsillo_fijo_id: f.bolsilloFijoId,
          })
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

  async function crear() {
    if (!nombre.trim() || creando) return
    setCreando(true)
    setError(null)
    try {
      await appendRow('Cuentas', {
        id: generarId(),
        nombre: nombre.trim(),
        tipo,
        saldo_inicial: parseMontoInput(saldoInicial),
        activo: true,
        bolsillo_fijo_id: '',
      })
      await refrescar()
      setNombre('')
      setTipo('banco')
      setSaldoInicial('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la cuenta.')
    } finally {
      setCreando(false)
    }
  }

  return (
    <div className="space-y-4">
      <ArchivadosConSaldo clase="cuenta" />

      {/* Lista editable */}
      <div className="space-y-2">
        {filas.map((f) => (
          <div
            key={f.key}
            className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3 sm:grid-cols-[1fr_auto_auto]"
          >
            <input aria-label="Nombre de la cuenta"
              type="text"
              value={f.nombre}
              onChange={(e) => cambiar(f.key, 'nombre', e.target.value)}
              placeholder="Nombre"
              className="rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <select aria-label="Tipo de cuenta"
              value={f.tipo}
              onChange={(e) => cambiar(f.key, 'tipo', e.target.value)}
              className="rounded-md border border-slate-300 dark:border-slate-600 px-2 py-2 text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              {TIPOS.map((t) => (
                <option key={t} value={t}>
                  {etiquetaCuenta(t)}
                </option>
              ))}
              {/* Conserva tipos ya guardados fuera de la lista estándar. */}
              {!TIPOS.includes(f.tipo) && <option value={f.tipo}>{etiquetaCuenta(f.tipo)}</option>}
            </select>
            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {formatCOP(saldos.cuentas[f.id] ?? 0)}
              </span>
              <button aria-label={`Eliminar cuenta ${f.nombre || "sin nombre"}`}
                type="button"
                onClick={() => setAEliminar(f.original)}
                className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
              >
                Eliminar
              </button>
            </div>
            <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400 sm:col-span-3 sm:flex-row sm:items-center sm:gap-2">
              <span className="shrink-0">Los ingresos a esta cuenta van completos a:</span>
              <select
                value={f.bolsilloFijoId}
                onChange={(e) => cambiar(f.key, 'bolsilloFijoId', e.target.value)}
                className="min-w-0 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1.5 text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              >
                <option value="">Repartir por %</option>
                {bolsillosRuta.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nombre}
                  </option>
                ))}
                {/* Conserva una regla cuyo bolsillo ya no está activo. */}
                {f.bolsilloFijoId !== '' &&
                  !bolsillosRuta.some((b) => b.id === f.bolsilloFijoId) && (
                    <option value={f.bolsilloFijoId}>(bolsillo no disponible)</option>
                  )}
              </select>
            </label>
          </div>
        ))}
        {filas.length === 0 && (
          <p className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 px-3 py-3 text-center text-xs text-slate-400 dark:text-slate-500">
            No hay cuentas activas.
          </p>
        )}
      </div>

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

      {/* Crear cuenta */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
        <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">Nueva cuenta</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input aria-label="Nombre de la nueva cuenta"
            type="text"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Nombre (ej. Davivienda)"
            className="rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
          <select aria-label="Tipo de la nueva cuenta"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-600 px-2 py-2 text-base sm:text-sm dark:bg-slate-700 dark:text-slate-100 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          >
            {TIPOS.map((t) => (
              <option key={t} value={t}>
                {etiquetaCuenta(t)}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            <span className="text-slate-400 dark:text-slate-500">$</span>
            <input aria-label="Saldo inicial de la nueva cuenta"
              type="text"
              inputMode="numeric"
              value={saldoInicial}
              onChange={(e) => setSaldoInicial(e.target.value)}
              placeholder="Saldo inicial (0)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-base sm:text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
            />
          </div>
        </div>
        {parseMontoInput(saldoInicial) > 0 && (
          <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
            Nota: un saldo inicial &gt; 0 sube el total de cuentas y puede
            descuadrar con los bolsillos hasta que lo ajustes en “Saldos iniciales”.
          </p>
        )}
        <button
          type="button"
          onClick={crear}
          disabled={!nombre.trim() || creando}
          className="mt-3 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          {creando ? 'Agregando…' : 'Agregar cuenta'}
        </button>
      </div>

      {aEliminar && (
        <ModalEliminar
          cuenta={aEliminar}
          cuentas={cuentas}
          saldo={saldos.cuentas[aEliminar.id] ?? 0}
          saldos={saldos.cuentas}
          tieneMovimientos={movimientos.some(
            (m) =>
              m.cuenta_id === aEliminar.id || m.cuenta_destino_id === aEliminar.id,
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
  cuenta,
  cuentas,
  saldo,
  saldos,
  tieneMovimientos,
  onCerrar,
  onHecho,
}: {
  cuenta: CuentaRow
  cuentas: CuentaRow[]
  saldo: number
  saldos: Record<string, number>
  tieneMovimientos: boolean
  onCerrar: () => void
  onHecho: () => void | Promise<void>
}) {
  const destinos = cuentas.filter((c) => c.activo && c.id !== cuenta.id)
  const [destinoId, setDestinoId] = useState(destinos[0]?.id ?? '')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Regla (E-04): solo se cierra con saldo 0; positivo o negativo, se traslada.
  const destino = destinos.find((c) => c.id === destinoId)
  const traslado = trasladoParaCerrar(saldo, saldos[destinoId] ?? 0)
  const borradoFisico = !traslado && !tieneMovimientos
  const faltaDestino = !!traslado && !destino
  const puede = !faltaDestino && !guardando

  async function confirmar() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    try {
      await cerrarCuenta({ cuenta, saldo, destinoId, tieneMovimientos })
      await onHecho()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar la cuenta.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo="Eliminar cuenta">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {cuenta.nombre} · saldo {formatCOP(saldo)}
      </p>

      {traslado ? (
        <>
          <p className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
            {traslado.sentido === 'salida' ? (
              <>Tiene {formatCOP(saldo)}. Para cerrarla, esa plata pasa a otra cuenta (no se pierde dinero).</>
            ) : (
              <>
                Está en negativo ({formatCOP(saldo)}). Para cerrarla en 0, otra cuenta debe cubrir esa
                diferencia: se registra un traslado de {formatCOP(traslado.monto)} desde la cuenta que
                elijas hacia esta.
              </>
            )}
          </p>
          {destinos.length > 0 ? (
            <>
              <label className="mt-3 block">
                <span className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  {traslado.sentido === 'salida' ? 'Mover el saldo a' : 'Cubrir el negativo con'}
                </span>
                <select
                  value={destinoId}
                  onChange={(e) => setDestinoId(e.target.value)}
                  className={inputCls}
                >
                  {destinos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </label>
              {destino && (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Después: {cuenta.nombre} {formatCOP(0)} · {destino.nombre}{' '}
                  {formatCOP(saldos[destino.id] ?? 0)} → <strong>{formatCOP(traslado.saldoDestino)}</strong>
                </p>
              )}
            </>
          ) : (
            <p className="mt-3 text-sm text-red-700 dark:text-red-400">
              No hay otra cuenta activa para {traslado.sentido === 'salida' ? 'recibir el saldo' : 'cubrir el negativo'}.
              Crea otra cuenta primero.
            </p>
          )}
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Tu total no cambia. La cuenta queda archivada para conservar el historial.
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

      {error && <Alerta>{error}</Alerta>}
      <Acciones
        onCancelar={onCerrar}
        onConfirmar={confirmar}
        cargando={guardando}
        deshabilitado={!puede}
        textoConfirmar="Eliminar"
        peligro
      />
    </Modal>
  )
}
