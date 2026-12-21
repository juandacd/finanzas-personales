import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import CambioSituacion from '@/components/CambioSituacion'
import FrecuenciaPagoConfig from '@/components/FrecuenciaPagoConfig'
import SaldosIniciales from '@/components/SaldosIniciales'
import BolsillosConfig from '@/components/BolsillosConfig'
import CuentasConfig from '@/components/CuentasConfig'
import Categorias from '@/components/Categorias'
import PrestamosIniciales from '@/components/PrestamosIniciales'
import DeudasIniciales from '@/components/DeudasIniciales'
import InversionesIniciales from '@/components/InversionesIniciales'

/** Tarjeta de una sección: título, cuándo usarla y el contenido. `id` sirve de ancla (#id). */
function Tarjeta({
  id,
  titulo,
  cuando,
  children,
}: {
  id: string
  titulo: string
  cuando: string
  children: React.ReactNode
}) {
  return (
    <div id={id} className="scroll-mt-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{titulo}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">{cuando}</p>
      {children}
    </div>
  )
}

export default function Configuracion() {
  // Enlaces como /configuracion#cuentas: la página se carga en diferido, así que
  // el desplazamiento al ancla se hace aquí, con la página ya montada.
  const { hash } = useLocation()
  useEffect(() => {
    if (!hash) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Configuración</h1>
        <p className="mt-2 text-slate-500 dark:text-slate-400">
          Ajustes de la aplicación y conexión con tu cuenta de Google.
        </p>
      </div>

      <Tarjeta
        id="cuentas"
        titulo="Cuentas"
        cuando="Úsalo cuando abras o cierres una cuenta, o quieras cambiarle el nombre. Los saldos con los que arrancan se ajustan en «Saldos iniciales»."
      >
        <CuentasConfig />
      </Tarjeta>

      <Tarjeta
        id="bolsillos"
        titulo="Bolsillos"
        cuando="Úsalo para cambiar cómo se reparte cada ingreso: nombre, porcentaje, color y tipo. La suma de porcentajes debe ser 100 %. (Las metas tienen su propia página.)"
      >
        <BolsillosConfig />
      </Tarjeta>

      <Tarjeta
        id="saldos"
        titulo="Saldos iniciales"
        cuando="Úsalo una sola vez, al empezar, para decir cuánto tienes hoy en cada cuenta y en cada bolsillo. El total de cuentas debe cuadrar con el total de bolsillos."
      >
        <SaldosIniciales />
      </Tarjeta>

      <Tarjeta
        id="frecuencia"
        titulo="Frecuencia de pago"
        cuando="Úsalo para decir cada cuánto recibes tu dinero. De esto depende el ciclo con el que se calculan presupuestos, ritmo de gasto y estadísticas."
      >
        <FrecuenciaPagoConfig />
      </Tarjeta>

      <Tarjeta
        id="categorias"
        titulo="Categorías"
        cuando="Úsalo para crear o ajustar las categorías de ingreso y de gasto. El bolsillo por defecto de cada una es opcional."
      >
        <Categorias />
      </Tarjeta>

      <Tarjeta
        id="prestamos"
        titulo="Préstamos iniciales"
        cuando="Úsalo si ya le habías prestado plata a alguien antes de empezar con la app (no descuenta saldo). Los nuevos préstamos se registran en la página Préstamos."
      >
        <PrestamosIniciales />
      </Tarjeta>

      <Tarjeta
        id="deudas"
        titulo="Deudas iniciales"
        cuando="Úsalo si ya debías plata antes de empezar con la app (no cambia tus saldos). Las nuevas deudas se registran en la página Deudas."
      >
        <DeudasIniciales />
      </Tarjeta>

      <Tarjeta
        id="inversiones"
        titulo="Inversiones iniciales"
        cuando="Úsalo si ya tenías inversiones antes de empezar con la app (no descuenta saldo). Las nuevas se registran en la página Inversiones."
      >
        <InversionesIniciales />
      </Tarjeta>

      <Tarjeta
        id="situacion"
        titulo="Cambió mi situación laboral"
        cuando="Úsalo si cambió tu forma de recibir ingresos (nuevo trabajo, perdiste tu ingreso fijo o ahora eres independiente): el cambio rige desde la fecha que elijas y el pasado no se modifica."
      >
        <CambioSituacion />
      </Tarjeta>

      {/* Diagnóstico */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
        <Link
          to="/diagnostico"
          className="flex items-center justify-between px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-700/50 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0"
        >
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">Diagnóstico</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Úsalo si algo no guarda o no carga: verifica la conexión con Google (lectura y escritura).
            </p>
          </div>
          <span className="text-slate-400 dark:text-slate-500">→</span>
        </Link>
      </div>
    </section>
  )
}
