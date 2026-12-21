import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { HOJAS_DEL_STORE, leerHojas } from './sheets'
import { aISO } from './ciclo'
import { leerSinCambiosLocales, unaALaVez } from './refresco'
import {
  estadoDeuda,
  montoPendienteDeuda,
  totalPorPagar,
  type EstadoDeudaCalc,
} from './deudas'
import {
  aporteSugerido,
  calcularSaldosDesde,
  cuadreDesde,
  disponibleRealPorBolsillo,
  estadoGastoFijo,
  estadoMeta,
  estadoPrestamo,
  montoPendiente,
  progresoMeta,
  reservasPorBolsillo,
  resultadoInversion,
  resultadoNeto,
  sumarSaldos,
  totalInvertido,
  totalPorCobrar,
  totalRetornado,
  cicloActual,
  etiquetasPeriodo,
  leerConfigPeriodo,
  leerHistorial,
  type AporteSugerido,
  type Ciclo,
  type Regimen,
  type EtiquetasPeriodo,
  type FrecuenciaPago,
  type Cuadre,
  type EstadoGastoFijo,
  type EstadoMetaCalc,
  type EstadoPrestamoCalc,
  type MapaSaldos,
  type ProgresoMeta,
  type SaldosCalculados,
} from './calculos'
import type {
  BolsilloRow,
  CategoriaRow,
  ConfigRow,
  CuentaRow,
  GastoFijoRow,
  MetaRow,
  MovimientoRow,
  PrestamoRow,
  DeudaRow,
  InversionRow,
} from '@/types/sheets'

/** Un gasto fijo junto con su estado calculado (para la lista de próximos pagos). */
export interface ProximoPago extends EstadoGastoFijo {
  gasto: GastoFijoRow
}

/** Una meta con sus campos calculados. */
export interface MetaCalculada {
  meta: MetaRow
  /** Bolsillo (tipo meta) asociado, si existe. */
  bolsillo?: BolsilloRow
  progreso: ProgresoMeta
  aporte: AporteSugerido
  estado: EstadoMetaCalc
}

/** Un préstamo con sus campos calculados. */
export interface PrestamoCalculado {
  prestamo: PrestamoRow
  /** Monto que aún falta por cobrar. */
  pendiente: number
  estado: EstadoPrestamoCalc
}

/** Una deuda (dinero que yo debo) con sus campos calculados. */
export interface DeudaCalculada {
  deuda: DeudaRow
  /** Monto que aún falta por pagar. */
  pendiente: number
  estado: EstadoDeudaCalc
}

/** Una inversión con su resultado calculado. */
export interface InversionCalculada {
  inversion: InversionRow
  /** Resultado neto (retornado − invertido). */
  resultado: number
}

interface FinanzasCtx {
  bolsillos: BolsilloRow[]
  cuentas: CuentaRow[]
  categorias: CategoriaRow[]
  movimientos: MovimientoRow[]
  gastosFijos: GastoFijoRow[]
  metas: MetaCalculada[]
  prestamos: PrestamoCalculado[]
  /** Total por cobrar (suma de lo pendiente de préstamos no pagados). */
  totalPorCobrar: number
  /** Deudas (dinero que yo debo) con pendiente y estado calculados. */
  deudas: DeudaCalculada[]
  /** Total por pagar (suma de lo pendiente de deudas no pagadas). */
  totalPorPagar: number
  inversiones: InversionCalculada[]
  /** Total invertido en inversiones activas. */
  totalInvertido: number
  /** Total retornado de todas las inversiones. */
  totalRetornado: number
  /** Resultado neto global (retornado − invertido de todas). */
  resultadoNeto: number
  config: ConfigRow[]
  /** Historial fechado de regímenes de pago (vacío = solo claves antiguas). */
  historialCiclo: Regimen[]
  /** Frecuencia de pago configurada (Config `ciclo`; 'quincenal' por defecto). */
  frecuenciaPago: FrecuenciaPago
  /** Textos de UI del periodo (quincena / mes / semana). */
  etiquetas: EtiquetasPeriodo
  /** Ciclo de pago actual. */
  ciclo: Ciclo
  /** Saldos calculados (bolsillos y cuentas). */
  saldos: SaldosCalculados
  cuadre: Cuadre
  /** Patrimonio líquido total (suma de cuentas). */
  total: number
  /** Monto reservado por bolsillo para gastos fijos próximos (solo vista). */
  reservas: MapaSaldos
  /** Disponible real por bolsillo = saldo − reservado. */
  disponibleReal: MapaSaldos
  /** Gastos fijos activos con su estado, ordenados por fecha de próximo pago. */
  proximosPagos: ProximoPago[]
  /** Devuelve el bolsillo asociado a una meta (o undefined). */
  bolsilloDeMeta: (meta: MetaRow) => BolsilloRow | undefined
  cargando: boolean
  error: string | null
  /** Fecha de hoy (local); cambia a medianoche y al volver a la pestaña. */
  hoy: Date
  /**
   * Vuelve a leer todas las hojas (UNA petición). Con `enSegundoPlano` no
   * muestra la carga a pantalla completa ni reemplaza la pantalla con un error.
   */
  refrescar: (opciones?: { enSegundoPlano?: boolean }) => Promise<void>
  /**
   * Parches locales del store, SOLO después de que la escritura en la hoja
   * terminó bien. Luego conviene `refrescar({ enSegundoPlano: true })`.
   */
  agregarMovimientosLocal: (filas: MovimientoRow[]) => void
  quitarMovimientosLocal: (ids: string[]) => void
  reemplazarMovimientoLocal: (fila: MovimientoRow) => void
  /** Nombre de un bolsillo/cuenta/categoría por su id (o '' si no existe). */
  nombreDe: (id: string) => string
  /** Valor de una clave de Config (o '' si no existe). */
  configValor: (clave: string) => string
}

