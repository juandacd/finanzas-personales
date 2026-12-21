import { TEXTO_COINCIDEN, textoNoCoinciden } from '@/lib/textos'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/lib/AuthContext'
import {
  appendRow,
  buscarFilaPorId,
  conectarSpreadsheetId,
  deleteRow,
  detalleError,
  generarId,
  leerHojas,
  obtenerAvisosCeldas,
  obtenerResumenHojas,
  type ResumenSpreadsheet,
} from '@/lib/sheets'
import { useFinanzas } from '@/lib/FinanzasContext'
import { calcularSaldosDesde, cuadreDesde, sumarSaldos, type Cuadre } from '@/lib/calculos'
import { formatCOP, hoyLocal } from '@/lib/format'
import type { MovimientoRow } from '@/types/sheets'

type EstadoPrueba =
  | { estado: 'inactivo' }
  | { estado: 'corriendo'; paso: string }
  | { estado: 'ok'; detalle: string }
  | { estado: 'error'; detalle: string }

export default function Diagnostico() {
  const { usuario } = useAuth()
  const { refrescar } = useFinanzas()

  const [resumen, setResumen] = useState<ResumenSpreadsheet | null>(null)
  const [cargando, setCargando] = useState(true)
  const [errorResumen, setErrorResumen] = useState<string | null>(null)
  const [prueba, setPrueba] = useState<EstadoPrueba>({ estado: 'inactivo' })

  const [cuadre, setCuadre] = useState<Cuadre | null>(null)
  const [total, setTotal] = useState<number | null>(null)
  const [errorSaldos, setErrorSaldos] = useState<string | null>(null)

  // Conectar hoja existente por id.
  const [idManual, setIdManual] = useState('')
  const [conectando, setConectando] = useState(false)
  const [conectarMsg, setConectarMsg] = useState<string | null>(null)
  const [conectarError, setConectarError] = useState<string | null>(null)

  async function conectar() {
    if (!usuario || !idManual.trim() || conectando) return
    setConectando(true)
    setConectarMsg(null)
    setConectarError(null)
    try {
      await conectarSpreadsheetId(usuario.id, idManual)
      await refrescar()
      cargarResumen()
      cargarSaldos()
      setConectarMsg('Hoja conectada. Ahora la app usa esa hoja en este dispositivo.')
      setIdManual('')
    } catch (e) {
      setConectarError(
        detalleError(e) || 'No se pudo conectar la hoja.',
      )
    } finally {
      setConectando(false)
    }
  }

  const cargarResumen = () => {
    setCargando(true)
    setErrorResumen(null)
    obtenerResumenHojas()
      .then(setResumen)
      .catch((e: unknown) =>
        setErrorResumen(
          detalleError(e) || 'No se pudo leer el spreadsheet.',
        ),
      )
      .finally(() => setCargando(false))
  }

  useEffect(cargarResumen, [])

  const cargarSaldos = () => {
    setErrorSaldos(null)
    // Una sola petición para las tres hojas.
    leerHojas(['Bolsillos', 'Cuentas', 'Movimientos'])
      .then((d) => {
        const saldos = calcularSaldosDesde(d.Bolsillos, d.Cuentas, d.Movimientos)
        setCuadre(cuadreDesde(saldos))
        setTotal(sumarSaldos(saldos.cuentas))
      })
      .catch((e: unknown) =>
        setErrorSaldos(
          detalleError(e) || 'No se pudieron calcular los saldos.',
        ),
      )
  }

  useEffect(cargarSaldos, [])

  async function probarEscritura() {
    const id = generarId()
    try {
      setPrueba({ estado: 'corriendo', paso: 'Escribiendo fila de prueba…' })
      const fila: MovimientoRow = {
        id,
        fecha: hoyLocal(),
        tipo: 'ajuste',
        monto: 0,
        bolsillo_id: '',
        bolsillo_destino_id: '',
        cuenta_id: '',
        cuenta_destino_id: '',
        categoria_id: '',
        descripcion: 'Fila de prueba (diagnóstico)',
        gasto_fijo_id: '',
        origen: 'diagnostico',
        conciliado: false,
        grupo_id: '',
        es_quincena: false,
      }
      await appendRow('Movimientos', fila)

      setPrueba({ estado: 'corriendo', paso: 'Verificando que se escribió…' })
      const filaNum = await buscarFilaPorId('Movimientos', id)
      if (filaNum === null) {
        throw new Error('La fila se agregó pero no se pudo encontrar de nuevo.')
      }

      setPrueba({ estado: 'corriendo', paso: 'Borrando fila de prueba…' })
      // Con el id esperado: si la fila se movió entretanto, no borra otra.
      await deleteRow('Movimientos', filaNum, id)

      const sigue = await buscarFilaPorId('Movimientos', id)
      if (sigue !== null) {
        throw new Error('La fila se borró pero sigue apareciendo.')
      }

      setPrueba({
        estado: 'ok',
        detalle: `Escritura y borrado correctos (fila ${filaNum}).`,
      })
      cargarResumen()
    } catch (e) {
      setPrueba({
        estado: 'error',
        detalle:
          detalleError(e) || 'Falló la prueba de escritura.',
      })
    }
  }

  const corriendo = prueba.estado === 'corriendo'

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Diagnóstico</h1>
        <p className="mt-2 text-slate-500 dark:text-slate-400">
          Verificación temporal de la conexión con Google (lectura y escritura).
        </p>
        <Link
          to="/configuracion"
          className="mt-2 inline-block text-sm text-brand-600 dark:text-brand-400 hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0"
        >
          ← Volver a Configuración
        </Link>
      </div>

      {/* Cuenta conectada */}
      <Tarjeta titulo="Cuenta de Google conectada">
        {usuario ? (
          <div className="flex items-center gap-3">
            {usuario.fotoUrl && (
              <img
                src={usuario.fotoUrl}
                alt=""
                className="h-9 w-9 rounded-full"
                referrerPolicy="no-referrer"
              />
            )}
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-100">{usuario.nombre}</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">{usuario.email}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">Sin sesión.</p>
        )}
      </Tarjeta>

      {/* Celdas numéricas ilegibles (de la última lectura) */}
      <Tarjeta titulo="Celdas que no se pudieron leer">
        <CeldasIlegibles />
      </Tarjeta>

      {/* Spreadsheet */}
      <Tarjeta titulo="Google Sheets detectado">
        {cargando && <Cargando texto="Leyendo spreadsheet…" />}
        {errorResumen && <Alerta>{errorResumen}</Alerta>}
        {resumen && (
          <div className="space-y-1 text-sm">
            <p>
              <span className="text-slate-500 dark:text-slate-400">Nombre:</span>{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {resumen.titulo}
              </span>
            </p>
            <p className="break-all">
              <span className="text-slate-500 dark:text-slate-400">ID:</span>{' '}
              <code className="rounded bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 text-xs">
                {resumen.spreadsheetId}
              </code>
            </p>
            <a
              href={resumen.url}
              target="_blank"
              rel="noreferrer"
              className="inline-block pt-1 text-brand-600 dark:text-brand-400 hover:underline"
            >
              Abrir en Google Sheets ↗
            </a>
          </div>
        )}
      </Tarjeta>

      {/* Conectar hoja existente por enlace o ID (A-02: acepta la URL completa) */}
      <Tarjeta titulo="Conectar otra hoja">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          ¿Ya tienes tu hoja en otro dispositivo, o quieres cambiar de hoja? Pega el enlace
          de la hoja en Google Sheets (https://docs.google.com/spreadsheets/d/…) o solo su ID.
          Solo funciona con hojas creadas por esta app con tu misma cuenta de Google. La hoja
          actual no se borra ni se modifica.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input aria-label="Enlace o ID de la hoja"
            type="text"
            value={idManual}
            onChange={(e) => setIdManual(e.target.value)}
            placeholder="Enlace o ID de la hoja"
            className="min-w-0 flex-1 rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-base sm:text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:bg-slate-700 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={conectar}
            disabled={!idManual.trim() || conectando}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
          >
            {conectando ? 'Conectando…' : 'Conectar'}
          </button>
        </div>
        {conectarMsg && (
          <p className="mt-2 rounded-lg bg-green-50 dark:bg-green-900/30 px-3 py-2 text-sm text-green-700 dark:text-green-400">
            {conectarMsg}
          </p>
        )}
        {conectarError && <div className="mt-2"><Alerta>{conectarError}</Alerta></div>}
      </Tarjeta>

      {/* Hojas */}
      <Tarjeta titulo="Hojas encontradas">
        {cargando && <Cargando texto="Contando filas…" />}
        {resumen && (
          <ul className="divide-y divide-slate-100 dark:divide-slate-700/50">
            {resumen.hojas.map((h) => (
              <li
                key={h.nombre}
                className="flex items-center justify-between py-2 text-sm"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200">{h.nombre}</span>
                <span className="text-slate-500 dark:text-slate-400">
                  {h.columnas} col · {h.filas}{' '}
                  {h.filas === 1 ? 'fila' : 'filas'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      {/* Saldos calculados (motor de saldos) */}
      <Tarjeta titulo="Saldos calculados">
        {errorSaldos && <Alerta>{errorSaldos}</Alerta>}
        {!errorSaldos && !cuadre && <Cargando texto="Calculando saldos…" />}
        {cuadre && total !== null && (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Total cuentas</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {formatCOP(cuadre.totalCuentas)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Total bolsillos</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {formatCOP(cuadre.totalBolsillos)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-100 dark:border-slate-700/50 pt-2">
              <span className="text-slate-500 dark:text-slate-400">Patrimonio líquido</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {formatCOP(total)}
              </span>
            </div>
            {cuadre.cuadrado ? (
              <p className="rounded-lg bg-green-50 dark:bg-green-900/30 px-3 py-2 font-medium text-green-700 dark:text-green-400">
                {TEXTO_COINCIDEN}
              </p>
            ) : (
              <p className="rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-red-700 dark:text-red-400">
                {textoNoCoinciden(formatCOP(Math.abs(cuadre.diferencia)))}
              </p>
            )}
          </div>
        )}
      </Tarjeta>

      {/* Prueba de escritura */}
      <Tarjeta titulo="Prueba de escritura">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Agrega una fila de prueba a <strong>Movimientos</strong> y la borra
          enseguida. No deja rastro si todo sale bien.
        </p>
        <button
          type="button"
          onClick={probarEscritura}
          disabled={corriendo}
          className="mt-4 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center"
        >
          {corriendo ? 'Probando…' : 'Probar escritura'}
        </button>

        {prueba.estado === 'corriendo' && (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{prueba.paso}</p>
        )}
        {prueba.estado === 'ok' && (
          <p className="mt-3 rounded-lg bg-green-50 dark:bg-green-900/30 px-3 py-2 text-sm font-medium text-green-700 dark:text-green-400">
            ✓ OK — {prueba.detalle}
          </p>
        )}
        {prueba.estado === 'error' && <Alerta>{prueba.detalle}</Alerta>}
      </Tarjeta>
    </section>
  )
}

function Tarjeta({
  titulo,
  children,
}: {
  titulo: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        {titulo}
      </h2>
      {children}
    </div>
  )
}

function Cargando({ texto }: { texto: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-brand-500" />
      {texto}
    </div>
  )
}

/**
 * Celdas numéricas que no se pudieron interpretar en la última lectura (p. ej.
 * "1.500.000" escrito a mano en la hoja) y que la app tomó como 0.
 */
function CeldasIlegibles() {
  // Se lee al montar; el store ya leyó las hojas al abrir la app.
  const [avisos] = useState(() => obtenerAvisosCeldas())
  if (avisos.length === 0) {
    return (
      <p className="text-sm text-green-700 dark:text-green-400">
        ✓ Todas las celdas numéricas se leyeron bien.
      </p>
    )
  }
  return (
    <div className="space-y-2 text-sm">
      <p className="text-amber-800 dark:text-amber-300">
        Estas celdas tienen texto que no es un número y se tomaron como 0. Corrígelas en la
        hoja (solo dígitos, sin puntos de miles ni símbolos) y recarga.
      </p>
      <ul className="space-y-1">
        {avisos.map((a) => (
          <li key={a.hoja}>
            <span className="font-medium">{a.hoja}</span>: {a.celdas} celda(s).{' '}
            <span className="text-slate-500 dark:text-slate-400">
              {a.ejemplos.map((c) => `fila ${c.fila}, ${c.columna} = "${c.valor}"`).join('; ')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Alerta({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="whitespace-pre-line break-words rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-sm text-red-700 dark:text-red-400"
    >
      {children}
    </p>
  )
}
