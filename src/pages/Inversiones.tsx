import { useState } from 'react'
import {
  appendRow,
  deleteRowById,
  generarId,
  reinsertarSiFaltan,
  updateRowById,
} from '@/lib/sheets'
import { ejecutarConCompensacion, type Paso } from '@/lib/transacciones'
import { useFinanzas, type InversionCalculada } from '@/lib/FinanzasContext'
import { formatCOP, hoyLocal, parseMontoInput } from '@/lib/format'
import type {
  BolsilloRow,
  CuentaRow,
  EstadoInversion,
  InversionRow,
  MovimientoRow,
  TipoInversion,
} from '@/types/sheets'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { Modal, Campo, Alerta, Acciones, inputCls } from '@/components/ui'
import { useChartTheme } from '@/lib/useChartTheme'
import { agruparOtros } from '@/lib/graficos'

// ---------------------------------------------------------------------------
// Pasos con compensación (ver lib/transacciones.ts)
// ---------------------------------------------------------------------------

/** Paso: agregar un movimiento; deshacer = borrarlo por su id (pregenerado). */
function pasoMovimiento(nombre: string, mov: MovimientoRow): Paso {
  return {
    nombre,
    hacer: () => appendRow('Movimientos', mov),
    deshacer: () => deleteRowById('Movimientos', mov.id),
    pendiente: `Borra en Movimientos "${mov.descripcion}" de ${formatCOP(mov.monto)}; si repites la operación quedaría doble.`,
  }
}

/** Paso: actualizar la inversión; deshacer = restaurar la copia anterior. */
function pasoActualizarInversion(antes: InversionRow, despues: InversionRow): Paso {
  return {
    nombre: 'actualizar la inversión',
    hacer: () => updateRowById('Inversiones', antes.id, despues),
    deshacer: () => updateRowById('Inversiones', antes.id, antes),
    pendiente: `Revisa en Inversiones los montos y el estado de "${antes.nombre}".`,
  }
}

// ---------------------------------------------------------------------------
// Etiquetas amigables para tipos de inversión
// ---------------------------------------------------------------------------

const TIPO_LABELS: Record<TipoInversion, string> = {
  accion: 'Acción',
  trading: 'Trading',
  cripto: 'Cripto',
  fondo: 'Fondo/CDT',
  abono_capital: 'Abono a capital',
  publicidad: 'Publicidad propia',
  negocio: 'Negocio propio',
  otro: 'Otro',
}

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

const TIPO_COLORS: Record<TipoInversion, string> = {
  accion: '#6366f1',
  trading: '#f59e0b',
  cripto: '#f97316',
  fondo: '#10b981',
  abono_capital: '#3b82f6',
  publicidad: '#ec4899',
  negocio: '#8b5cf6',
  otro: '#94a3b8',
}

