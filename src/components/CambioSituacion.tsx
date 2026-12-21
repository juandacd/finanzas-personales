import { useMemo, useState } from 'react'
import { useFinanzas } from '@/lib/FinanzasContext'
import { guardarHistorialCiclo } from '@/lib/sheets'
import {
  agregarRegimen,
  etiquetasPeriodo,
  leerConfigPeriodo,
  quitarRegimen,
  regimenEn,
  type FrecuenciaPago,
  type Regimen,
} from '@/lib/ciclo'
import { formatFecha, hoyLocal } from '@/lib/format'
import { Acciones, Alerta, Campo, Modal, alTeclearRadios, inputCls } from '@/components/ui'

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const NOMBRE_FRECUENCIA: Record<FrecuenciaPago, string> = {
  quincenal: 'Quincenal',
  mensual: 'Mensual',
  semanal: 'Semanal',
  libre: 'Independiente / variable',
}
const FECHA_BASE = '1900-01-01'

type Escenario = 'trabajo' | 'sin_fijo' | 'independiente'

const ESCENARIOS: { value: Escenario; titulo: string; ayuda: string }[] = [
  { value: 'trabajo', titulo: 'Empecé en un nuevo trabajo', ayuda: 'Cambia cada cuánto te pagan.' },
  { value: 'sin_fijo', titulo: 'Ya no tengo un ingreso fijo', ayuda: 'Pasas a ingresos variables.' },
  {
    value: 'independiente',
    titulo: 'Ahora soy independiente / ingresos variables',
    ayuda: 'Cobras cuando surge el trabajo.',
  },
]

function fechaCorta(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
    .toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })
    .replace(/\./g, '')
}

/** "Desde 01 ene 2025 · Quincenal · nota" */
function lineaHistorial(r: Regimen, esBase: boolean): string {
  const desde = esBase && r.desde === FECHA_BASE ? 'Desde el inicio' : `Desde ${fechaCorta(r.desde)}`
  const partes = [desde, NOMBRE_FRECUENCIA[r.ciclo]]
  if (r.dia_pago !== null) {
    partes.push(r.ciclo === 'semanal' ? DIAS_SEMANA[r.dia_pago] : `día ${r.dia_pago}`)
  }
  if (r.nota.trim()) partes.push(r.nota.trim())
  return partes.join(' · ')
}

/** Campos de frecuencia + día de pago, compartidos por el asistente y la edición. */
function CamposRegimen({
  frecuencia,
  setFrecuencia,
  diaPago,
  setDiaPago,
  conLibre,
}: {
  frecuencia: FrecuenciaPago
  setFrecuencia: (f: FrecuenciaPago) => void
  diaPago: string
  setDiaPago: (d: string) => void
  conLibre: boolean
}) {
  const opciones: FrecuenciaPago[] = conLibre
    ? ['quincenal', 'mensual', 'semanal', 'libre']
    : ['quincenal', 'mensual', 'semanal']
  return (
    <>
      <Campo label="¿Cada cuánto te pagan?">
        <select
          value={frecuencia}
          onChange={(e) => {
            const f = e.target.value as FrecuenciaPago
            setFrecuencia(f)
            setDiaPago(f === 'mensual' || f === 'semanal' ? '1' : '')
          }}
          className={inputCls}
        >
          {opciones.map((f) => (
            <option key={f} value={f}>
              {NOMBRE_FRECUENCIA[f]}
            </option>
          ))}
        </select>
      </Campo>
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
    </>
  )
}

function diaPagoValido(f: FrecuenciaPago, dia: string): boolean {
  const n = Number(dia)
  if (f === 'mensual') return Number.isInteger(n) && n >= 1 && n <= 31
  if (f === 'semanal') return Number.isInteger(n) && n >= 0 && n <= 6
  return true
}

function diaPagoNum(f: FrecuenciaPago, dia: string): number | null {
  return (f === 'mensual' || f === 'semanal') && dia !== '' ? Number(dia) : null
}

