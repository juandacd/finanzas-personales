import { useState } from 'react'
import {
  appendRow,
  deleteRowById,
  generarId,
  updateRowById,
} from '@/lib/sheets'
import { ejecutarConCompensacion } from '@/lib/transacciones'
import {
  candidatosAbonoAntiguo,
  efectoEnSaldoAlBorrar,
  eliminarPrestamo,
  movimientosAlRevertirPrestamo,
  movimientosDeAbonoPrestamo,
  origenAbonoPrestamo,
} from '@/lib/prestamos'
import { useFinanzas, type PrestamoCalculado } from '@/lib/FinanzasContext'
import type { EstadoPrestamoCalc } from '@/lib/calculos'
import { formatCOP, formatFecha, hoyLocal, parseMontoInput } from '@/lib/format'
import type { BolsilloRow, CuentaRow, EstadoPrestamo } from '@/types/sheets'
import { Modal, Campo, Alerta, Acciones, inputCls } from '@/components/ui'

function badge(estado: EstadoPrestamoCalc): { texto: string; clase: string } {
  switch (estado) {
    case 'pagado':
      return { texto: 'Pagado', clase: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400' }
    case 'vencido':
      return { texto: 'Vencido', clase: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400' }
    case 'parcial':
      return { texto: 'Parcial', clase: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400' }
    default:
      return { texto: 'Pendiente', clase: 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400' }
  }
}

/** Estado stored a partir del monto pagado. */
function estadoGuardado(pagado: number, monto: number): EstadoPrestamo {
  if (pagado >= monto && monto > 0) return 'pagado'
  if (pagado > 0) return 'parcial'
  return 'pendiente'
}

export default function Prestamos() {
  const { prestamos, totalPorCobrar, bolsillos, cuentas, saldos, refrescar, cargando } =
    useFinanzas()

  const [form, setForm] = useState<{ modo: 'nuevo' | 'editar'; pc?: PrestamoCalculado } | null>(
    null,
  )
  const [pagar, setPagar] = useState<PrestamoCalculado | null>(null)
  const [eliminar, setEliminar] = useState<PrestamoCalculado | null>(null)

  const activos = prestamos.filter((p) => p.estado !== 'pagado')
  const pagados = prestamos.filter((p) => p.estado === 'pagado')
  const nVencidos = activos.filter((p) => p.estado === 'vencido').length

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Préstamos</h1>
        <button
          type="button"
          onClick={() => setForm({ modo: 'nuevo' })}
          className="rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          + Préstamo
        </button>
      </div>

      {/* Total destacado */}
      <div className="mt-4 rounded-2xl bg-brand-500 p-6 text-white shadow-sm">
        <p className="text-sm text-brand-50">Te deben</p>
        <p className="mt-1 text-3xl font-bold">{formatCOP(totalPorCobrar)}</p>
        <p className="mt-2 text-xs text-brand-50">
          {activos.length} {activos.length === 1 ? 'préstamo pendiente' : 'préstamos pendientes'}
          {nVencidos > 0 && ` · ${nVencidos} vencido${nVencidos === 1 ? '' : 's'}`}
        </p>
      </div>

      {cargando && !prestamos.length ? (
        <div className="mt-6 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
          Cargando préstamos…
        </div>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {activos.map((pc) => (
              <TarjetaPrestamo
                key={pc.prestamo.id}
                pc={pc}
                onPagar={() => setPagar(pc)}
                onEditar={() => setForm({ modo: 'editar', pc })}
                onEliminar={() => setEliminar(pc)}
              />
            ))}
            {activos.length === 0 && (
              <li className="rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-8 text-center text-sm text-slate-400 dark:text-slate-500">
                No tienes préstamos pendientes.
              </li>
            )}
          </ul>

          {pagados.length > 0 && (
            <>
              <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Pagados
              </h2>
              <ul className="space-y-3">
                {pagados.map((pc) => (
                  <TarjetaPrestamo
                    key={pc.prestamo.id}
                    pc={pc}
                    onPagar={() => setPagar(pc)}
                    onEditar={() => setForm({ modo: 'editar', pc })}
                    onEliminar={() => setEliminar(pc)}
                  />
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {form && (
        <FormPrestamo
          modo={form.modo}
          pc={form.pc}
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

      {pagar && (
        <RegistrarPago
          pc={pagar}
          bolsillos={bolsillos}
          cuentas={cuentas}
          onCerrar={() => setPagar(null)}
          onGuardado={async () => {
            await refrescar()
            setPagar(null)
          }}
        />
      )}

      {eliminar && (
        <EliminarPrestamo
          pc={eliminar}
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

function TarjetaPrestamo({
  pc,
  onPagar,
  onEditar,
  onEliminar,
}: {
  pc: PrestamoCalculado
  onPagar: () => void
  onEditar: () => void
  onEliminar: () => void
}) {
  const { prestamo, pendiente, estado } = pc
  const b = badge(estado)
  return (
    <li className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{prestamo.persona}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Prestado {formatCOP(prestamo.monto)}
            {prestamo.fecha_esperada && <> · vence {formatFecha(prestamo.fecha_esperada.slice(0, 10))}</>}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${b.clase}`}>
          {b.texto}
        </span>
      </div>

      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
        Pagado {formatCOP(Number(prestamo.monto_pagado) || 0)} ·{' '}
        {estado === 'pagado' ? (
          <span className="font-medium text-green-700 dark:text-green-400">saldado</span>
        ) : (
          <>te faltan cobrar <strong>{formatCOP(pendiente)}</strong></>
        )}
      </p>
      {prestamo.notas && (
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{prestamo.notas}</p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {estado !== 'pagado' && (
          <button aria-label={`Registrar pago de ${prestamo.persona}`}
            type="button"
            onClick={onPagar}
            className="rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
          >
            Registrar pago
          </button>
        )}
        <button aria-label={`Editar préstamo a ${prestamo.persona}`}
          type="button"
          onClick={onEditar}
          className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          Editar
        </button>
        <button aria-label={`Eliminar préstamo a ${prestamo.persona}`}
          type="button"
          onClick={onEliminar}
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

function FormPrestamo({
  modo,
  pc,
  bolsillos,
  cuentas,
  saldos,
  saldosCuenta,
  onCerrar,
  onGuardado,
}: {
  modo: 'nuevo' | 'editar'
  pc?: PrestamoCalculado
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  saldos: Record<string, number>
  saldosCuenta: Record<string, number>
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const p = pc?.prestamo
  const origenes = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const cuentasActivas = cuentas.filter((c) => c.activo)

  const [persona, setPersona] = useState(p?.persona ?? '')
  const [monto, setMonto] = useState(p ? String(p.monto) : '')
  const [fechaPrestamo, setFechaPrestamo] = useState(
    p?.fecha_prestamo?.slice(0, 10) ?? hoyLocal(),
  )
  const [fechaEsperada, setFechaEsperada] = useState(p?.fecha_esperada?.slice(0, 10) ?? '')
  const [notas, setNotas] = useState(p?.notas ?? '')
  const [bolsilloId, setBolsilloId] = useState(origenes[0]?.id ?? '')
  const [cuentaId, setCuentaId] = useState(cuentasActivas[0]?.id ?? '')
  const [confirmarExceso, setConfirmarExceso] = useState(false)

  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const montoNum = parseMontoInput(monto)
  const saldoBolsillo = saldos[bolsilloId] ?? 0
  const seExcede = modo === 'nuevo' && montoNum > saldoBolsillo

  const errores: string[] = []
  if (!persona.trim()) errores.push('Escribe a quién le prestaste.')
  if (montoNum <= 0) errores.push('Ingresa un monto mayor a 0.')
  if (modo === 'nuevo') {
    if (!bolsilloId) errores.push('Selecciona el bolsillo de origen.')
    if (!cuentaId) errores.push('Selecciona la cuenta de origen.')
    if (seExcede && !confirmarExceso)
      errores.push('Confirma que quieres pasarte del saldo del bolsillo.')
  }
  const puede = errores.length === 0 && !guardando

  async function guardar() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    try {
      if (modo === 'nuevo') {
        // Ids generados antes de escribir: el deshacer sabe qué fila borrar.
        const movId = generarId()
        const prestamoId = generarId()
        const nombre = persona.trim()
        await ejecutarConCompensacion([
          {
            // 1) Movimiento de otorgamiento (resta bolsillo y cuenta).
            nombre: 'registrar la salida del dinero',
            hacer: () =>
              appendRow('Movimientos', {
                id: movId,
                fecha: fechaPrestamo,
                tipo: 'prestamo_otorgado',
                monto: montoNum,
                bolsillo_id: bolsilloId,
                bolsillo_destino_id: '',
                cuenta_id: cuentaId,
                cuenta_destino_id: '',
                categoria_id: '',
                descripcion: `Préstamo a ${nombre}`,
                gasto_fijo_id: '',
                origen: 'manual',
                conciliado: false,
                grupo_id: '',
                es_quincena: false,
              }),
            deshacer: () => deleteRowById('Movimientos', movId),
            pendiente: `Borra en Movimientos "Préstamo a ${nombre}" de ${formatCOP(montoNum)} o tu saldo quedará más bajo de lo real.`,
          },
          {
            // 2) Fila en Prestamos.
            nombre: 'guardar el préstamo',
            hacer: () =>
              appendRow('Prestamos', {
                id: prestamoId,
                persona: nombre,
                monto: montoNum,
                fecha_prestamo: fechaPrestamo,
                fecha_esperada: fechaEsperada,
                monto_pagado: 0,
                estado: 'pendiente',
                tipo_registro: 'en_app',
                movimiento_id: movId,
                notas: notas.trim(),
              }),
            deshacer: () => deleteRowById('Prestamos', prestamoId),
            pendiente: `Revisa en Préstamos si quedó el préstamo a ${nombre} y bórralo si sobra.`,
          },
        ])
      } else if (p) {
        // Editar: solo campos de la ficha (no toca movimientos/saldos).
        await updateRowById('Prestamos', p.id, {
          ...p,
          persona: persona.trim(),
          monto: montoNum,
          fecha_prestamo: fechaPrestamo,
          fecha_esperada: fechaEsperada,
          notas: notas.trim(),
          estado: estadoGuardado(Number(p.monto_pagado) || 0, montoNum),
        })
      }
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el préstamo.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={modo === 'nuevo' ? 'Nuevo préstamo' : 'Editar préstamo'}>
      <div className="space-y-4">
        <Campo label="Persona">
          <input
            type="text"
            value={persona}
            onChange={(e) => setPersona(e.target.value)}
            placeholder="¿A quién le prestaste?"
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
          <Campo label="Fecha del préstamo">
            <input
              type="date"
              value={fechaPrestamo}
              onChange={(e) => setFechaPrestamo(e.target.value)}
              className={inputCls}
            />
          </Campo>
          <Campo label="Fecha esperada (opcional)">
            <input
              type="date"
              value={fechaEsperada}
              onChange={(e) => setFechaEsperada(e.target.value)}
              className={inputCls}
            />
          </Campo>
        </div>

        {modo === 'nuevo' && (
          <>
            <Campo label="Bolsillo de origen">
              <select
                value={bolsilloId}
                onChange={(e) => setBolsilloId(e.target.value)}
                className={inputCls}
              >
                {origenes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nombre} — {formatCOP(saldos[b.id] ?? 0)}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Cuenta de origen">
              <select
                value={cuentaId}
                onChange={(e) => setCuentaId(e.target.value)}
                className={inputCls}
              >
                {cuentasActivas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} — {formatCOP(saldosCuenta[c.id] ?? 0)}
                  </option>
                ))}
              </select>
            </Campo>
            {seExcede && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/30 p-3">
                <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                  El bolsillo solo tiene {formatCOP(saldoBolsillo)}.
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
          </>
        )}

        <Campo label="Notas (opcional)">
          <input
            type="text"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            className={inputCls}
          />
        </Campo>
      </div>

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
// Registrar pago (abono) → prestamo_devuelto
// ---------------------------------------------------------------------------

function RegistrarPago({
  pc,
  bolsillos,
  cuentas,
  onCerrar,
  onGuardado,
}: {
  pc: PrestamoCalculado
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const { prestamo, pendiente } = pc
  const destinosBolsillo = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const cuentasActivas = cuentas.filter((c) => c.activo)

  const [monto, setMonto] = useState(String(pendiente))
  const [bolsilloId, setBolsilloId] = useState(destinosBolsillo[0]?.id ?? '')
  const [cuentaId, setCuentaId] = useState(cuentasActivas[0]?.id ?? '')
  const [fecha, setFecha] = useState(hoyLocal())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const montoNum = parseMontoInput(monto)
  const errores: string[] = []
  if (montoNum <= 0) errores.push('Ingresa un monto mayor a 0.')
  if (!bolsilloId) errores.push('Selecciona el bolsillo destino.')
  if (!cuentaId) errores.push('Selecciona la cuenta destino.')
  const puede = errores.length === 0 && !guardando

  async function confirmar() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    try {
      const movId = generarId()
      const monto = Number(prestamo.monto) || 0
      const nuevoPagado = (Number(prestamo.monto_pagado) || 0) + montoNum
      await ejecutarConCompensacion([
        {
          // 1) Movimiento de devolución (suma bolsillo y cuenta).
          nombre: 'registrar el dinero recibido',
          hacer: () =>
            appendRow('Movimientos', {
              id: movId,
              fecha,
              tipo: 'prestamo_devuelto',
              monto: montoNum,
              bolsillo_id: bolsilloId,
              bolsillo_destino_id: '',
              cuenta_id: cuentaId,
              cuenta_destino_id: '',
              categoria_id: '',
              descripcion: `Abono de ${prestamo.persona}`,
              gasto_fijo_id: '',
              // Enlazado al préstamo (E-03): al eliminarlo con "revertir" se borra también.
              origen: origenAbonoPrestamo(prestamo.id),
              conciliado: false,
              grupo_id: '',
              es_quincena: false,
            }),
          deshacer: () => deleteRowById('Movimientos', movId),
          pendiente: `Borra en Movimientos "Abono de ${prestamo.persona}" de ${formatCOP(montoNum)}; si repites el pago quedaría doble.`,
        },
        {
          // 2) Actualiza el préstamo.
          nombre: 'actualizar el préstamo',
          hacer: () =>
            updateRowById('Prestamos', prestamo.id, {
              ...prestamo,
              monto_pagado: nuevoPagado,
              estado: estadoGuardado(nuevoPagado, monto),
            }),
          deshacer: () => updateRowById('Prestamos', prestamo.id, prestamo),
          pendiente: `Revisa en Préstamos que lo pagado por ${prestamo.persona} sea ${formatCOP(Number(prestamo.monto_pagado) || 0)}.`,
        },
      ])
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar el pago.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Registrar pago de ${pc.prestamo.persona}`}>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Registra lo que te devolvieron. Suma a tu bolsillo y cuenta destino.
      </p>
      <div className="mt-4 space-y-4">
        <Campo label="Monto del abono (COP)">
          <input
            type="text"
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            className={`${inputCls} text-right`}
          />
          <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">
            {formatCOP(montoNum)} · pendiente {formatCOP(pendiente)}
          </p>
        </Campo>
        <Campo label="Cuenta destino">
          <select
            value={cuentaId}
            onChange={(e) => setCuentaId(e.target.value)}
            className={inputCls}
          >
            {cuentasActivas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo label="Bolsillo destino">
          <select
            value={bolsilloId}
            onChange={(e) => setBolsilloId(e.target.value)}
            className={inputCls}
          >
            {destinosBolsillo.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo label="Fecha">
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className={inputCls}
          />
        </Campo>
      </div>

      {error && <Alerta>{error}</Alerta>}
      <Acciones
        onCancelar={onCerrar}
        onConfirmar={confirmar}
        cargando={guardando}
        deshabilitado={!puede}
        textoConfirmar="Confirmar pago"
      />
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Eliminar
// ---------------------------------------------------------------------------

function EliminarPrestamo({
  pc,
  onCerrar,
  onGuardado,
}: {
  pc: PrestamoCalculado
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const { prestamo } = pc
  const { movimientos } = useFinanzas()
  const otorgamiento = prestamo.movimiento_id
    ? movimientos.find((m) => m.id === prestamo.movimiento_id)
    : undefined
  const enlazados = movimientosDeAbonoPrestamo(prestamo, movimientos)
  const candidatos = candidatosAbonoAntiguo(prestamo, movimientos)
  const puedeRevertir = !!otorgamiento || enlazados.length > 0 || candidatos.length > 0
  const [revertir, setRevertir] = useState(false)
  /** Abonos antiguos marcados para borrar (ninguno por defecto). */
  const [marcados, setMarcados] = useState<string[]>([])
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const aBorrar = revertir ? movimientosAlRevertirPrestamo(prestamo, movimientos, marcados) : []
  const efecto = efectoEnSaldoAlBorrar(aBorrar)

  function alternar(id: string) {
    setMarcados((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]))
  }

  async function confirmar() {
    setGuardando(true)
    setError(null)
    try {
      await eliminarPrestamo(prestamo, movimientos, { revertir, candidatosMarcados: marcados })
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el préstamo.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo="Eliminar préstamo">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {prestamo.persona} · {formatCOP(prestamo.monto)}
      </p>

      {puedeRevertir ? (
        <div className="mt-3 space-y-3 rounded-lg bg-slate-50 dark:bg-slate-700/50 p-3 text-sm text-slate-700 dark:text-slate-300">
          <label className="flex items-start gap-2 min-h-[44px] sm:min-h-0">
            <input
              type="checkbox"
              checked={revertir}
              onChange={(e) => setRevertir(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-400"
            />
            <span>
              Revertir también sus movimientos, como si el préstamo nunca hubiera existido.
              Si no lo marcas, solo se borra la ficha y tus saldos no cambian.
            </span>
          </label>

          {revertir && (
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-600">
              <ul className="space-y-1">
                {otorgamiento && (
                  <li>
                    Se borra la salida de {formatCOP(Number(otorgamiento.monto) || 0)}:{' '}
                    <strong>vuelve a tu saldo</strong>.
                  </li>
                )}
                {enlazados.length > 0 && (
                  <li>
                    Se borran {enlazados.length === 1 ? 'el abono registrado' : `los ${enlazados.length} abonos registrados`}{' '}
                    ({formatCOP(enlazados.reduce((a, m) => a + (Number(m.monto) || 0), 0))}):{' '}
                    <strong>esa plata deja de sumar</strong> a tu saldo.
                  </li>
                )}
              </ul>

              {candidatos.length > 0 && (
                <div>
                  <p className="font-medium">
                    ¿Alguno de estos abonos antiguos es de este préstamo?
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Se registraron antes de que la app enlazara los abonos. Marca solo los que sean
                    de este préstamo: cada uno que marques se borra y su monto deja de sumar a tu
                    saldo (bolsillo y cuenta). Los que no marques se quedan como están.
                  </p>
                  <ul className="mt-2 space-y-1">
                    {candidatos.map((m) => (
                      <li key={m.id}>
                        <label className="flex items-center gap-2 min-h-[44px] sm:min-h-0">
                          <input
                            type="checkbox"
                            checked={marcados.includes(m.id)}
                            onChange={() => alternar(m.id)}
                            className="h-4 w-4 rounded border-slate-400"
                          />
                          <span>
                            {formatFecha(m.fecha.slice(0, 10))} · {m.descripcion || 'Abono'} ·{' '}
                            {formatCOP(Number(m.monto) || 0)}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="font-medium">
                Efecto en tu saldo:{' '}
                {efecto === 0 ? 'ninguno' : `${efecto > 0 ? '+' : '−'}${formatCOP(Math.abs(efecto))}`}
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
          Este préstamo es un registro inicial (no descontó saldo) y no tiene abonos registrados.
          Solo se borrará la ficha.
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