function badgeEstado(estado: EstadoInversion): { texto: string; clase: string } {
  switch (estado) {
    case 'activa':
      return { texto: 'Activa', clase: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400' }
    case 'cerrada':
      return { texto: 'Cerrada', clase: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300' }
    default:
      return { texto: estado, clase: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300' }
  }
}

export default function Inversiones() {
  const {
    inversiones,
    totalInvertido,
    totalRetornado,
    resultadoNeto,
    bolsillos,
    cuentas,
    saldos,
    refrescar,
    cargando,
  } = useFinanzas()

  const [form, setForm] = useState<{
    modo: 'nuevo' | 'editar'
    ic?: InversionCalculada
  } | null>(null)
  const [aportar, setAportar] = useState<InversionCalculada | null>(null)
  const [retorno, setRetorno] = useState<InversionCalculada | null>(null)
  const [cerrar, setCerrar] = useState<InversionCalculada | null>(null)
  const [eliminar, setEliminar] = useState<InversionCalculada | null>(null)
  const ct = useChartTheme()

  const activas = inversiones.filter((ic) => ic.inversion.estado === 'activa')
  const cerradas = inversiones.filter((ic) => ic.inversion.estado === 'cerrada')

  // Datos para la dona de distribución por tipo
  const datosDona = (() => {
    const mapa = new Map<TipoInversion, number>()
    for (const ic of activas) {
      const tipo = ic.inversion.tipo as TipoInversion
      mapa.set(tipo, (mapa.get(tipo) ?? 0) + (Number(ic.inversion.monto_invertido) || 0))
    }
    return agruparOtros(
      [...mapa.entries()]
        .filter(([, v]) => v > 0)
        .map(([tipo, value]) => ({ tipo: tipo as TipoInversion | 'otros', name: TIPO_LABELS[tipo], value })),
      (value) => ({ tipo: 'otros' as TipoInversion | 'otros', name: 'Otros', value }),
    )
  })()

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Inversiones</h1>
        <button
          type="button"
          onClick={() => setForm({ modo: 'nuevo' })}
          className="rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          + Inversión
        </button>
      </div>

      {/* Resumen destacado */}
      <div className="mt-4 rounded-2xl bg-brand-500 p-6 text-white shadow-sm">
        <div className="flex flex-wrap gap-6">
          <div>
            <p className="text-sm text-brand-50">Invertido</p>
            <p className="mt-1 text-2xl font-bold">{formatCOP(totalInvertido)}</p>
          </div>
          <div>
            <p className="text-sm text-brand-50">Retornado</p>
            <p className="mt-1 text-2xl font-bold">{formatCOP(totalRetornado)}</p>
          </div>
          <div>
            <p className="text-sm text-brand-50">Resultado neto</p>
            <p
              className={`mt-1 text-2xl font-bold ${
                resultadoNeto >= 0 ? 'text-green-300' : 'text-red-300'
              }`}
            >
              {formatCOP(resultadoNeto)}
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs text-brand-50">
          {activas.length} {activas.length === 1 ? 'inversión activa' : 'inversiones activas'}
        </p>
      </div>

      {cargando && !inversiones.length ? (
        <div className="mt-6 flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
          Cargando inversiones…
        </div>
      ) : (
        <>
          {/* Dona de distribución por tipo */}
          {datosDona.length > 0 && (
            <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Distribución por tipo
              </h2>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={datosDona}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {datosDona.map((d) => (
                        <Cell key={d.tipo} fill={d.tipo === 'otros' ? '#94a3b8' : TIPO_COLORS[d.tipo]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => formatCOP(Number(value) || 0)}
                      contentStyle={ct.tooltipStyle}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap gap-3">
                {datosDona.map((d) => (
                  <span key={d.tipo} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: d.tipo === 'otros' ? '#94a3b8' : TIPO_COLORS[d.tipo] }}
                    />
                    {d.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Inversiones activas */}
          <ul className="mt-6 space-y-3">
            {activas.map((ic) => (
              <TarjetaInversion
                key={ic.inversion.id}
                ic={ic}
                onAportar={() => setAportar(ic)}
                onRetorno={() => setRetorno(ic)}
                onCerrar={() => setCerrar(ic)}
                onEditar={() => setForm({ modo: 'editar', ic })}
                onEliminar={() => setEliminar(ic)}
              />
            ))}
            {activas.length === 0 && (
              <li className="rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-8 text-center text-sm text-slate-400 dark:text-slate-500">
                No tienes inversiones activas.
              </li>
            )}
          </ul>

          {/* Inversiones cerradas */}
          {cerradas.length > 0 && (
            <>
              <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Cerradas
              </h2>
              <ul className="space-y-3">
                {cerradas.map((ic) => (
                  <TarjetaInversion
                    key={ic.inversion.id}
                    ic={ic}
                    onAportar={() => setAportar(ic)}
                    onRetorno={() => setRetorno(ic)}
                    onCerrar={() => setCerrar(ic)}
                    onEditar={() => setForm({ modo: 'editar', ic })}
                    onEliminar={() => setEliminar(ic)}
                  />
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {form && (
        <FormInversion
          modo={form.modo}
          ic={form.ic}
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

      {aportar && (
        <AportarMas
          ic={aportar}
          bolsillos={bolsillos}
          cuentas={cuentas}
          saldos={saldos.bolsillos}
          saldosCuenta={saldos.cuentas}
          onCerrar={() => setAportar(null)}
          onGuardado={async () => {
            await refrescar()
            setAportar(null)
          }}
        />
      )}

      {retorno && (
        <RegistrarRetorno
          ic={retorno}
          bolsillos={bolsillos}
          cuentas={cuentas}
          onCerrar={() => setRetorno(null)}
          onGuardado={async () => {
            await refrescar()
            setRetorno(null)
          }}
        />
      )}

      {cerrar && (
        <CerrarInversion
          ic={cerrar}
          bolsillos={bolsillos}
          cuentas={cuentas}
          onCerrar={() => setCerrar(null)}
          onGuardado={async () => {
            await refrescar()
            setCerrar(null)
          }}
        />
      )}

      {eliminar && (
        <EliminarInversion
          ic={eliminar}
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

// ---------------------------------------------------------------------------
// Tarjeta de inversión
// ---------------------------------------------------------------------------

function TarjetaInversion({
  ic,
  onAportar,
  onRetorno,
  onCerrar,
  onEditar,
  onEliminar,
}: {
  ic: InversionCalculada
  onAportar: () => void
  onRetorno: () => void
  onCerrar: () => void
  onEditar: () => void
  onEliminar: () => void
}) {
  const { inversion, resultado } = ic
  const b = badgeEstado(inversion.estado as EstadoInversion)
  const tipoLabel = TIPO_LABELS[inversion.tipo as TipoInversion] ?? inversion.tipo
  const montoInvertido = Number(inversion.monto_invertido) || 0
  const montoRetornado = Number(inversion.monto_retornado) || 0
  const esActiva = inversion.estado === 'activa'

  return (
    <li className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{inversion.nombre}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{tipoLabel}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${b.clase}`}>
          {b.texto}
        </span>
      </div>

      <div className="mt-2 text-sm text-slate-600 dark:text-slate-400">
        <span>Invertido {formatCOP(montoInvertido)}</span>
        {' · '}
        <span>Retornado {formatCOP(montoRetornado)}</span>
        {' · '}
        <span className={resultado >= 0 ? 'font-medium text-green-700 dark:text-green-400' : 'font-medium text-red-600'}>
          Resultado {formatCOP(resultado)}
        </span>
      </div>
      {inversion.notas && (
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{inversion.notas}</p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {esActiva && (
          <>
            <button aria-label={`Aportar más a ${inversion.nombre}`}
              type="button"
              onClick={onAportar}
              className="rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
            >
              Aportar más
            </button>
            <button aria-label={`Registrar retorno de ${inversion.nombre}`}
              type="button"
              onClick={onRetorno}
              className="rounded-lg border border-green-400 dark:border-green-600 px-3 py-1.5 text-sm font-medium text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/30 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
            >
              Registrar retorno
            </button>
            <button aria-label={`Cerrar la inversión ${inversion.nombre}`}
              type="button"
              onClick={onCerrar}
              className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
            >
              Cerrar
            </button>
          </>
        )}
        <button aria-label={`Editar inversión ${inversion.nombre}`}
          type="button"
          onClick={onEditar}
          className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          Editar
        </button>
        <button aria-label={`Eliminar inversión ${inversion.nombre}`}
          type="button"
          onClick={onEliminar}
          className="rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
        >
          Eliminar
        </button>
      </div>
    </li>
  )
}

// ---------------------------------------------------------------------------
// Crear / editar inversión
// ---------------------------------------------------------------------------

function FormInversion({
  modo,
  ic,
  bolsillos,
  cuentas,
  saldos,
  saldosCuenta,
  onCerrar,
  onGuardado,
}: {
  modo: 'nuevo' | 'editar'
  ic?: InversionCalculada
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  saldos: Record<string, number>
  saldosCuenta: Record<string, number>
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const inv = ic?.inversion
  const origenes = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const cuentasActivas = cuentas.filter((c) => c.activo)

  const [nombre, setNombre] = useState(inv?.nombre ?? '')
  const [tipo, setTipo] = useState<TipoInversion>((inv?.tipo as TipoInversion) ?? 'fondo')
  const [monto, setMonto] = useState(inv ? String(inv.monto_invertido) : '')
  const [fecha, setFecha] = useState(inv?.fecha?.slice(0, 10) ?? hoyLocal())
  const [notas, setNotas] = useState(inv?.notas ?? '')
  const [bolsilloId, setBolsilloId] = useState(origenes[0]?.id ?? '')
  const [cuentaId, setCuentaId] = useState(cuentasActivas[0]?.id ?? '')
  const [confirmarExceso, setConfirmarExceso] = useState(false)

  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const montoNum = parseMontoInput(monto)
  const saldoBolsillo = saldos[bolsilloId] ?? 0
  const seExcede = modo === 'nuevo' && montoNum > saldoBolsillo

  const errores: string[] = []
  if (!nombre.trim()) errores.push('Escribe el nombre de la inversión.')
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
        const movId = generarId()
        // 1) Movimiento de inversión realizada (resta bolsillo y cuenta).
        const mov: MovimientoRow = {
          id: movId,
          fecha,
          tipo: 'inversion_realizada',
          monto: montoNum,
          bolsillo_id: bolsilloId,
          bolsillo_destino_id: '',
          cuenta_id: cuentaId,
          cuenta_destino_id: '',
          categoria_id: '',
          descripcion: `Inversión: ${nombre.trim()}`,
          gasto_fijo_id: '',
          origen: 'manual',
          conciliado: false,
          grupo_id: '',
          es_quincena: false,
        }
        // 2) Fila en Inversiones (id generado antes de escribir).
        const invId = generarId()
        const nueva: InversionRow = {
          id: invId,
          nombre: nombre.trim(),
          tipo,
          monto_invertido: montoNum,
          monto_retornado: 0,
          fecha,
          estado: 'activa',
          tipo_registro: 'en_app',
          bolsillo_id: bolsilloId,
          cuenta_id: cuentaId,
          movimiento_id: movId,
          notas: notas.trim(),
        }
        await ejecutarConCompensacion([
          pasoMovimiento('registrar la salida del dinero', mov),
          {
            nombre: 'guardar la inversión',
            hacer: () => appendRow('Inversiones', nueva),
            deshacer: () => deleteRowById('Inversiones', invId),
            pendiente: `Revisa en Inversiones si quedó "${nueva.nombre}" y bórrala si sobra.`,
          },
        ])
      } else if (inv) {
        // Editar: solo campos de la ficha (no toca movimientos/saldos).
        await updateRowById('Inversiones', inv.id, {
          ...inv,
          nombre: nombre.trim(),
          tipo,
          notas: notas.trim(),
        })
      }
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la inversión.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={modo === 'nuevo' ? 'Nueva inversión' : 'Editar inversión'}>
      <div className="space-y-4">
        <Campo label="Nombre">
          <input
            type="text"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="¿En qué invertiste?"
            className={inputCls}
          />
        </Campo>

        <Campo label="Tipo de inversión">
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoInversion)}
            className={inputCls}
          >
            {TIPO_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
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

        <Campo label="Fecha">
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className={inputCls}
          />
        </Campo>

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
              <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 p-3">
                <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                  El bolsillo solo tiene {formatCOP(saldoBolsillo)}.
                </p>
                <label className="mt-2 flex items-center gap-2 text-sm text-amber-800 dark:text-amber-200 min-h-[44px] sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={confirmarExceso}
                    onChange={(e) => setConfirmarExceso(e.target.checked)}
                    className="h-4 w-4 rounded border-amber-400 dark:border-amber-600"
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
// Aportar más a una inversión → inversion_realizada
// ---------------------------------------------------------------------------

function AportarMas({
  ic,
  bolsillos,
  cuentas,
  saldos,
  saldosCuenta,
  onCerrar,
  onGuardado,
}: {
  ic: InversionCalculada
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  saldos: Record<string, number>
  saldosCuenta: Record<string, number>
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const { inversion } = ic
  const origenes = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const cuentasActivas = cuentas.filter((c) => c.activo)

  const [monto, setMonto] = useState('')
  const [bolsilloId, setBolsilloId] = useState(inversion.bolsillo_id || origenes[0]?.id || '')
  const [cuentaId, setCuentaId] = useState(inversion.cuenta_id || cuentasActivas[0]?.id || '')
  const [fecha, setFecha] = useState(hoyLocal())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const montoNum = parseMontoInput(monto)
  const errores: string[] = []
  if (montoNum <= 0) errores.push('Ingresa un monto mayor a 0.')
  if (!bolsilloId) errores.push('Selecciona el bolsillo de origen.')
  if (!cuentaId) errores.push('Selecciona la cuenta de origen.')
  const puede = errores.length === 0 && !guardando

  async function confirmar() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    try {
      // 1) Movimiento de inversión realizada (resta bolsillo y cuenta).
      const mov: MovimientoRow = {
        id: generarId(),
        fecha,
        tipo: 'inversion_realizada',
        monto: montoNum,
        bolsillo_id: bolsilloId,
        bolsillo_destino_id: '',
        cuenta_id: cuentaId,
        cuenta_destino_id: '',
        categoria_id: '',
        descripcion: `Aporte a inversión: ${inversion.nombre}`,
        gasto_fijo_id: '',
        origen: 'manual',
        conciliado: false,
        grupo_id: '',
        es_quincena: false,
      }
      // 2) Actualiza monto_invertido.
      const nuevoInvertido = (Number(inversion.monto_invertido) || 0) + montoNum
      await ejecutarConCompensacion([
        pasoMovimiento('registrar el aporte', mov),
        pasoActualizarInversion(inversion, { ...inversion, monto_invertido: nuevoInvertido }),
      ])
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar el aporte.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Aportar a ${inversion.nombre}`}>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Registra un aporte adicional. Resta de tu bolsillo y cuenta de origen.
      </p>
      <div className="mt-4 space-y-4">
        <Campo label="Monto del aporte (COP)">
          <input
            type="text"
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            className={`${inputCls} text-right`}
          />
          {montoNum > 0 && (
            <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">{formatCOP(montoNum)}</p>
          )}
        </Campo>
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
        textoConfirmar="Confirmar aporte"
      />
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Registrar retorno → inversion_retorno
// ---------------------------------------------------------------------------

function RegistrarRetorno({
  ic,
  bolsillos,
  cuentas,
  onCerrar,
  onGuardado,
}: {
  ic: InversionCalculada
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const { inversion } = ic
  const destinosBolsillo = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const cuentasActivas = cuentas.filter((c) => c.activo)

  const [monto, setMonto] = useState('')
  const [bolsilloId, setBolsilloId] = useState(inversion.bolsillo_id || destinosBolsillo[0]?.id || '')
  const [cuentaId, setCuentaId] = useState(inversion.cuenta_id || cuentasActivas[0]?.id || '')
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
      // 1) Movimiento de retorno (suma bolsillo y cuenta).
      const mov: MovimientoRow = {
        id: generarId(),
        fecha,
        tipo: 'inversion_retorno',
        monto: montoNum,
        bolsillo_id: bolsilloId,
        bolsillo_destino_id: '',
        cuenta_id: cuentaId,
        cuenta_destino_id: '',
        categoria_id: '',
        descripcion: `Retorno de inversión: ${inversion.nombre}`,
        gasto_fijo_id: '',
        origen: 'manual',
        conciliado: false,
        grupo_id: '',
        es_quincena: false,
      }
      // 2) Actualiza monto_retornado.
      const nuevoRetornado = (Number(inversion.monto_retornado) || 0) + montoNum
      await ejecutarConCompensacion([
        pasoMovimiento('registrar el retorno', mov),
        pasoActualizarInversion(inversion, { ...inversion, monto_retornado: nuevoRetornado }),
      ])
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar el retorno.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Registrar retorno de ${inversion.nombre}`}>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Registra lo que te devolvió la inversión. Suma a tu bolsillo y cuenta destino.
      </p>
      <div className="mt-4 space-y-4">
        <Campo label="Monto del retorno (COP)">
          <input
            type="text"
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            className={`${inputCls} text-right`}
          />
          {montoNum > 0 && (
            <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">{formatCOP(montoNum)}</p>
          )}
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
        textoConfirmar="Confirmar retorno"
      />
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Cerrar inversión
// ---------------------------------------------------------------------------

function CerrarInversion({
  ic,
  bolsillos,
  cuentas,
  onCerrar,
  onGuardado,
}: {
  ic: InversionCalculada
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const { inversion } = ic
  const destinosBolsillo = bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const cuentasActivas = cuentas.filter((c) => c.activo)

  const [montoFinal, setMontoFinal] = useState('')
  const [bolsilloId, setBolsilloId] = useState(inversion.bolsillo_id || destinosBolsillo[0]?.id || '')
  const [cuentaId, setCuentaId] = useState(inversion.cuenta_id || cuentasActivas[0]?.id || '')
  const [fecha, setFecha] = useState(hoyLocal())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const montoFinalNum = parseMontoInput(montoFinal)
  const puede = !guardando

  async function confirmar() {
    if (!puede) return
    setGuardando(true)
    setError(null)
    try {
      // Si hay un monto final > 0, crear movimiento de retorno y sumar a monto_retornado.
      if (montoFinalNum > 0) {
        if (!bolsilloId || !cuentaId) {
          setError('Selecciona bolsillo y cuenta destino para el producto del cierre.')
          setGuardando(false)
          return
        }
        const mov: MovimientoRow = {
          id: generarId(),
          fecha,
          tipo: 'inversion_retorno',
          monto: montoFinalNum,
          bolsillo_id: bolsilloId,
          bolsillo_destino_id: '',
          cuenta_id: cuentaId,
          cuenta_destino_id: '',
          categoria_id: '',
          descripcion: `Cierre de inversión: ${inversion.nombre}`,
          gasto_fijo_id: '',
          origen: 'manual',
          conciliado: false,
          grupo_id: '',
          es_quincena: false,
        }
        const nuevoRetornado = (Number(inversion.monto_retornado) || 0) + montoFinalNum
        await ejecutarConCompensacion([
          pasoMovimiento('registrar el producto del cierre', mov),
          pasoActualizarInversion(inversion, {
            ...inversion,
            monto_retornado: nuevoRetornado,
            estado: 'cerrada',
          }),
        ])
      } else {
        await updateRowById('Inversiones', inversion.id, {
          ...inversion,
          estado: 'cerrada',
        })
      }
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cerrar la inversión.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Cerrar ${inversion.nombre}`}>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Cierra esta inversión. Si recibiste un producto final, ingrésalo abajo.
      </p>
      <div className="mt-4 space-y-4">
        <Campo label="Producto final (COP, opcional)">
          <input
            type="text"
            inputMode="numeric"
            value={montoFinal}
            onChange={(e) => setMontoFinal(e.target.value)}
            placeholder="0 si no aplica"
            className={`${inputCls} text-right`}
          />
          {montoFinalNum > 0 && (
            <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">{formatCOP(montoFinalNum)}</p>
          )}
        </Campo>
        {montoFinalNum > 0 && (
          <>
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
          </>
        )}
      </div>

      {error && <Alerta>{error}</Alerta>}
      <Acciones
        onCancelar={onCerrar}
        onConfirmar={confirmar}
        cargando={guardando}
        deshabilitado={!puede}
        textoConfirmar="Cerrar inversión"
      />
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Eliminar inversión
// ---------------------------------------------------------------------------

function EliminarInversion({
  ic,
  onCerrar,
  onGuardado,
}: {
  ic: InversionCalculada
  onCerrar: () => void
  onGuardado: () => void | Promise<void>
}) {
  const { inversion } = ic
  const { movimientos } = useFinanzas()
  const puedeRevertir =
    inversion.tipo_registro === 'en_app' && !!inversion.movimiento_id
  const [revertir, setRevertir] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmar() {
    setGuardando(true)
    setError(null)
    try {
      // Opción: revertir el movimiento de inversión inicial (la plata vuelve al saldo).
      const pasos: Paso[] = []
      if (puedeRevertir && revertir) {
        // Copia del movimiento para poder restaurarlo si falla lo siguiente.
        const mov = movimientos.find((m) => m.id === inversion.movimiento_id)
        pasos.push({
          nombre: 'revertir la salida del dinero',
          hacer: () => deleteRowById('Movimientos', inversion.movimiento_id),
          deshacer: mov ? () => reinsertarSiFaltan('Movimientos', [mov]) : undefined,
          pendiente: `Se borró el movimiento de "${inversion.nombre}" pero la inversión sigue; vuelve a registrarlo o borra también la inversión.`,
        })
      }
      pasos.push({
        nombre: 'eliminar la inversión',
        hacer: () => deleteRowById('Inversiones', inversion.id),
        deshacer: () => reinsertarSiFaltan('Inversiones', [inversion]),
        pendiente: `Revisa en Inversiones si "${inversion.nombre}" sigue o no.`,
      })
      await ejecutarConCompensacion(pasos)
      await onGuardado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar la inversión.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo="Eliminar inversión">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {inversion.nombre} · {formatCOP(Number(inversion.monto_invertido) || 0)}
      </p>

      {puedeRevertir ? (
        <div className="mt-3 rounded-lg bg-slate-50 dark:bg-slate-700/50 p-3">
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300 min-h-[44px] sm:min-h-0">
            <input
              type="checkbox"
              checked={revertir}
              onChange={(e) => setRevertir(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-400 dark:border-slate-500"
            />
            <span>
              Revertir también el movimiento de inversión, para que{' '}
              {formatCOP(Number(inversion.monto_invertido) || 0)} <strong>vuelvan a tu saldo</strong>. Si no
              lo marcas, solo se borra el registro y la plata queda como gastada.
            </span>
          </label>
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
          Esta inversión es un registro inicial (no descontó saldo). Solo se borrará
          la ficha.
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