const FinanzasContext = createContext<FinanzasCtx | null>(null)

export function FinanzasProvider({ children }: { children: ReactNode }) {
  const [bolsillos, setBolsillos] = useState<BolsilloRow[]>([])
  const [cuentas, setCuentas] = useState<CuentaRow[]>([])
  const [categorias, setCategorias] = useState<CategoriaRow[]>([])
  const [movimientos, setMovimientos] = useState<MovimientoRow[]>([])
  const [gastosFijos, setGastosFijos] = useState<GastoFijoRow[]>([])
  const [metasRows, setMetasRows] = useState<MetaRow[]>([])
  const [prestamosRows, setPrestamosRows] = useState<PrestamoRow[]>([])
  const [deudasRows, setDeudasRows] = useState<DeudaRow[]>([])
  const [inversionesRows, setInversionesRows] = useState<InversionRow[]>([])
  const [config, setConfig] = useState<ConfigRow[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const primeraCarga = useRef(true)

  // --- Refresco: una sola petición, de a uno a la vez ------------------------
  //
  // Si se pide un refresco mientras otro está en curso, se encadena UNO más al
  // terminar (los pedidos intermedios se unen a ese). Si mientras tanto hubo un
  // parche local, el resultado viejo se descarta y se relee: podría no incluir
  // la escritura recién hecha y "deshacer" en pantalla lo que el usuario guardó.
  const versionLocal = useRef(0)
  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])

  const leerYAplicar = useCallback(async (enSegundoPlano: boolean) => {
    if (primeraCarga.current && !enSegundoPlano) setCargando(true)
    if (!enSegundoPlano) setError(null)
    try {
      const d = await leerSinCambiosLocales(
        () => leerHojas(HOJAS_DEL_STORE),
        () => versionLocal.current,
      )
      if (!d || !montado.current) return
      setBolsillos(d.Bolsillos)
      setCuentas(d.Cuentas)
      setCategorias(d.Categorias)
      setMovimientos(d.Movimientos)
      setGastosFijos(d.GastosFijos)
      setMetasRows(d.Metas)
      setPrestamosRows(d.Prestamos)
      setDeudasRows(d.Deudas)
      setInversionesRows(d.Inversiones)
      setConfig(d.Config)
      setError(null)
    } catch (e) {
      const mensaje = e instanceof Error ? e.message : 'No se pudieron cargar los datos.'
      // En segundo plano no se tapa la pantalla: los datos locales ya incluyen
      // la escritura que se hizo; solo se avisa en consola.
      if (enSegundoPlano && !primeraCarga.current) {
        console.warn('[Mis Finanzas] Refresco en segundo plano:', mensaje)
      } else if (montado.current) {
        setError(mensaje)
      }
    } finally {
      if (montado.current) setCargando(false)
      primeraCarga.current = false
    }
  }, [])

  const lanzarRefresco = useMemo(() => unaALaVez(leerYAplicar), [leerYAplicar])
  const refrescar = useCallback(
    (opciones: { enSegundoPlano?: boolean } = {}) =>
      lanzarRefresco(Boolean(opciones.enSegundoPlano)),
    [lanzarRefresco],
  )

  useEffect(() => {
    void refrescar()
  }, [refrescar])

  // --- Parches locales (después de una escritura exitosa) ---------------------
  const agregarMovimientosLocal = useCallback((filas: MovimientoRow[]) => {
    versionLocal.current++
    setMovimientos((prev) => [...prev, ...filas])
  }, [])
  const quitarMovimientosLocal = useCallback((ids: string[]) => {
    versionLocal.current++
    const fuera = new Set(ids)
    setMovimientos((prev) => prev.filter((m) => !fuera.has(m.id)))
  }, [])
  const reemplazarMovimientoLocal = useCallback((fila: MovimientoRow) => {
    versionLocal.current++
    setMovimientos((prev) => prev.map((m) => (m.id === fila.id ? fila : m)))
  }, [])

  // --- "Hoy" vivo: cambia a medianoche y al volver a la pestaña ---------------
  const [hoyISO, setHoyISO] = useState(() => aISO(new Date()))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const actualizar = () => setHoyISO(aISO(new Date()))
    const programar = () => {
      clearTimeout(timer)
      const ahora = new Date()
      const manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1)
      // +1 s de margen; los temporizadores se congelan en segundo plano, de ahí
      // también el visibilitychange.
      timer = setTimeout(() => {
        actualizar()
        programar()
      }, manana.getTime() - ahora.getTime() + 1000)
    }
    const alVolver = () => {
      if (document.visibilityState === 'visible') {
        actualizar()
        programar()
      }
    }
    programar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [])
  // Un Date nuevo solo cuando cambia el día (los useMemo dependen de él).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hoy = useMemo(() => new Date(), [hoyISO])

  const saldos = useMemo(
    () => calcularSaldosDesde(bolsillos, cuentas, movimientos),
    [bolsillos, cuentas, movimientos],
  )
  const cuadre = useMemo(() => cuadreDesde(saldos), [saldos])
  const total = useMemo(() => sumarSaldos(saldos.cuentas), [saldos])

  const reservas = useMemo(
    () =>
      reservasPorBolsillo(gastosFijos, hoy, movimientos, categorias, config),
    [gastosFijos, hoy, movimientos, categorias, config],
  )
  const disponibleReal = useMemo(
    () => disponibleRealPorBolsillo(saldos.bolsillos, reservas),
    [saldos, reservas],
  )
  const proximosPagos = useMemo<ProximoPago[]>(() => {
    return gastosFijos
      .filter((g) => g.activo)
      .map((gasto) => ({ gasto, ...estadoGastoFijo(gasto, hoy) }))
      .sort((a, b) => (a.proximoPago < b.proximoPago ? -1 : 1))
  }, [gastosFijos, hoy])

  const bolsilloPorId = useMemo(() => {
    const mapa = new Map<string, BolsilloRow>()
    for (const b of bolsillos) mapa.set(b.id, b)
    return mapa
  }, [bolsillos])

  const metas = useMemo<MetaCalculada[]>(() => {
    return metasRows.map((meta) => ({
      meta,
      bolsillo: bolsilloPorId.get(meta.bolsillo_id),
      progreso: progresoMeta(meta, saldos),
      aporte: aporteSugerido(meta, saldos, hoy, config),
      estado: estadoMeta(meta, saldos, hoy),
    }))
  }, [metasRows, saldos, bolsilloPorId, config, hoy])

  const prestamos = useMemo<PrestamoCalculado[]>(() => {
    return prestamosRows.map((prestamo) => ({
      prestamo,
      pendiente: montoPendiente(prestamo),
      estado: estadoPrestamo(prestamo, hoy),
    }))
  }, [prestamosRows, hoy])

  const totalCobrar = useMemo(
    () => totalPorCobrar(prestamosRows),
    [prestamosRows],
  )

  const deudas = useMemo<DeudaCalculada[]>(() => {
    return deudasRows.map((deuda) => ({
      deuda,
      pendiente: montoPendienteDeuda(deuda),
      estado: estadoDeuda(deuda, hoy),
    }))
  }, [deudasRows, hoy])

  const totalDeudas = useMemo(() => totalPorPagar(deudasRows), [deudasRows])

  const inversiones = useMemo<InversionCalculada[]>(() => {
    return inversionesRows.map((inversion) => ({
      inversion,
      resultado: resultadoInversion(inversion),
    }))
  }, [inversionesRows])

  const invTotalInvertido = useMemo(
    () => totalInvertido(inversionesRows),
    [inversionesRows],
  )
  const invTotalRetornado = useMemo(
    () => totalRetornado(inversionesRows),
    [inversionesRows],
  )
  const invResultadoNeto = useMemo(
    () => resultadoNeto(inversionesRows),
    [inversionesRows],
  )

  const nombrePorId = useMemo(() => {
    const mapa: Record<string, string> = {}
    for (const b of bolsillos) mapa[b.id] = b.nombre
    for (const c of cuentas) mapa[c.id] = c.nombre
    for (const c of categorias) mapa[c.id] = c.nombre
    return mapa
  }, [bolsillos, cuentas, categorias])

  const configMapa = useMemo(() => {
    const mapa: Record<string, string> = {}
    for (const c of config) mapa[c.clave] = c.valor
    return mapa
  }, [config])

  const historialCiclo = useMemo(() => leerHistorial(config), [config])
  // Régimen vigente HOY (con historial, el de la fecha actual).
  const frecuenciaPago = useMemo(
    // hoyISO como dependencia: el régimen vigente puede cambiar al cambiar el día.
    () => leerConfigPeriodo(config).frecuencia,
    [config, hoyISO],
  )
  const etiquetas = useMemo(() => etiquetasPeriodo(frecuenciaPago), [frecuenciaPago])
  const ciclo = useMemo(
    () => cicloActual(movimientos, hoy, categorias, config),
    [movimientos, hoy, categorias, config],
  )

  const bolsilloDeMeta = useCallback(
    (meta: MetaRow) => bolsilloPorId.get(meta.bolsillo_id),
    [bolsilloPorId],
  )
  const nombreDe = useCallback((id: string) => nombrePorId[id] ?? '', [nombrePorId])
  const configValor = useCallback((clave: string) => configMapa[clave] ?? '', [configMapa])

  // Valor memoizado: los consumidores solo se re-renderizan cuando algo cambia.
  const valor = useMemo<FinanzasCtx>(
    () => ({
      bolsillos,
      cuentas,
      categorias,
      movimientos,
      gastosFijos,
      metas,
      prestamos,
      deudas,
      totalPorPagar: totalDeudas,
      totalPorCobrar: totalCobrar,
      inversiones,
      totalInvertido: invTotalInvertido,
      totalRetornado: invTotalRetornado,
      resultadoNeto: invResultadoNeto,
      config,
      historialCiclo,
      frecuenciaPago,
      etiquetas,
      ciclo,
      saldos,
      cuadre,
      total,
      reservas,
      disponibleReal,
      proximosPagos,
      bolsilloDeMeta,
      cargando,
      error,
      hoy,
      refrescar,
      agregarMovimientosLocal,
      quitarMovimientosLocal,
      reemplazarMovimientoLocal,
      nombreDe,
      configValor,
    }),
    [
      bolsillos, cuentas, categorias, movimientos, gastosFijos, metas, prestamos, deudas,
      totalDeudas, totalCobrar, inversiones, invTotalInvertido, invTotalRetornado,
      invResultadoNeto, config, historialCiclo, frecuenciaPago, etiquetas, ciclo, saldos,
      cuadre, total, reservas, disponibleReal, proximosPagos, bolsilloDeMeta, cargando,
      error, hoy, refrescar, agregarMovimientosLocal, quitarMovimientosLocal,
      reemplazarMovimientoLocal, nombreDe, configValor,
    ],
  )

  return (
    <FinanzasContext.Provider value={valor}>
      {children}
    </FinanzasContext.Provider>
  )
}

export function useFinanzas(): FinanzasCtx {
  const ctx = useContext(FinanzasContext)
  if (!ctx) {
    throw new Error('useFinanzas debe usarse dentro de <FinanzasProvider>.')
  }
  return ctx
}
