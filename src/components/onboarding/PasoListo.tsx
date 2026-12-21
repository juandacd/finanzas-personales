import { useFinanzas } from '@/lib/FinanzasContext'
import { formatCOP } from '@/lib/format'
import { leerConfigPeriodo } from '@/lib/ciclo'
import { CLAVES_ONBOARDING } from '@/lib/onboarding'
import { totalSaldos } from '@/lib/onboardingEscritura'

const NOMBRE_FRECUENCIA = {
  mensual: 'Cada mes',
  quincenal: 'Cada quincena',
  semanal: 'Cada semana',
  libre: 'Variable o independiente',
} as const

/** Pantalla 4: ¡Listo! Resumen. Los botones los pone el contenedor. */
export default function PasoListo({ irA }: { irA: (ruta: string) => Promise<void> }) {
  const { config, cuentas, bolsillos } = useFinanzas()
  const confirmado = config.some((c) => c.clave === CLAVES_ONBOARDING.cicloConfirmado)
  const frecuencia = leerConfigPeriodo(config).frecuencia
  const activas = cuentas.filter((c) => c.activo)
  const totalCuentas = totalSaldos(activas)
  const totalBolsillos = bolsillos.reduce((a, b) => a + (Number(b.saldo_inicial) || 0), 0)
  const cuadra = totalCuentas === totalBolsillos

  return (
    <div className="space-y-4 text-sm text-slate-700 dark:text-slate-200">
      <section>
        <h3 className="font-semibold">Cómo recibes tu dinero</h3>
        <p>{confirmado ? NOMBRE_FRECUENCIA[frecuencia] : `${NOMBRE_FRECUENCIA[frecuencia]} (sin confirmar; lo puedes cambiar luego)`}</p>
      </section>
      <section>
        <h3 className="font-semibold">Tus cuentas</h3>
        <ul>
          {activas.map((c) => (
            <li key={c.id} className="flex justify-between">
              <span>{c.nombre}</span>
              <span className="tabular-nums">{formatCOP(Number(c.saldo_inicial) || 0)}</span>
            </li>
          ))}
          <li className="mt-1 flex justify-between border-t border-slate-200 pt-1 font-medium dark:border-slate-700">
            <span>Total</span>
            <span className="tabular-nums">{formatCOP(totalCuentas)}</span>
          </li>
        </ul>
      </section>
      <section>
        <h3 className="font-semibold">Tus bolsillos</h3>
        <ul>
          {bolsillos.filter((b) => b.activo).map((b) => (
            <li key={b.id} className="flex justify-between">
              <span>{b.nombre} ({Number(b.porcentaje)} %)</span>
              <span className="tabular-nums">{formatCOP(Number(b.saldo_inicial) || 0)}</span>
            </li>
          ))}
        </ul>
      </section>
      {!cuadra && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300" role="status">
          Tus cuentas ({formatCOP(totalCuentas)}) y tus bolsillos ({formatCOP(totalBolsillos)}) no suman lo mismo.{' '}
          <button type="button" onClick={() => void irA('/configuracion#saldos')} className="font-medium underline min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">Ajústalo en Configuración → Saldos iniciales</button>.
        </p>
      )}
    </div>
  )
}
