import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { appendRow, generarId } from '@/lib/sheets'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP, hoyLocal, parseMontoInput } from '@/lib/format'
import type { MovimientoRow } from '@/types/sheets'
import { Campo } from '@/components/ui'

export default function RegistrarEgreso() {
  const navigate = useNavigate()
  const {
    bolsillos: bolsillosAll,
    cuentas: cuentasAll,
    categorias: categoriasAll,
    saldos,
    reservas,
    disponibleReal,
    refrescar,
    agregarMovimientosLocal,
  } = useFinanzas()

  const cuentas = useMemo(() => cuentasAll.filter((c) => c.activo), [cuentasAll])
  const bolsillos = useMemo(
    () => bolsillosAll.filter((b) => b.activo),
    [bolsillosAll],
  )
  const categorias = useMemo(
    () => categoriasAll.filter((c) => c.tipo === 'egreso'),
    [categoriasAll],
  )

  const [monto, setMonto] = useState('')
  const [bolsilloId, setBolsilloId] = useState('')
  // true cuando el usuario eligió el bolsillo a mano: ninguna sugerencia lo pisa.
  const [bolsilloManual, setBolsilloManual] = useState(false)
  const [cuentaId, setCuentaId] = useState('')
  const [categoriaId, setCategoriaId] = useState('')
  const [fecha, setFecha] = useState(hoyLocal())
  const [descripcion, setDescripcion] = useState('')
  const [confirmarExceso, setConfirmarExceso] = useState(false)

  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null)

  const montoNum = parseMontoInput(monto)

  // Bolsillo sugerido: el de la categoría (si está activo); si no, el bolsillo de
  // tipo 'gasto'; y solo al final el primero de la lista.
  function bolsilloSugerido(catId: string): string {
    const porCategoria = categorias.find((c) => c.id === catId)?.bolsillo_default_id
    if (porCategoria && bolsillos.some((b) => b.id === porCategoria)) return porCategoria
    return (bolsillos.find((b) => b.tipo === 'gasto') ?? bolsillos[0])?.id ?? ''
  }

  useEffect(() => {
    if (!bolsilloId && !bolsilloManual) {
      const sugerido = bolsilloSugerido(categoriaId)
      if (sugerido) setBolsilloId(sugerido)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bolsillos, bolsilloId, bolsilloManual])
  useEffect(() => {
    if (!cuentaId && cuentas[0]) setCuentaId(cuentas[0].id)
  }, [cuentas, cuentaId])

  const saldoBolsillo = saldos.bolsillos[bolsilloId] ?? 0
  const reservado = reservas[bolsilloId] ?? 0
  const dispReal = disponibleReal[bolsilloId] ?? saldoBolsillo
  // La advertencia se basa en el disponible real (saldo − reservado).
  const exceso = montoNum - dispReal
  const seExcede = montoNum > 0 && exceso > 0
  // ¿El exceso es solo sobre lo reservado (pero aún hay saldo real)?
  const usaReservado = seExcede && montoNum <= saldoBolsillo

  useEffect(() => {
    if (!seExcede && confirmarExceso) setConfirmarExceso(false)
  }, [seExcede, confirmarExceso])

  const errores: string[] = []
  if (montoNum <= 0) errores.push('Ingresa un monto mayor a 0.')
  if (!bolsilloId) errores.push('Selecciona el bolsillo de origen.')
  if (!cuentaId) errores.push('Selecciona la cuenta de origen.')
  if (!categoriaId) errores.push('Selecciona la categoría de egreso.')
  if (seExcede && !confirmarExceso) {
    errores.push('Confirma que quieres usar plata reservada o pasarte del saldo.')
  }
  const puedeGuardar = errores.length === 0 && !guardando

  function elegirCategoria(id: string) {
    setCategoriaId(id)
    if (!bolsilloManual) setBolsilloId(bolsilloSugerido(id))
  }

  async function confirmar(e?: FormEvent) {
    e?.preventDefault()
    if (!puedeGuardar) return
    setGuardando(true)
    setErrorGuardar(null)
    try {
      const movimiento: MovimientoRow = {
        id: generarId(),
        fecha,
        tipo: 'egreso',
        monto: montoNum,
        bolsillo_id: bolsilloId,
        bolsillo_destino_id: '',
        cuenta_id: cuentaId,
        cuenta_destino_id: '',
        categoria_id: categoriaId,
        descripcion,
        gasto_fijo_id: '',
        origen: 'manual',
        conciliado: false,
        grupo_id: '',
        es_quincena: false,
      }
      await appendRow('Movimientos', movimiento)
      // La escritura ya terminó bien: se refleja al instante, se navega y se
      // reconcilia con la hoja en segundo plano (un fallo arriba no parchea nada).
      agregarMovimientosLocal([movimiento])
      navigate('/movimientos', { state: { okMsg: 'Gasto registrado.' } })
      void refrescar({ enSegundoPlano: true })
    } catch (e) {
      setErrorGuardar(
        e instanceof Error ? e.message : 'No se pudo guardar el gasto.',
      )
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={confirmar} className="space-y-6">
      <div>
        <Link to="/movimientos" className="text-sm text-brand-600 dark:text-brand-400 hover:underline">
          ← Movimientos
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Registrar gasto
        </h1>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <Campo label="Monto (COP)">
          <div className="flex items-center gap-1">
            <span className="text-slate-400 dark:text-slate-500">$</span>
            <input
              type="text"
              inputMode="numeric"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="0"
              className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-right text-lg font-medium focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
            />
          </div>
          {montoNum > 0 && (
            <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">
              {formatCOP(montoNum)}
            </p>
          )}
        </Campo>

        <Campo label="Bolsillo de origen">
          <select
            value={bolsilloId}
            onChange={(e) => {
              setBolsilloId(e.target.value)
              setBolsilloManual(true)
            }}
            className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
          >
            {bolsillos.map((b) => {
              const r = reservas[b.id] ?? 0
              const dr = disponibleReal[b.id] ?? (saldos.bolsillos[b.id] ?? 0)
              return (
                <option key={b.id} value={b.id}>
                  {b.nombre} — disp. real {formatCOP(dr)}
                  {r > 0 ? ` (saldo ${formatCOP(saldos.bolsillos[b.id] ?? 0)})` : ''}
                </option>
              )
            })}
          </select>
          {bolsilloId && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Disponible real: {formatCOP(dispReal)}
              {reservado > 0 && (
                <>
                  {' '}· saldo {formatCOP(saldoBolsillo)} · reservado{' '}
                  {formatCOP(reservado)}
                </>
              )}
            </p>
          )}
        </Campo>

        <Campo label="Cuenta de origen">
          <select
            value={cuentaId}
            onChange={(e) => setCuentaId(e.target.value)}
            className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
          >
            {cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Campo>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Categoría de egreso">
            <select
              value={categoriaId}
              onChange={(e) => elegirCategoria(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
            >
              <option value="">— Selecciona —</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </Campo>

          <Campo label="Fecha">
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
            />
          </Campo>
        </div>

        <Campo label="Descripción / nota (opcional)">
          <input
            type="text"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Ej: Mercado de la semana"
            className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
          />
        </Campo>
      </div>

      {seExcede && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-900/30 p-4">
          {usaReservado ? (
            <>
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                Estás usando plata reservada para pagos fijos.
              </p>
              <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
                Disponible real {formatCOP(dispReal)} (saldo{' '}
                {formatCOP(saldoBolsillo)} − reservado {formatCOP(reservado)}).
                Te pasas del disponible por {formatCOP(exceso)}.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                Te pasas del saldo de este bolsillo por{' '}
                {formatCOP(montoNum - saldoBolsillo)}.
              </p>
              <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
                Saldo {formatCOP(saldoBolsillo)} · gasto {formatCOP(montoNum)}.
              </p>
            </>
          )}
          <label className="mt-3 flex items-center gap-2 text-sm text-amber-800 dark:text-amber-300">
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

      {errorGuardar && (
        <p className="rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400" role="alert">
          {errorGuardar}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!puedeGuardar}
          className="rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {guardando ? 'Guardando…' : 'Confirmar gasto'}
        </button>
        <Link
          to="/movimientos"
          className="text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
        >
          Cancelar
        </Link>
      </div>
      {!guardando && errores.length > 0 && montoNum > 0 && (
        <p className="text-xs text-slate-400 dark:text-slate-500">{errores[0]}</p>
      )}
    </form>
  )
}
