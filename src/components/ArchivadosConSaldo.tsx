import { useState } from 'react'
import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP } from '@/lib/format'
import {
  archivadosConSaldo,
  reactivar,
  saldarArchivado,
  trasladoParaCerrar,
  type ArchivadoConSaldo,
} from '@/lib/borrados'
import { Acciones, Alerta, Modal, inputCls } from '@/components/ui'

/**
 * Cuentas o bolsillos archivados (inactivos) que aún tienen saldo ≠ 0 (E-04).
 * Ese saldo sigue sumando en el total y el cuadre, así que se muestra aquí con
 * dos salidas: reactivar, o saldar (dejarlo en 0 con un traslado).
 */
export default function ArchivadosConSaldo({ clase }: { clase: 'cuenta' | 'bolsillo' }) {
  const { cuentas, bolsillos, saldos, refrescar } = useFinanzas()
  const r = archivadosConSaldo(cuentas, bolsillos, saldos)
  const lista = clase === 'cuenta' ? r.cuentas : r.bolsillos
  const [saldar, setSaldar] = useState<ArchivadoConSaldo | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (lista.length === 0) return null

  async function alReactivar(a: ArchivadoConSaldo) {
    setOcupado(a.id)
    setError(null)
    try {
      await reactivar(clase, a.id)
      await refrescar()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo reactivar.')
    } finally {
      setOcupado(null)
    }
  }

  const nombreClase = clase === 'cuenta' ? 'Cuentas archivadas' : 'Bolsillos archivados'

  return (
    <div
      id={clase === 'cuenta' ? 'archivados-cuentas' : 'archivados-bolsillos'}
      className="scroll-mt-20 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-900/20"
    >
      <p className="font-medium text-amber-900 dark:text-amber-200">{nombreClase} con saldo</p>
      <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
        Este saldo sigue contando en tu total aunque no se vea en las listas. Reactívalo o sáldalo
        (pasarlo a otro{clase === 'cuenta' ? 'a cuenta' : ' bolsillo'} para dejarlo en 0).
      </p>
      <ul className="mt-2 space-y-1.5">
        {lista.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-slate-800 dark:text-slate-200">
              {a.nombre}
              {a.esMeta && <span className="ml-1 text-xs text-slate-500">(meta)</span>}
              {' · '}
              <strong>{formatCOP(a.saldo)}</strong>
            </span>
            {!a.esMeta && (
              <button
                type="button"
                disabled={ocupado !== null}
                onClick={() => void alReactivar(a)}
                className="text-xs font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
              >
                {ocupado === a.id ? 'Reactivando…' : 'Reactivar'}
              </button>
            )}
            <button aria-label={`Saldar ${a.nombre}`}
              type="button"
              disabled={ocupado !== null}
              onClick={() => setSaldar(a)}
              className="text-xs font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
            >
              Saldar
            </button>
          </li>
        ))}
      </ul>
      {clase === 'bolsillo' && (
        <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
          Un bolsillo reactivado vuelve con 0 %; ajusta los porcentajes después.
        </p>
      )}
      {error && <Alerta>{error}</Alerta>}
      {saldar && (
        <ModalSaldar
          clase={clase}
          archivado={saldar}
          onCerrar={() => setSaldar(null)}
          onHecho={async () => {
            await refrescar()
            setSaldar(null)
          }}
        />
      )}
    </div>
  )
}

function ModalSaldar({
  clase,
  archivado,
  onCerrar,
  onHecho,
}: {
  clase: 'cuenta' | 'bolsillo'
  archivado: ArchivadoConSaldo
  onCerrar: () => void
  onHecho: () => void | Promise<void>
}) {
  const { cuentas, bolsillos, saldos } = useFinanzas()
  const destinos =
    clase === 'cuenta'
      ? cuentas.filter((c) => c.activo)
      : bolsillos.filter((b) => b.activo && b.tipo !== 'meta')
  const mapa = clase === 'cuenta' ? saldos.cuentas : saldos.bolsillos
  const [destinoId, setDestinoId] = useState(destinos[0]?.id ?? '')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const destino = destinos.find((d) => d.id === destinoId)
  const t = trasladoParaCerrar(archivado.saldo, mapa[destinoId] ?? 0)

  async function confirmar() {
    if (!destino || guardando) return
    setGuardando(true)
    setError(null)
    try {
      await saldarArchivado({ clase, id: archivado.id, nombre: archivado.nombre, saldo: archivado.saldo, destinoId })
      await onHecho()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo saldar.')
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Saldar ${archivado.nombre}`}>
      {t && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {t.sentido === 'salida'
            ? `Sus ${formatCOP(archivado.saldo)} pasan al destino que elijas.`
            : `Está en negativo (${formatCOP(archivado.saldo)}): el destino que elijas lo cubre con un traslado de ${formatCOP(t.monto)}.`}
        </p>
      )}
      {destinos.length > 0 ? (
        <label className="mt-3 block">
          <span className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
            {clase === 'cuenta' ? 'Cuenta' : 'Bolsillo'}
          </span>
          <select value={destinoId} onChange={(e) => setDestinoId(e.target.value)} className={inputCls}>
            {destinos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="mt-3 text-sm text-red-700 dark:text-red-400">No hay ningún destino activo.</p>
      )}
      {t && destino && (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Después: {archivado.nombre} {formatCOP(0)} · {destino.nombre} {formatCOP(mapa[destino.id] ?? 0)} →{' '}
          <strong>{formatCOP(t.saldoDestino)}</strong>. Tu total no cambia.
        </p>
      )}
      {error && <Alerta>{error}</Alerta>}
      <Acciones
        onCancelar={onCerrar}
        onConfirmar={confirmar}
        cargando={guardando}
        deshabilitado={!destino || guardando}
        textoConfirmar="Saldar"
      />
    </Modal>
  )
}
