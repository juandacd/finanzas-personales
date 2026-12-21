import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { appendRows, generarId } from '@/lib/sheets'
import { calcularReparto } from '@/lib/calculos'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP, hoyLocal, interpretarMonto, parseMontoInput } from '@/lib/format'
import type { MovimientoRow } from '@/types/sheets'
import { AvisoMonto, Campo } from '@/components/ui'

type Modo = 'reparto' | 'completo'
/** principal = inicia ciclo; complemento = otra parte del mismo sueldo; extra = ingreso adicional. */
type TipoPago = 'principal' | 'complemento' | 'extra'

interface Linea {
  key: string
  cuentaId: string
  monto: string
}

const TIPOS_PAGO: { value: TipoPago; titulo: string; ayuda: string }[] = [
  {
    value: 'principal',
    titulo: 'Pago principal (inicia un ciclo)',
    ayuda: 'Tu sueldo: marca el inicio de un ciclo nuevo.',
  },
  {
    value: 'complemento',
    titulo: 'Complemento de mi pago (otra cuenta, mismo sueldo)',
    ayuda: 'Otra parte de tu pago: se registra pero no inicia otro ciclo.',
  },
  {
    value: 'extra',
    titulo: 'Ingreso extra',
    ayuda: 'Dinero adicional: se reparte igual y no inicia un ciclo.',
  },
]

/** Categorías que, al elegirse, marcan el ingreso como pago principal (inicia ciclo). */
const CATEGORIAS_PAGO_PRINCIPAL = ['quincena', 'salario', 'sueldo', 'pago principal']

