import { useMemo, useState } from 'react'
import { useFinanzas } from '@/lib/FinanzasContext'
import { guardarHistorialCiclo, upsertConfig } from '@/lib/sheets'
import {
  agregarRegimen,
  cicloActual,
  leerConfigPeriodo,
  proximoPagoEstimado,
  regimenEn,
  serializarHistorial,
  type FrecuenciaPago,
  type Regimen,
} from '@/lib/ciclo'
import { formatFecha, hoyLocal } from '@/lib/format'
import { Alerta, Ayuda, Campo, alTeclearRadios, inputCls } from '@/components/ui'
import { AYUDA_CICLO, AYUDA_DIAS_MARGEN } from '@/lib/textos'
import type { ConfigRow } from '@/types/sheets'

const OPCIONES: { value: FrecuenciaPago; titulo: string; ayuda: string }[] = [
  { value: 'quincenal', titulo: 'Quincenal', ayuda: 'Te pagan dos veces al mes.' },
  { value: 'mensual', titulo: 'Mensual', ayuda: 'Te pagan una vez al mes.' },
  { value: 'semanal', titulo: 'Semanal', ayuda: 'Te pagan cada semana.' },
  {
    value: 'libre',
    titulo: 'Independiente / ingresos variables',
    ayuda: 'Recibes dinero cualquier día; el ciclo es el mes calendario.',
  },
]

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

