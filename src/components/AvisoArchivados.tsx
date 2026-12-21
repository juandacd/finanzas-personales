import { Link } from 'react-router-dom'
import { useFinanzas } from '@/lib/FinanzasContext'
import { archivadosConSaldo, textoArchivados } from '@/lib/borrados'

/**
 * Aviso único (E-04): cuentas o bolsillos archivados que aún tienen saldo.
 * Ese saldo cuenta en el total y en el cuadre aunque no aparezca en las listas.
 */
export default function AvisoArchivados({ className = 'mt-4' }: { className?: string }) {
  const { cuentas, bolsillos, saldos, cargando } = useFinanzas()
  if (cargando && cuentas.length === 0) return null
  const r = archivadosConSaldo(cuentas, bolsillos, saldos)
  if (!r.hay) return null
  const ancla = r.cuentas.length > 0 ? '#archivados-cuentas' : '#archivados-bolsillos'
  return (
    <p
      className={`${className} rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300`}
      role="status"
    >
      {textoArchivados(r)}. Ese saldo cuenta en tu total.{' '}
      <Link to={`/configuracion${ancla}`} className="font-medium underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">
        Reactivar o saldar
      </Link>
    </p>
  )
}
