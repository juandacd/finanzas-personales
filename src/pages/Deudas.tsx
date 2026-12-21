import { useState } from 'react'
import {
  appendRow,
  appendRows,
  deleteRowById,
  deleteRowsByIds,
  generarId,
  reinsertarSiFaltan,
  updateRowById,
} from '@/lib/sheets'
import { ejecutarConCompensacion, type Paso } from '@/lib/transacciones'
import { useFinanzas, type DeudaCalculada } from '@/lib/FinanzasContext'
import {
  estadoGuardadoDeuda,
  movimientosDeDeuda,
  origenAbonoDeuda,
  planAbono,
  type EstadoDeudaCalc,
} from '@/lib/deudas'
import { formatCOP, formatFecha, hoyLocal, parseMontoInput } from '@/lib/format'
import type { BolsilloRow, CuentaRow, MovimientoRow } from '@/types/sheets'
import { Modal, Campo, Alerta, Acciones, inputCls } from '@/components/ui'

const NOMBRE_CATEGORIA_INTERESES = 'Intereses'

function badge(estado: EstadoDeudaCalc): { texto: string; clase: string } {
  switch (estado) {
    case 'pagada':
      return { texto: 'Pagada', clase: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400' }
    case 'vencida':
      return { texto: 'Vencida', clase: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400' }
    case 'parcial':
      return { texto: 'Parcial', clase: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400' }
    default:
      return { texto: 'Pendiente', clase: 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400' }
  }
}

export default function Deudas() {
  const { deudas, totalPorPagar, bolsillos, cuentas, saldos, refrescar, cargando } = useFinanzas()

  const [form, setForm] = useState<{ modo: 'nuevo' | 'editar'; dc?: DeudaCalculada } | null>(null)
  const [abonar, setAbonar] = useState<DeudaCalculada | null>(null)
  const [eliminar, setEliminar] = useState<DeudaCalculada | null>(null)

  const activas = deudas.filter((d) => d.estado !== 'pagada')
  const pagadas = deudas.filter((d) => d.estado === 'pagada')
  const nVencidas = activas.filter((d) => d.estado === 'vencida').length

  const acciones = {
    onAbonar: (dc: DeudaCalculada) => setAbonar(dc),
    onEditar: (dc: DeudaCalculada) => setForm({ modo: 'editar', dc }),
    onEliminar: (dc: DeudaCalculada) => setEliminar(dc),
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Deudas</h1>
        <button
          type="button"
          onClick={() => setForm({ modo: 'nuevo' })}
          className="rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          + Deuda
        </button>
      </div>

      <div className="mt-4 rounded-2xl bg-rose-600 p-6 text-white shadow-sm">
        <p className="text-sm text-rose-100">Debes</p>
        <p className="mt-1 text-3xl font-bold">{formatCOP(totalPorPagar)}</p>
        <p className="mt-2 text-xs text-rose-100">
          {activas.length} {activas.length === 1 ? 'deuda pendiente' : 'deudas pendientes'}
          {nVencidas > 0 && ` · ${nVencidas} vencida${nVencidas === 1 ? '' : 's'}`}
        </p>
      </div>

      {cargando && !deudas.length ? (
        <div className="mt-6 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
          Cargando deudas…
        </div>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {activas.map((dc) => (
              <TarjetaDeuda key={dc.deuda.id} dc={dc} {...acciones} />
            ))}
            {activas.length === 0 && (
              <li className="rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-8 text-center text-sm text-slate-400 dark:text-slate-500">
                No tienes deudas pendientes.
              </li>
            )}
          </ul>

          {pagadas.length > 0 && (
            <details className="mt-8">
              <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Pagadas ({pagadas.length})
              </summary>
              <ul className="mt-3 space-y-3">
                {pagadas.map((dc) => (
                  <TarjetaDeuda key={dc.deuda.id} dc={dc} {...acciones} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {form && (
        <FormDeuda
          modo={form.modo}
          dc={form.dc}
          bolsillos={bolsillos}
          cuentas={cuentas}
          saldos={saldos.bolsillos}
          saldosCuenta={saldos.cuentas}
          onCerrar={() => setForm(null)}
          onGuardado={async () => {
            await refrescar()
            setForm(null)
          }}
        />
      )}

      {abonar && (
        <RegistrarAbono
          dc={abonar}
          bolsillos={bolsillos}
          cuentas={cuentas}
          saldos={saldos.bolsillos}
          saldosCuenta={saldos.cuentas}
          onCerrar={() => setAbonar(null)}
          onGuardado={async () => {
            await refrescar()
            setAbonar(null)
          }}
        />
      )}

      {eliminar && (
        <EliminarDeuda
          dc={eliminar}
          onCerrar={() => setEliminar(null)}
          onGuardado={async () => {
            await refrescar()
            setEliminar(null)
          }}
        />
      )}
    </section>
  )
}

function TarjetaDeuda({
  dc,
  onAbonar,
  onEditar,
  onEliminar,
}: {
  dc: DeudaCalculada
  onAbonar: (dc: DeudaCalculada) => void
  onEditar: (dc: DeudaCalculada) => void
  onEliminar: (dc: DeudaCalculada) => void
}) {
  const { deuda, pendiente, estado } = dc
  const b = badge(estado)
  const monto = Number(deuda.monto) || 0
  const pagado = Number(deuda.monto_pagado) || 0
  const pct = monto > 0 ? Math.min(100, Math.round((pagado / monto) * 100)) : 0
  return (
    <li className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{deuda.acreedor}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Total {formatCOP(monto)}
            {deuda.fecha_vencimiento && <> · vence {formatFecha(deuda.fecha_vencimiento.slice(0, 10))}</>}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${b.clase}`}>
          {b.texto}
        </span>
      </div>

      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Pagado ${pct}%`}
      >
        <div className="h-full rounded-full bg-green-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
        Pagado {formatCOP(pagado)} ·{' '}
        {estado === 'pagada' ? (
          <span className="font-medium text-green-700 dark:text-green-400">saldada</span>
        ) : (
          <>te faltan <strong>{formatCOP(pendiente)}</strong></>
        )}
      </p>
      {deuda.notas && <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{deuda.notas}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        {estado !== 'pagada' && (
          <button aria-label={`Registrar abono a ${dc.deuda.acreedor}`}
            type="button"
            onClick={() => onAbonar(dc)}
            className="rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
          >
            Registrar abono
          </button>
        )}
        <button aria-label={`Editar deuda con ${dc.deuda.acreedor}`}
          type="button"
          onClick={() => onEditar(dc)}
          className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          Editar
        </button>
        <button aria-label={`Eliminar deuda con ${dc.deuda.acreedor}`}
          type="button"
          onClick={() => onEliminar(dc)}
          className="rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
        >
          Eliminar
        </button>
      </div>
    </li>
  )
}

// ---------------------------------------------------------------------------
// Crear / editar
// ---------------------------------------------------------------------------

function FormDeuda({
  modo,
  dc,
  bolsillos,
  cuentas,
  saldos,
  saldosCuenta,
  onCerrar,
  onGuardado,
}: {
  modo: 'nuevo' | 'editar'
  dc?: DeudaCalculada
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  saldos: Record<string, number>
  saldosCuenta: Record<string, number>
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const d = dc?.deuda
  const destinos = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const cuentasActivas = cuentas.filter((c) => c.activo)

  const [acreedor, setAcreedor] = useState(d?.acreedor ?? '')
  const [monto, setMonto] = useState(d ? String(d.monto) : '')
  const [fechaDeuda, setFechaDeuda] = useState(d?.fecha_deuda?.slice(0, 10) ?? hoyLocal())
  const [fechaVence, setFechaVence] = useState(d?.fecha_vencimiento?.slice(0, 10) ?? '')
  const [notas, setNotas] = useState(d?.notas ?? '')
  const [recibido, setRecibido] = useState(false)
  const [bolsilloId, setBolsilloId] = useState(
    (destinos.find((b) => b.tipo === 'gasto') ?? destinos[0])?.id ?? '',
  )
  const [cuentaId, setCuentaId] = useState(cuentasActivas[0]?.id ?? '')

  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const montoNum = parseMontoInput(monto)
  const pagado = Number(d?.monto_pagado) || 0

  const errores: string[] = []
  if (!acreedor.trim()) errores.push('Escribe a quién le debes.')
  if (montoNum <= 0) errores.push('Ingresa un monto mayor a 0.')
  if (modo === 'editar' && montoNum < pagado)
    errores.push(`El monto no puede ser menor a lo ya pagado (${formatCOP(pagado)}).`)
  if (modo === 'nuevo' && recibido) {
    if (!bolsilloId) errores.push('Selecciona el bolsillo destino.')
    if (!cuentaId) errores.push('Selecciona la cuenta destino.')
  }
  const puede = errores.length === 0 && !guardando

  async function guardar() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    try {
      if (modo === 'nuevo') {
        // Ids generados antes de escribir: el deshacer sabe qué fila borrar.
        const movId = recibido ? generarId() : ''
        const deudaId = generarId()
        const nombre = acreedor.trim()
        const pasos: Paso[] = []
        if (recibido) {
          pasos.push({
            nombre: 'registrar el ingreso del dinero',
            hacer: () =>
              appendRow('Movimientos', {
                id: movId,
                fecha: fechaDeuda,
                tipo: 'deuda_recibida',
                monto: montoNum,
                bolsillo_id: bolsilloId,
                bolsillo_destino_id: '',
                cuenta_id: cuentaId,
                cuenta_destino_id: '',
                categoria_id: '',
                descripcion: `Deuda con ${nombre}`,
                gasto_fijo_id: '',
                origen: 'manual',
                conciliado: false,
                grupo_id: '',
                es_quincena: false,
              }),
            deshacer: () => deleteRowById('Movimientos', movId),
            pendiente: `Borra a mano en Movimientos "Deuda con ${nombre}" de ${formatCOP(montoNum)} o tu saldo quedará inflado.`,
          })
        }
        pasos.push({
          nombre: 'guardar la deuda',
          hacer: () =>
            appendRow('Deudas', {
              id: deudaId,
              acreedor: nombre,
              monto: montoNum,
              fecha_deuda: fechaDeuda,
              fecha_vencimiento: fechaVence,
              monto_pagado: 0,
              estado: 'pendiente',
              tipo_registro: recibido ? 'en_app' : 'inicial',
              movimiento_id: movId,
              notas: notas.trim(),
            }),
          deshacer: () => deleteRowById('Deudas', deudaId),
          pendiente: `Revisa en Deudas si quedó la deuda con ${nombre} y bórrala si sobra.`,
        })
        await ejecutarConCompensacion(pasos)
      } else if (d) {
        await updateRowById('Deudas', d.id, {
          ...d,
          acreedor: acreedor.trim(),
          monto: montoNum,
          fecha_deuda: fechaDeuda,
          fecha_vencimiento: fechaVence,
          notas: notas.trim(),
          estado: estadoGuardadoDeuda(pagado, montoNum),
        })
      }
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la deuda.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={modo === 'nuevo' ? 'Nueva deuda' : 'Editar deuda'}>
      <div className="space-y-4">
        <Campo label="Acreedor">
          <input
            type="text"
            value={acreedor}
            onChange={(e) => setAcreedor(e.target.value)}
            placeholder="¿A quién le debes?"
            className={inputCls}
          />
        </Campo>

        <Campo label="Monto (COP)">
          <input
            type="text"
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="0"
            className={`${inputCls} text-right`}
          />
          {montoNum > 0 && (
            <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">{formatCOP(montoNum)}</p>
          )}
        </Campo>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Fecha de la deuda">
            <input type="date" value={fechaDeuda} onChange={(e) => setFechaDeuda(e.target.value)} className={inputCls} />
          </Campo>
          <Campo label="Vencimiento (opcional)">
            <input type="date" value={fechaVence} onChange={(e) => setFechaVence(e.target.value)} className={inputCls} />
          </Campo>
        </div>

        {modo === 'nuevo' && (
          <>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-700/50 p-3">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 min-h-[44px] sm:min-h-0">
                <input
                  type="checkbox"
                  checked={recibido}
                  onChange={(e) => setRecibido(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-400"
                />
                ¿Recibiste el dinero ahora?
              </label>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {recibido
                  ? 'Sí: el dinero entra a la cuenta y bolsillo que elijas (tu saldo sube) y la deuda queda registrada.'
                  : 'No: es una deuda que ya tenías; solo se registra la ficha y tus saldos no cambian.'}
              </p>
            </div>
            {recibido && (
              <>
                <Campo label="Cuenta destino">
                  <select value={cuentaId} onChange={(e) => setCuentaId(e.target.value)} className={inputCls}>
                    {cuentasActivas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} — {formatCOP(saldosCuenta[c.id] ?? 0)}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo label="Bolsillo destino">
                  <select value={bolsilloId} onChange={(e) => setBolsilloId(e.target.value)} className={inputCls}>
                    {destinos.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.nombre} — {formatCOP(saldos[b.id] ?? 0)}
                      </option>
                    ))}
                  </select>
                </Campo>
              </>
            )}
          </>
        )}

        {modo === 'editar' && d && d.movimiento_id && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cambiar el monto no modifica el movimiento de dinero ya recibido.
          </p>
        )}

        <Campo label="Notas (opcional)">
          <input type="text" value={notas} onChange={(e) => setNotas(e.target.value)} className={inputCls} />
        </Campo>
      </div>

      {modo === 'editar' && errores.length > 0 && (
        <p className="mt-3 text-xs text-red-600 dark:text-red-400">{errores[0]}</p>
      )}
      {error && <Alerta>{error}</Alerta>}
      <Acciones
        onCancelar={onCerrar}
        onConfirmar={guardar}
        cargando={guardando}
        deshabilitado={!puede}
        textoConfirmar="Guardar"
      />
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Registrar abono (capital → deuda_pagada, intereses → egreso "Intereses")
// ---------------------------------------------------------------------------

function RegistrarAbono({
  dc,
  bolsillos,
  cuentas,
  saldos,
  saldosCuenta,
  onCerrar,
  onGuardado,
}: {
  dc: DeudaCalculada
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  saldos: Record<string, number>
  saldosCuenta: Record<string, number>
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const { categorias } = useFinanzas()
  const { deuda, pendiente } = dc
  const origenes = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const cuentasActivas = cuentas.filter((c) => c.activo)

  const [monto, setMonto] = useState(String(pendiente))
  const [intereses, setIntereses] = useState('')
  const [bolsilloId, setBolsilloId] = useState(
    (origenes.find((b) => b.tipo === 'gasto') ?? origenes[0])?.id ?? '',
  )
  const [cuentaId, setCuentaId] = useState(cuentasActivas[0]?.id ?? '')
  const [fecha, setFecha] = useState(hoyLocal())
  const [confirmarExceso, setConfirmarExceso] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const montoNum = parseMontoInput(monto)
  const interesNum = intereses.trim() === '' ? 0 : parseMontoInput(intereses)

  let plan: ReturnType<typeof planAbono> | null = null
  let errorPlan: string | null = null
  if (montoNum > 0) {
    try {
      plan = planAbono(deuda, montoNum, interesNum)
    } catch (e) {
      errorPlan = e instanceof Error ? e.message : 'Abono inválido.'
    }
  }

  const saldoBolsillo = saldos[bolsilloId] ?? 0
  const saldoCuenta = saldosCuenta[cuentaId] ?? 0
  const seExcede = montoNum > saldoBolsillo || montoNum > saldoCuenta

  const errores: string[] = []
  if (montoNum <= 0) errores.push('Ingresa un monto mayor a 0.')
  if (errorPlan) errores.push(errorPlan)
  if (!bolsilloId) errores.push('Selecciona el bolsillo de origen.')
  if (!cuentaId) errores.push('Selecciona la cuenta de origen.')
  if (seExcede && !confirmarExceso) errores.push('Confirma que quieres pasarte del saldo.')
  const puede = errores.length === 0 && plan !== null && !guardando

  async function confirmar() {
    if (!puede || !plan) return
    setGuardando(true)
    setError(null)
    try {
      const grupoId = generarId()
      const origen = origenAbonoDeuda(deuda.id)
      const base = {
        fecha,
        bolsillo_id: bolsilloId,
        bolsillo_destino_id: '',
        cuenta_id: cuentaId,
        cuenta_destino_id: '',
        gasto_fijo_id: '',
        origen,
        conciliado: false,
        grupo_id: grupoId,
        es_quincena: false,
      }

      // Categoría "Intereses": se busca (sin importar mayúsculas) o se crea al vuelo.
      let categoriaId = ''
      if (plan.intereses > 0) {
        const existente = categorias.find(
          (c) =>
            c.tipo === 'egreso' &&
            c.nombre.trim().toLowerCase() === NOMBRE_CATEGORIA_INTERESES.toLowerCase(),
        )
        if (existente) {
          categoriaId = existente.id
        } else {
          categoriaId = generarId()
          await appendRow('Categorias', {
            id: categoriaId,
            nombre: NOMBRE_CATEGORIA_INTERESES,
            tipo: 'egreso',
            bolsillo_default_id: '',
          })
        }
      }

      const idCapital = generarId()
      const idInteres = generarId()
      const filas: MovimientoRow[] = [
        {
          ...base,
          id: idCapital,
          tipo: 'deuda_pagada',
          monto: plan.capital,
          categoria_id: '',
          descripcion: `Abono a deuda con ${deuda.acreedor}`,
        },
      ]
      if (plan.intereses > 0) {
        filas.push({
          ...base,
          id: idInteres,
          tipo: 'egreso',
          monto: plan.intereses,
          categoria_id: categoriaId,
          descripcion: `Intereses deuda con ${deuda.acreedor}`,
        })
      }

      // La categoría "Intereses" (si se creó arriba) se deja aunque falle el
      // resto: es inocua y se reutiliza en el siguiente intento.
      await ejecutarConCompensacion([
        {
          // 1) Movimientos del abono, en una sola escritura.
          nombre: 'registrar el abono',
          hacer: () => appendRows('Movimientos', filas),
          deshacer: () => deleteRowsByIds('Movimientos', filas.map((f) => f.id)),
          pendiente: `Hay un "Abono a deuda con ${deuda.acreedor}" en Movimientos que debes borrar; si repites el abono quedaría doble.`,
        },
        {
          // 2) Actualiza la deuda (solo suma el capital).
          nombre: 'actualizar la deuda',
          hacer: () =>
            updateRowById('Deudas', deuda.id, {
              ...deuda,
              monto_pagado: plan.nuevoPagado,
              estado: plan.nuevoEstado,
            }),
          deshacer: () => updateRowById('Deudas', deuda.id, deuda),
          pendiente: `Revisa en Deudas que lo pagado a ${deuda.acreedor} sea ${formatCOP(deuda.monto_pagado)}.`,
        },
      ])
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar el abono.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Abono a ${deuda.acreedor}`}>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Registra un pago. Sale de la cuenta y bolsillo que elijas. Te faltan{' '}
        <strong>{formatCOP(pendiente)}</strong>.
      </p>
      <div className="mt-4 space-y-4">
        <Campo label="Total que pagaste (COP)">
          <input
            type="text"
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            className={`${inputCls} text-right`}
          />
          <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">
            {formatCOP(montoNum)}
          </p>
        </Campo>
        <Campo label="De este pago, ¿cuánto son intereses? (opcional)">
          <input
            type="text"
            inputMode="numeric"
            value={intereses}
            onChange={(e) => setIntereses(e.target.value)}
            placeholder="0"
            className={`${inputCls} text-right`}
          />
        </Campo>
        {plan && (
          <p className="rounded-lg bg-slate-50 dark:bg-slate-700/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
            La deuda baja <strong>{formatCOP(plan.capital)}</strong>
            {plan.intereses > 0 && (
              <>
                {' '}y {formatCOP(plan.intereses)} se registran como gasto en «{NOMBRE_CATEGORIA_INTERESES}»
              </>
            )}
            .
          </p>
        )}
        <Campo label="Cuenta de origen">
          <select value={cuentaId} onChange={(e) => setCuentaId(e.target.value)} className={inputCls}>
            {cuentasActivas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} — {formatCOP(saldosCuenta[c.id] ?? 0)}
              </option>
            ))}
          </select>
        </Campo>
        <Campo label="Bolsillo de origen">
          <select value={bolsilloId} onChange={(e) => setBolsilloId(e.target.value)} className={inputCls}>
            {origenes.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nombre} — {formatCOP(saldos[b.id] ?? 0)}
              </option>
            ))}
          </select>
        </Campo>
        {seExcede && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/30 p-3">
            <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
              Este pago supera el saldo disponible (bolsillo {formatCOP(saldoBolsillo)}, cuenta{' '}
              {formatCOP(saldoCuenta)}).
            </p>
            <label className="mt-2 flex items-center gap-2 text-sm text-amber-800 dark:text-amber-300 min-h-[44px] sm:min-h-0">
              <input
                type="checkbox"
                checked={confirmarExceso}
                onChange={(e) => setConfirmarExceso(e.target.checked)}
                className="h-4 w-4 rounded border-amber-400"
              />
              Continuar de todas formas.
            </label>
          </div>
        )}
        <Campo label="Fecha">
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={inputCls} />
        </Campo>
      </div>

      {errorPlan && <p className="mt-3 text-xs text-red-600 dark:text-red-400">{errorPlan}</p>}
      {error && <Alerta>{error}</Alerta>}
      <Acciones
        onCancelar={onCerrar}
        onConfirmar={confirmar}
        cargando={guardando}
        deshabilitado={!puede}
        textoConfirmar="Confirmar abono"
      />
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Eliminar
// ---------------------------------------------------------------------------

function EliminarDeuda({
  dc,
  onCerrar,
  onGuardado,
}: {
  dc: DeudaCalculada
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const { movimientos } = useFinanzas()
  const { deuda } = dc
  const enlazados = movimientosDeDeuda(deuda, movimientos)
  const [revertir, setRevertir] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmar() {
    setGuardando(true)
    setError(null)
    try {
      const pasos: Paso[] = []
      if (revertir && enlazados.length > 0) {
        pasos.push({
          nombre: 'borrar los movimientos de la deuda',
          hacer: () => deleteRowsByIds('Movimientos', enlazados.map((m) => m.id)),
          // Vuelve a agregar solo los que falten (quedan al final de la hoja).
          deshacer: () => reinsertarSiFaltan('Movimientos', enlazados),
          pendiente: `Se borraron los movimientos de la deuda con ${deuda.acreedor} pero la deuda sigue; vuelve a registrarlos o borra también la deuda.`,
        })
      }
      pasos.push({
        nombre: 'eliminar la deuda',
        hacer: () => deleteRowById('Deudas', deuda.id),
        deshacer: () => reinsertarSiFaltan('Deudas', [deuda]),
        pendiente: `Revisa en Deudas si la deuda con ${deuda.acreedor} sigue o no.`,
      })
      await ejecutarConCompensacion(pasos)
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar la deuda.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo="Eliminar deuda">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {deuda.acreedor} · {formatCOP(deuda.monto)}
      </p>

      {enlazados.length > 0 ? (
        <div className="mt-3 rounded-lg bg-slate-50 dark:bg-slate-700/50 p-3">
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300 min-h-[44px] sm:min-h-0">
            <input
              type="checkbox"
              checked={revertir}
              onChange={(e) => setRevertir(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-400"
            />
            <span>
              Revertir también los {enlazados.length} movimiento{enlazados.length === 1 ? '' : 's'}{' '}
              de esta deuda (dinero recibido, abonos e intereses), para que tus saldos vuelvan a
              como estaban antes. Si no lo marcas, solo se borra la ficha y los movimientos
              quedan en tu historial.
            </span>
          </label>
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
          Esta deuda no tiene movimientos asociados (no cambió saldos). Solo se borrará la ficha.
        </p>
      )}

      {error && <Alerta>{error}</Alerta>}
      <Acciones
        onCancelar={onCerrar}
        onConfirmar={confirmar}
        cargando={guardando}
        deshabilitado={guardando}
        textoConfirmar="Eliminar"
        peligro
      />
    </Modal>
  )
}