function fechaLarga(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

export default function FrecuenciaPagoConfig({
  onboarding = false,
  onGuardado,
}: {
  /** Primera configuración: guarda también `ciclo_confirmado` y oculta extras. */
  onboarding?: boolean
  onGuardado?: () => void
}) {
  const { config, historialCiclo, movimientos, categorias, refrescar, configValor } =
    useFinanzas()
  const repartoActual = configValor('reparto_defecto') === 'completo' ? 'completo' : 'reparto'
  const [repartoDefecto, setRepartoDefecto] = useState<'reparto' | 'completo'>(repartoActual)
  const actual = useMemo(() => leerConfigPeriodo(config), [config])

  const [frecuencia, setFrecuencia] = useState<FrecuenciaPago>(actual.frecuencia)
  // Día de pago como texto: mensual = día del mes, semanal = día de la semana (0–6).
  const [diaPago, setDiaPago] = useState<string>(
    actual.diaPago !== null ? String(actual.diaPago) : '',
  )
  // Tolerancia (días) para pagos divididos o atrasados; '' = automática.
  // Entrada del historial vigente hoy (la última con desde <= hoy; o la primera).
  const hoyStr = hoyLocal()
  const entradaVigente: Regimen | undefined =
    [...historialCiclo].reverse().find((e) => e.desde <= hoyStr) ?? historialCiclo[0]
  const ventanaActual =
    entradaVigente !== undefined
      ? entradaVigente.ventana_pago_dias !== null
        ? String(entradaVigente.ventana_pago_dias)
        : ''
      : (config.find((c) => c.clave === 'ventana_pago_dias')?.valor?.trim() ?? '')
  const [ventana, setVentana] = useState(ventanaActual)
  const ventanaNum = Number(ventana)
  const ventanaValida =
    ventana.trim() === '' || (Number.isInteger(ventanaNum) && ventanaNum >= 0 && ventanaNum <= 30)
  const autonomiaActual = configValor('mostrar_autonomia') === 'true'
  const [mostrarAutonomia, setMostrarAutonomia] = useState(autonomiaActual)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  function elegir(f: FrecuenciaPago) {
    setFrecuencia(f)
    // El día de pago de un modo no sirve en otro: se reinicia al cambiar.
    setDiaPago(f === 'mensual' ? '1' : f === 'semanal' ? '1' : '')
    setOkMsg(null)
  }

  const diaNum = Number(diaPago)
  const diaValido =
    frecuencia === 'mensual'
      ? Number.isInteger(diaNum) && diaNum >= 1 && diaNum <= 31
      : frecuencia === 'semanal'
        ? Number.isInteger(diaNum) && diaNum >= 0 && diaNum <= 6
        : true

  const cambioFrecuencia = frecuencia !== actual.frecuencia

  // Historial resultante de guardar (misma lógica para la vista previa y el guardado):
  // - primera configuración: régimen base desde el inicio;
  // - cambio de frecuencia: régimen nuevo DESDE HOY (el pasado no se toca);
  // - mismo régimen con otro día/tolerancia: se ajusta el régimen vigente.
  function construirHistorial(): Regimen[] {
    const vigente = regimenEn(config, hoyStr)
    const desdeEntrada = onboarding
      ? '1900-01-01'
      : cambioFrecuencia
        ? hoyStr
        : (vigente.desde ?? historialCiclo[0]?.desde ?? '1900-01-01')
    const entrada: Regimen = {
      desde: desdeEntrada,
      ciclo: frecuencia,
      dia_pago:
        (frecuencia === 'mensual' || frecuencia === 'semanal') && diaPago !== ''
          ? Number(diaPago)
          : null,
      ventana_pago_dias: !onboarding && ventana.trim() !== '' ? Number(ventana) : null,
      nota: cambioFrecuencia ? '' : (entradaVigente?.nota ?? ''),
    }
    return agregarRegimen(historialCiclo, entrada, config)
  }

  // Config "borrador" para la vista previa (sin escribir nada todavía).
  const configBorrador = useMemo<ConfigRow[]>(
    () => {
      if (!diaValido || !ventanaValida) return config
      const resto = config.filter(
        (c) => c.clave !== 'historial_ciclo' && !(cambioFrecuencia && c.clave === 'dias_ciclo'),
      )
      return [
        ...resto,
        { clave: 'historial_ciclo', valor: serializarHistorial(construirHistorial()) },
      ]
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config, historialCiclo, frecuencia, diaPago, ventana, diaValido, ventanaValida],
  )

  const hoy = new Date()
  const cicloPrevio = cicloActual(movimientos, hoy, categorias, configBorrador)
  const proximo = proximoPagoEstimado(movimientos, hoy, categorias, configBorrador)

  const sinCambios =
    !onboarding &&
    repartoDefecto === repartoActual &&
    ventana.trim() === ventanaActual &&
    mostrarAutonomia === autonomiaActual &&
    frecuencia === actual.frecuencia &&
    (frecuencia === 'quincenal' || frecuencia === 'libre'
      ? true
      : diaPago === String(actual.diaPago ?? ''))

  async function guardar() {
    if (!diaValido || !ventanaValida || guardando) return
    setGuardando(true)
    setError(null)
    setOkMsg(null)
    try {
      // El régimen se guarda siempre por el historial (que manda sobre las claves
      // antiguas y deja `ciclo`/`dia_pago`/`ventana_pago_dias` como espejo).
      const regimenCambio =
        onboarding ||
        cambioFrecuencia ||
        diaPago !== String(actual.diaPago ?? '') ||
        ventana.trim() !== ventanaActual
      if (regimenCambio) await guardarHistorialCiclo(construirHistorial())
      if (!onboarding && repartoDefecto !== repartoActual) {
        await upsertConfig('reparto_defecto', repartoDefecto)
      }
      if (!onboarding && mostrarAutonomia !== autonomiaActual) {
        await upsertConfig('mostrar_autonomia', mostrarAutonomia ? 'true' : 'false')
      }
      if (onboarding) await upsertConfig('ciclo_confirmado', 'true')
      await refrescar()
      setOkMsg('Frecuencia de pago guardada.')
      onGuardado?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Frecuencia de pago" className="grid gap-2 sm:grid-cols-2" tabIndex={-1} onKeyDown={alTeclearRadios}>
        {OPCIONES.map((o, i) => {
          const activo = frecuencia === o.value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={activo}
              tabIndex={activo || (!frecuencia && i === 0) ? 0 : -1}
              onClick={() => elegir(o.value)}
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

      {frecuencia === 'mensual' && (
        <Campo label="Día de pago (1–31)">
          <input
            type="number"
            min={1}
            max={31}
            value={diaPago}
            onChange={(e) => setDiaPago(e.target.value)}
            className={inputCls}
          />
          <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">
            Si el mes no tiene ese día, se usa el último día del mes.
          </span>
        </Campo>
      )}
      {frecuencia === 'semanal' && (
        <Campo label="Día de pago">
          <select value={diaPago} onChange={(e) => setDiaPago(e.target.value)} className={inputCls}>
            {DIAS_SEMANA.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
        </Campo>
      )}

      <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-700/50 dark:text-slate-300">
        {diaValido ? (
          <>
            <p>
              Tu ciclo actual: <strong>{cicloPrevio.etiqueta}</strong> (
              {formatFecha(cicloPrevio.inicio)} – {formatFecha(cicloPrevio.fin)})
            </p>
            {proximo && (
              <p className="mt-0.5">
                Próximo pago estimado: <strong>{fechaLarga(proximo)}</strong>
              </p>
            )}
          </>
        ) : (
          <p>Ingresa un día de pago válido.</p>
        )}
      </div>

      {!onboarding && (
        <Campo label="Cómo registrar ingresos por defecto">
          <select
            value={repartoDefecto}
            onChange={(e) => setRepartoDefecto(e.target.value as 'reparto' | 'completo')}
            className={inputCls}
          >
            <option value="reparto">Repartir automático por %</option>
            <option value="completo">Entra completo a un bolsillo</option>
          </select>
          <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">
            Es el modo con el que arranca el formulario de ingresos.
          </span>
        </Campo>
      )}

      {!onboarding && (
        <details className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
          <summary className="cursor-pointer text-sm font-medium text-slate-700 dark:text-slate-300">
            Opciones avanzadas
          </summary>
          <div className="mt-3 space-y-4">
            <label className="flex cursor-pointer items-start gap-3 min-h-[44px] sm:min-h-0">
              <input
                type="checkbox"
                checked={mostrarAutonomia}
                onChange={(e) => setMostrarAutonomia(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-600 dark:text-brand-400"
              />
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Mostrar siempre «¿Cuánto me alcanza?» en el inicio
                <span className="block text-xs text-slate-400 dark:text-slate-500">
                  Se muestra sola si tus ingresos son variables o tu pago se retrasa
                  mucho.
                </span>
              </span>
            </label>
            <Campo label="Días de margen para pagos divididos o atrasados">
              <input
                type="number"
                min={0}
                max={30}
                value={ventana}
                onChange={(e) => setVentana(e.target.value)}
                placeholder="Automático"
                className={inputCls}
              />
              <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">
                Vacío = automático (quincenal 5, mensual 7, semanal 2). Los pagos
                principales registrados dentro de este margen cuentan como un solo
                pago, y un pago que tarda menos que esto se considera "dentro
                del margen" y no atrasado.{' '}
                <Ayuda texto={AYUDA_DIAS_MARGEN} etiqueta="¿Qué son los días de margen?" />
                <Ayuda texto={AYUDA_CICLO} etiqueta="¿Qué es un ciclo?" />
              </span>
              {!ventanaValida && (
                <span className="mt-1 block text-xs text-red-600 dark:text-red-400">
                  Ingresa un número entero entre 0 y 30.
                </span>
              )}
            </Campo>
          </div>
        </details>
      )}

      {/* En el asistente de primer uso no hay historial que conservar ni existe la
          sección «Cambió mi situación laboral»: este texto solo aplica en Configuración. */}
      {!onboarding && (
        <p className="text-xs text-slate-400 dark:text-slate-500">
          Guardar aquí cambia tu frecuencia desde hoy; lo anterior se conserva tal cual.
          Para un cambio con otra fecha (nuevo trabajo, quedarte sin ingreso fijo) usa
          «Cambió mi situación laboral», arriba.
        </p>
      )}

      {error && <Alerta>{error}</Alerta>}
      {okMsg && (
        <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-900/30 dark:text-green-400">
          {okMsg}
        </p>
      )}

      <button
        type="button"
        onClick={guardar}
        disabled={!diaValido || !ventanaValida || guardando || sinCambios}
        className="rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
      >
        {guardando ? 'Guardando…' : onboarding ? 'Continuar' : 'Guardar'}
      </button>
    </div>
  )
}