export default function CambioSituacion() {
  const { config, historialCiclo, refrescar } = useFinanzas()

  const [escenario, setEscenario] = useState<Escenario | null>(null)
  const [frecuencia, setFrecuencia] = useState<FrecuenciaPago>('mensual')
  const [diaPago, setDiaPago] = useState('1')
  const [desde, setDesde] = useState(hoyLocal())
  const [nota, setNota] = useState('')

  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  const [aEliminar, setAEliminar] = useState<Regimen | null>(null)
  const [aEditar, setAEditar] = useState<Regimen | null>(null)

  // Lista a mostrar: el historial, o la entrada base sintetizada con las claves antiguas.
  const lista = useMemo<Regimen[]>(() => {
    if (historialCiclo.length > 0) return historialCiclo
    const l = leerConfigPeriodo(config)
    return [
      {
        desde: FECHA_BASE,
        ciclo: l.frecuencia,
        dia_pago: l.diaPago,
        ventana_pago_dias: null,
        nota: '',
      },
    ]
  }, [historialCiclo, config])

  const frecuenciaEfectiva: FrecuenciaPago = escenario === 'trabajo' ? frecuencia : 'libre'
  const puedeGuardar =
    escenario !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(desde) &&
    diaPagoValido(frecuenciaEfectiva, diaPago) &&
    !guardando

  function elegirEscenario(e: Escenario) {
    setEscenario(e)
    setOkMsg(null)
    setError(null)
  }

  async function persistir(nuevo: Regimen[]) {
    await guardarHistorialCiclo(nuevo)
    await refrescar()
  }

  async function guardar() {
    if (!puedeGuardar) return
    setGuardando(true)
    setError(null)
    setOkMsg(null)
    try {
      const entrada: Regimen = {
        desde,
        ciclo: frecuenciaEfectiva,
        dia_pago: diaPagoNum(frecuenciaEfectiva, diaPago),
        ventana_pago_dias: null,
        nota: nota.trim(),
      }
      await persistir(agregarRegimen(historialCiclo, entrada, config))
      const futuro = desde > hoyLocal()
      const que =
        frecuenciaEfectiva === 'libre'
          ? 'tus ciclos pasan a ser meses de calendario'
          : `tus ciclos pasan a ser ${etiquetasPeriodo(frecuenciaEfectiva).plural}`
      setOkMsg(
        `Listo: desde el ${fechaCorta(desde)}${futuro ? ' (entrará en vigor ese día)' : ''} ${que}; ` +
          'todo lo anterior se queda como estaba.',
      )
      setEscenario(null)
      setNota('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  async function eliminar() {
    if (!aEliminar) return
    setGuardando(true)
    setError(null)
    try {
      await persistir(quitarRegimen(historialCiclo, aEliminar.desde))
      setAEliminar(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar.')
    } finally {
      setGuardando(false)
    }
  }

  const hoyStr = hoyLocal()
  const vigenteDesde = historialCiclo.length > 0 ? regimenEn(config, hoyStr).desde : null

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Qué cambió" className="grid gap-2 sm:grid-cols-3" tabIndex={-1} onKeyDown={alTeclearRadios}>
        {ESCENARIOS.map((o, i) => {
          const activo = escenario === o.value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={activo}
              tabIndex={activo || (!escenario && i === 0) ? 0 : -1}
              onClick={() => elegirEscenario(o.value)}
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

      {escenario !== null && (
        <div className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          {escenario === 'trabajo' && (
            <CamposRegimen
              frecuencia={frecuencia}
              setFrecuencia={setFrecuencia}
              diaPago={diaPago}
              setDiaPago={setDiaPago}
              conLibre={false}
            />
          )}
          <Campo label="¿Desde qué fecha?">
            <input
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              className={inputCls}
            />
            <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">
              Puede ser una fecha futura: el cambio entra en vigor ese día.
            </span>
          </Campo>
          <Campo label="Nota (opcional)">
            <input
              type="text"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Ej: Empresa X"
              className={inputCls}
            />
          </Campo>
          <button
            type="button"
            onClick={guardar}
            disabled={!puedeGuardar}
            className="rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
          >
            {guardando ? 'Guardando…' : 'Guardar cambio'}
          </button>
        </div>
      )}

      {error && <Alerta>{error}</Alerta>}
      {okMsg && (
        <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-900/30 dark:text-green-400">
          {okMsg}
        </p>
      )}

      <div>
        <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">Historial</p>
        <ul className="space-y-2">
          {lista.map((r, i) => {
            const esBase = i === 0
            const vigente = vigenteDesde === null ? esBase : r.desde === vigenteDesde
            const unica = lista.length === 1
            return (
              <li
                key={r.desde}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              >
                <span className="min-w-0 text-slate-800 dark:text-slate-200">
                  {lineaHistorial(r, esBase)}
                  {vigente && (
                    <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
                      Vigente
                    </span>
                  )}
                  {r.desde > hoyStr && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">
                      Próximamente
                    </span>
                  )}
                </span>
                <span className="flex gap-3 text-xs">
                  <button aria-label={`Editar cambio desde ${formatFecha(r.desde)}`}
                    type="button"
                    onClick={() => setAEditar(r)}
                    className="font-medium text-brand-600 hover:underline dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
                  >
                    Editar
                  </button>
                  {!unica && (
                    <button aria-label={`Eliminar cambio desde ${formatFecha(r.desde)}`}
                      type="button"
                      onClick={() => setAEliminar(r)}
                      className="font-medium text-red-600 hover:underline dark:text-red-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
                    >
                      Eliminar
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      {aEliminar && (
        <Modal titulo="Eliminar cambio">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            ¿Eliminar «{lineaHistorial(aEliminar, false)}»? Los ciclos de ese tramo se
            calcularán con la forma de pago anterior. No se borra ningún movimiento.
          </p>
          <Acciones
            onCancelar={() => setAEliminar(null)}
            onConfirmar={eliminar}
            cargando={guardando}
            deshabilitado={guardando}
            textoConfirmar="Eliminar"
            peligro
          />
        </Modal>
      )}

      {aEditar && (
        <EditarRegimen
          regimen={aEditar}
          onCancelar={() => setAEditar(null)}
          onGuardar={async (r) => {
            setError(null)
            try {
              await persistir(agregarRegimen(historialCiclo, r, config))
              setAEditar(null)
            } catch (e) {
              setError(e instanceof Error ? e.message : 'No se pudo guardar.')
              setAEditar(null)
            }
          }}
        />
      )}
    </div>
  )
}

function EditarRegimen({
  regimen,
  onCancelar,
  onGuardar,
}: {
  regimen: Regimen
  onCancelar: () => void
  onGuardar: (r: Regimen) => Promise<void>
}) {
  const [frecuencia, setFrecuencia] = useState<FrecuenciaPago>(regimen.ciclo)
  const [diaPago, setDiaPago] = useState(regimen.dia_pago !== null ? String(regimen.dia_pago) : '')
  const [nota, setNota] = useState(regimen.nota)
  const [guardando, setGuardando] = useState(false)

  return (
    <Modal titulo="Editar cambio">
      <div className="space-y-3">
        <CamposRegimen
          frecuencia={frecuencia}
          setFrecuencia={setFrecuencia}
          diaPago={diaPago}
          setDiaPago={setDiaPago}
          conLibre
        />
        <Campo label="Nota (opcional)">
          <input
            type="text"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            className={inputCls}
          />
        </Campo>
      </div>
      <Acciones
        onCancelar={onCancelar}
        onConfirmar={async () => {
          setGuardando(true)
          await onGuardar({
            ...regimen,
            ciclo: frecuencia,
            dia_pago: diaPagoNum(frecuencia, diaPago),
            nota: nota.trim(),
          })
        }}
        cargando={guardando}
        deshabilitado={guardando || !diaPagoValido(frecuencia, diaPago)}
        textoConfirmar="Guardar"
      />
    </Modal>
  )
}