export default function RegistrarIngreso() {
  const navigate = useNavigate()
  const { bolsillos: bolsillosAll, cuentas: cuentasAll, categorias: categoriasAll, refrescar, agregarMovimientosLocal, frecuenciaPago, configValor } =
    useFinanzas()
  const esLibre = frecuenciaPago === 'libre'
  const location = useLocation()
  // Botón "Ya me pagaron" del dashboard: llega con { pagoPrincipal: true }.
  const preseleccionaPrincipal =
    (location.state as { pagoPrincipal?: boolean } | null)?.pagoPrincipal === true

  const cuentas = useMemo(() => cuentasAll.filter((c) => c.activo), [cuentasAll])
  const bolsillos = useMemo(
    () => bolsillosAll.filter((b) => b.activo),
    [bolsillosAll],
  )
  const categorias = useMemo(
    () => categoriasAll.filter((c) => c.tipo === 'ingreso'),
    [categoriasAll],
  )
  // Los bolsillos tipo "meta" no participan en el reparto por %.
  const bolsillosReparto = useMemo(
    () => bolsillos.filter((b) => b.tipo !== 'meta'),
    [bolsillos],
  )

  const [monto, setMonto] = useState('')
  const [cuentaId, setCuentaId] = useState('')
  const [fecha, setFecha] = useState(hoyLocal())
  const [categoriaId, setCategoriaId] = useState('')
  const [descripcion, setDescripcion] = useState('')

  // Tipo de ingreso. Solo 'principal' inicia un ciclo; en modo 'libre' todo es
  // un ingreso normal.
  const [tipoPagoSel, setTipoPagoSel] = useState<TipoPago>(
    preseleccionaPrincipal ? 'principal' : 'extra',
  )
  const tipoPago: TipoPago = esLibre ? 'extra' : tipoPagoSel

  // Bolsillo fijo de una cuenta (regla de ruteo); '' si no hay o ya no está activo.
  const bolsilloFijoDe = (idCuenta: string): string => {
    const fijo = cuentasAll.find((c) => c.id === idCuenta)?.bolsillo_fijo_id ?? ''
    return fijo !== '' && bolsillos.some((b) => b.id === fijo) ? fijo : ''
  }

  // Modo inicial según Config `reparto_defecto` ('reparto' por defecto); el
  // usuario puede cambiarlo en cada ingreso.
  const [modoElegido, setModoElegido] = useState<Modo | null>(null)
  // Una cuenta con bolsillo fijo preselecciona "Entra completo" con ese bolsillo.
  const fijoSingle = bolsilloFijoDe(cuentaId)
  const modo: Modo =
    modoElegido ??
    (fijoSingle !== '' || configValor('reparto_defecto') === 'completo'
      ? 'completo'
      : 'reparto')
  const setModo = setModoElegido
  const [reparto, setReparto] = useState<Record<string, string>>({})
  const [repartoEditado, setRepartoEditado] = useState(false)
  const [bolsilloElegido, setBolsilloCompletoId] = useState<string | null>(null)
  const bolsilloCompletoId = bolsilloElegido ?? (fijoSingle || bolsillos[0]?.id || '')

  // "Me pagan en más de una cuenta": líneas [cuenta, monto] con un solo grupo_id.
  const [multi, setMulti] = useState(false)
  const [lineas, setLineas] = useState<Linea[]>([])

  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null)

  const montoNum = parseMontoInput(monto)

  // Valores por defecto cuando llegan los datos del store.
  useEffect(() => {
    if (!cuentaId && cuentas[0]) setCuentaId(cuentas[0].id)
  }, [cuentas, cuentaId])

  // Recalcula el reparto automático al cambiar el monto (si no se editó a mano).
  useEffect(() => {
    if (bolsillosReparto.length === 0 || repartoEditado) return
    const auto = calcularReparto(montoNum, bolsillosReparto)
    const texto: Record<string, string> = {}
    for (const b of bolsillosReparto) texto[b.id] = String(auto[b.id] ?? 0)
    setReparto(texto)
  }, [montoNum, bolsillosReparto, repartoEditado])

  const sumaReparto = useMemo(
    () =>
      bolsillosReparto.reduce(
        (acc, b) => acc + parseMontoInput(reparto[b.id] ?? ''),
        0,
      ),
    [bolsillosReparto, reparto],
  )
  const diferenciaReparto = montoNum - sumaReparto

  function cambiarReparto(id: string, texto: string) {
    setRepartoEditado(true)
    setReparto((prev) => ({ ...prev, [id]: texto }))
  }

  function restablecerReparto() {
    setRepartoEditado(false)
    const auto = calcularReparto(montoNum, bolsillosReparto)
    const texto: Record<string, string> = {}
    for (const b of bolsillosReparto) texto[b.id] = String(auto[b.id] ?? 0)
    setReparto(texto)
  }

  // Al elegir una categoría de pago principal se pre-marca la casilla; el usuario
  // puede cambiarla después.
  function cambiarCategoria(id: string) {
    setCategoriaId(id)
    const nombre = categorias.find((c) => c.id === id)?.nombre.trim().toLowerCase() ?? ''
    if (CATEGORIAS_PAGO_PRINCIPAL.includes(nombre)) setTipoPagoSel('principal')
    else if (tipoPagoSel === 'principal') setTipoPagoSel('extra')
  }

  function activarMulti(valor: boolean) {
    setMulti(valor)
    if (valor && lineas.length === 0) {
      setLineas(
        cuentas.slice(0, 2).map((c) => ({ key: generarId(), cuentaId: c.id, monto: '' })),
      )
    }
  }
  function cambiarLinea(key: string, campo: 'cuentaId' | 'monto', valor: string) {
    setLineas((prev) => prev.map((l) => (l.key === key ? { ...l, [campo]: valor } : l)))
  }
  function agregarLinea() {
    const libre = cuentas.find((c) => !lineas.some((l) => l.cuentaId === c.id))
    if (!libre) return
    setLineas((prev) => [...prev, { key: generarId(), cuentaId: libre.id, monto: '' }])
  }
  function quitarLinea(key: string) {
    setLineas((prev) => (prev.length > 2 ? prev.filter((l) => l.key !== key) : prev))
  }

  // Plan por línea: bolsillo fijo => UN movimiento; si no, reparto por %.
  const planes = useMemo(
    () =>
      lineas.map((l) => {
        const montoL = parseMontoInput(l.monto)
        const fijo = bolsilloFijoDe(l.cuentaId)
        if (fijo) {
          return { linea: l, monto: montoL, fijo, partes: [{ id: fijo, monto: montoL }] }
        }
        const auto = calcularReparto(montoL, bolsillosReparto)
        return {
          linea: l,
          monto: montoL,
          fijo: '',
          partes: bolsillosReparto
            .map((b) => ({ id: b.id, monto: auto[b.id] ?? 0 }))
            .filter((x) => x.monto !== 0),
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lineas, cuentasAll, bolsillos, bolsillosReparto],
  )
  const totalLineas = planes.reduce((a, p) => a + p.monto, 0)
  const sumaMovimientos = planes.reduce(
    (a, p) => a + p.partes.reduce((b, x) => b + x.monto, 0),
    0,
  )

  const errores: string[] = []
  if (multi) {
    if (lineas.length < 2) errores.push('Agrega al menos 2 cuentas.')
    if (new Set(lineas.map((l) => l.cuentaId)).size !== lineas.length) {
      errores.push('Cada línea debe tener una cuenta distinta.')
    }
    if (lineas.some((l) => interpretarMonto(l.monto).estado === 'invalido')) {
      errores.push('Revisa los montos: alguno no se entiende.')
    }
    if (lineas.some((l) => parseMontoInput(l.monto) <= 0)) {
      errores.push('Cada línea debe tener un monto mayor a 0.')
    }
  } else {
    if (interpretarMonto(monto).estado === 'invalido') errores.push('Revisa el monto: no se entiende.')
    if (montoNum <= 0) errores.push('Ingresa un monto mayor a 0.')
    if (!cuentaId) errores.push('Selecciona la cuenta destino.')
    if (
      modo === 'reparto' &&
      bolsillosReparto.some((b) => interpretarMonto(reparto[b.id] ?? '').estado === 'invalido')
    ) {
      errores.push('Revisa el reparto: algún monto no se entiende.')
    }
    if (modo === 'reparto' && montoNum > 0 && diferenciaReparto !== 0) {
      errores.push('La suma del reparto debe ser igual al monto total.')
    }
    if (modo === 'completo' && !bolsilloCompletoId) {
      errores.push('Selecciona el bolsillo destino.')
    }
  }
  const puedeGuardar = errores.length === 0 && !guardando

  function nuevoMovimiento(
    bolsilloId: string,
    montoMov: number,
    grupoId: string,
    cuentaMov: string = cuentaId,
  ): MovimientoRow {
    return {
      id: generarId(),
      fecha,
      tipo: 'ingreso',
      monto: montoMov,
      bolsillo_id: bolsilloId,
      bolsillo_destino_id: '',
      cuenta_id: cuentaMov,
      cuenta_destino_id: '',
      categoria_id: categoriaId,
      descripcion,
      gasto_fijo_id: '',
      origen: tipoPago === 'complemento' ? 'complemento_pago' : 'manual',
      conciliado: false,
      grupo_id: grupoId,
      // En modo 'libre' los ciclos son del calendario: nunca se marca ancla.
      es_quincena: tipoPago === 'principal',
    }
  }

  async function confirmar(e?: FormEvent) {
    e?.preventDefault()
    if (!puedeGuardar) return
    setGuardando(true)
    setErrorGuardar(null)
    try {
      let filas: MovimientoRow[]
      if (multi) {
        // Mismas fecha, tipo y grupo_id; todo en UNA llamada.
        const grupoId = generarId()
        filas = planes.flatMap((p) =>
          p.partes.map((x) => nuevoMovimiento(x.id, x.monto, grupoId, p.linea.cuentaId)),
        )
      } else if (modo === 'reparto') {
        const grupoId = generarId()
        const entradas = bolsillosReparto
          .map((b) => ({ id: b.id, monto: parseMontoInput(reparto[b.id] ?? '') }))
          .filter((e) => e.monto !== 0)
        filas = entradas.map((e) => nuevoMovimiento(e.id, e.monto, grupoId))
      } else {
        filas = [nuevoMovimiento(bolsilloCompletoId, montoNum, '')]
      }
      // Una sola petición: o se escriben todas las filas o ninguna.
      await appendRows('Movimientos', filas)
      // Solo tras la escritura exitosa: parche local, navegar y reconciliar después.
      agregarMovimientosLocal(filas)
      navigate('/movimientos', { state: { okMsg: 'Ingreso registrado.' } })
      void refrescar({ enSegundoPlano: true })
    } catch (e) {
      setErrorGuardar(
        e instanceof Error ? e.message : 'No se pudo guardar el ingreso.',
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
          Registrar ingreso
        </h1>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        {cuentas.length >= 2 && (
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-700/50 p-3">
            <input
              type="checkbox"
              checked={multi}
              onChange={(e) => activarMulti(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-600 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
            />
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Me pagan en más de una cuenta
            </span>
          </label>
        )}

        {!multi && (<>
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
          <AvisoMonto texto={monto} />
        </Campo>

        <Campo label="Cuenta destino">
          <select
            value={cuentaId}
            onChange={(e) => {
              setCuentaId(e.target.value)
              // La regla de la cuenta aplica de nuevo al cambiar de cuenta.
              setModoElegido(null)
              setBolsilloCompletoId(null)
            }}
            className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
          >
            {cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Campo>
        </>)}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Fecha">
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
            />
          </Campo>

          <Campo label="Categoría (opcional)">
            <select
              value={categoriaId}
              onChange={(e) => cambiarCategoria(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
            >
              <option value="">— Sin categoría —</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </Campo>
        </div>

        <Campo label="Descripción / nota (opcional)">
          <input
            type="text"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Ej: Pago de diciembre"
            className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
          />
        </Campo>

        {!esLibre && (
          <div role="radiogroup" aria-label="Tipo de ingreso" className="grid gap-2">
            {TIPOS_PAGO.map((o) => {
              const activo = tipoPagoSel === o.value
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  onClick={() => setTipoPagoSel(o.value)}
                  className={[
                    'rounded-lg border p-3 text-left transition-colors',
                    activo
                      ? 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-900/30'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600',
                  ].join(' ')}
                >
                  <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                    {o.titulo}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                    {o.ayuda}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {multi ? (
        <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Una línea por cuenta. El total es la suma; todas comparten fecha y tipo.
          </p>
          {planes.map((p) => {
            const nombreCuenta = cuentas.find((c) => c.id === p.linea.cuentaId)?.nombre ?? ''
            return (
              <div
                key={p.linea.key}
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={p.linea.cuentaId}
                    onChange={(e) => cambiarLinea(p.linea.key, 'cuentaId', e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
                  >
                    {cuentas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1">
                    <span className="text-slate-400 dark:text-slate-500">$</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={p.linea.monto}
                      onChange={(e) => cambiarLinea(p.linea.key, 'monto', e.target.value)}
                      placeholder="0"
                      className="w-32 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-2 text-right text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
                    />
                  </div>
                  {interpretarMonto(p.linea.monto).estado === 'invalido' && (
                    <p className="w-full text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                      {interpretarMonto(p.linea.monto).mensaje}
                    </p>
                  )}
                  {lineas.length > 2 && (
                    <button
                      type="button"
                      onClick={() => quitarLinea(p.linea.key)}
                      className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                    >
                      Quitar
                    </button>
                  )}
                </div>
                {p.monto > 0 && (
                  <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {p.fijo ? (
                      <p>
                        {nombreCuenta} → {bolsillos.find((b) => b.id === p.fijo)?.nombre}:{' '}
                        {formatCOP(p.monto)}
                      </p>
                    ) : (
                      <>
                        <p>{nombreCuenta} → reparto por %</p>
                        <ul className="mt-1 grid grid-cols-2 gap-x-3">
                          {p.partes.map((x) => (
                            <li key={x.id} className="flex justify-between">
                              <span>{bolsillos.find((b) => b.id === x.id)?.nombre}</span>
                              <span>{formatCOP(x.monto)}</span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          {lineas.length < cuentas.length && (
            <button
              type="button"
              onClick={agregarLinea}
              className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline"
            >
              + Agregar otra cuenta
            </button>
          )}
          <div
            className={[
              'flex justify-between rounded-lg px-3 py-2 text-sm',
              sumaMovimientos === totalLineas
                ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                : 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400',
            ].join(' ')}
          >
            <span>Total del ingreso</span>
            <span className="font-semibold">
              {formatCOP(totalLineas)}
              {sumaMovimientos !== totalLineas &&
                ` (movimientos suman ${formatCOP(sumaMovimientos)})`}
            </span>
          </div>
        </div>
      ) : (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-slate-100 dark:bg-slate-700 p-1">
          <BotonToggle activo={modo === 'reparto'} onClick={() => setModo('reparto')}>
            Repartir automático por %
          </BotonToggle>
          <BotonToggle activo={modo === 'completo'} onClick={() => setModo('completo')}>
            Entra completo a un bolsillo
          </BotonToggle>
        </div>

        {modo === 'reparto' ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500 dark:text-slate-400">Previsualización del reparto</p>
              <button
                type="button"
                onClick={restablecerReparto}
                className="text-xs text-brand-600 dark:text-brand-400 hover:underline"
              >
                Recalcular por %
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-700/50 rounded-lg border border-slate-200 dark:border-slate-700">
              {bolsillosReparto.map((b) => (
                <div key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span
                    className="h-6 w-6 shrink-0 rounded-full"
                    style={{ backgroundColor: b.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                      {b.nombre}
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">{b.porcentaje}%</p>
                  </div>
                  <div className="text-right">
                    <div className="flex items-center gap-1">
                      <span className="text-slate-400 dark:text-slate-500">$</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={reparto[b.id] ?? ''}
                        onChange={(e) => cambiarReparto(b.id, e.target.value)}
                        className="w-28 rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1.5 text-right text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
                      />
                    </div>
                    {interpretarMonto(reparto[b.id] ?? '').estado === 'invalido' ? (
                      <p className="mt-0.5 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                        No se entiende
                      </p>
                    ) : (
                      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                        {formatCOP(parseMontoInput(reparto[b.id] ?? ''))}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div
              className={[
                'flex justify-between rounded-lg px-3 py-2 text-sm',
                diferenciaReparto === 0
                  ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                  : 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400',
              ].join(' ')}
            >
              <span>Suma del reparto</span>
              <span className="font-semibold">
                {formatCOP(sumaReparto)}
                {diferenciaReparto !== 0 &&
                  ` (faltan ${formatCOP(diferenciaReparto)})`}
              </span>
            </div>
          </div>
        ) : (
          <Campo label="Bolsillo destino">
            <select
              value={bolsilloCompletoId}
              onChange={(e) => setBolsilloCompletoId(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
            >
              {bolsillos.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nombre}
                </option>
              ))}
            </select>
            {montoNum > 0 && bolsilloCompletoId && (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Entrarán {formatCOP(montoNum)} a{' '}
                <strong>
                  {bolsillos.find((b) => b.id === bolsilloCompletoId)?.nombre}
                </strong>
                .
              </p>
            )}
          </Campo>
        )}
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
          {guardando ? 'Guardando…' : 'Confirmar ingreso'}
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

function BotonToggle({
  activo,
  onClick,
  children,
}: {
  activo: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'rounded-md px-3 py-2 text-xs font-medium transition-colors',
        activo
          ? 'bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 shadow-sm'
          : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
