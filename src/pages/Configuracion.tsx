import { Link } from 'react-router-dom'
import CambioSituacion from '@/components/CambioSituacion'
import FrecuenciaPagoConfig from '@/components/FrecuenciaPagoConfig'
import SaldosIniciales from '@/components/SaldosIniciales'
import BolsillosConfig from '@/components/BolsillosConfig'
import CuentasConfig from '@/components/CuentasConfig'
import Categorias from '@/components/Categorias'
import PrestamosIniciales from '@/components/PrestamosIniciales'
import DeudasIniciales from '@/components/DeudasIniciales'
import InversionesIniciales from '@/components/InversionesIniciales'

export default function Configuracion() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Configuración</h1>
        <p className="mt-2 text-slate-500 dark:text-slate-400">
          Ajustes de la aplicación y conexión con tu cuenta de Google.
        </p>
      </div>

      {/* Cambió mi situación laboral */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Cambió mi situación laboral
        </h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Nuevo trabajo, perdiste tu ingreso fijo o ahora eres independiente: el
          cambio rige desde la fecha que elijas y el pasado no se modifica.
        </p>
        <CambioSituacion />
      </div>

      {/* Frecuencia de pago */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Frecuencia de pago
        </h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Define cada cuánto recibes tu dinero. De esto depende el ciclo con el que
          se calculan presupuestos, ritmo de gasto y estadísticas.
        </p>
        <FrecuenciaPagoConfig />
      </div>

      {/* Saldos iniciales */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Saldos iniciales
        </h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Fija el saldo con el que arranca cada cuenta y cada bolsillo. El total
          de cuentas debe cuadrar con el total de bolsillos.
        </p>
        <SaldosIniciales />
      </div>

      {/* Bolsillos (definición) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Bolsillos</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Define nombre, porcentaje de reparto, color y tipo de cada bolsillo. La
          suma de porcentajes debe ser 100%. (Los saldos iniciales se editan
          arriba; las metas, en su propia página.)
        </p>
        <BolsillosConfig />
      </div>

      {/* Cuentas (definición) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Cuentas</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Administra tus cuentas (banco, efectivo u otro). Los saldos iniciales se
          ajustan arriba en "Saldos iniciales".
        </p>
        <CuentasConfig />
      </div>

      {/* Categorías */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Categorías</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Gestiona las categorías de ingreso y egreso. El bolsillo por defecto es
          opcional.
        </p>
        <Categorias />
      </div>

      {/* Préstamos iniciales */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Préstamos iniciales</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Dinero que ya te debían antes de empezar a usar la app (no descuenta
          saldo). Se gestionan luego en la página Préstamos.
        </p>
        <PrestamosIniciales />
      </div>

      {/* Deudas iniciales */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Deudas iniciales</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Plata que ya debías antes de empezar a usar la app (no cambia tus
          saldos). Se gestionan luego en la página Deudas.
        </p>
        <DeudasIniciales />
      </div>

      {/* Inversiones iniciales */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Inversiones iniciales</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Inversiones que ya tenías antes de empezar a usar la app (no descuenta
          saldo). Se gestionan luego en la página Inversiones.
        </p>
        <InversionesIniciales />
      </div>

      {/* Diagnóstico */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
        <Link
          to="/diagnostico"
          className="flex items-center justify-between px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-700/50"
        >
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">Diagnóstico</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Verifica la conexión con Google (lectura y escritura).
            </p>
          </div>
          <span className="text-slate-400 dark:text-slate-500">→</span>
        </Link>
      </div>
    </section>
  )
}
