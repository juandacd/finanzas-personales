import { useMemo, useState } from 'react'
import { useFinanzas } from '@/lib/FinanzasContext'
import { permisoCuentas } from '@/lib/onboarding'
import { guardarCuentas, type EdicionCuenta } from '@/lib/onboardingEscritura'
import { formatCOP } from '@/lib/format'
import { inputCls } from '@/components/ui'
import InputMonto from './InputMonto'
import { useDatosHoja } from './useDatosHoja'

const TIPOS = [
  { value: 'banco', texto: 'Banco' },
  { value: 'efectivo', texto: 'Efectivo' },
  { value: 'otro', texto: 'Otra' },
]

/** Pantalla 2: ¿Dónde tienes tu plata hoy? */
export default function PasoCuentas({
  registrarAcciones,
  onAvanzar,
  onPersonalizado,
  irA,
}: {
  registrarAcciones: (a: { continuar: () => Promise<void>; puede: boolean }) => void
  onAvanzar: () => Promise<void>
  onPersonalizado: () => Promise<void>
  irA: (ruta: string) => Promise<void>
}) {
  const datos = useDatosHoja()
  const { refrescar } = useFinanzas()
  const permiso = permisoCuentas(datos)
  const [filas, setFilas] = useState<EdicionCuenta[]>(() =>
    datos.cuentas
      .filter((c) => c.activo)
      .map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, saldo: Number(c.saldo_inicial) || 0 })),
  )
  const total = useMemo(() => filas.reduce((a, f) => a + f.saldo, 0), [filas])

  const valido = filas.length > 0 && filas.every((f) => f.nombre.trim() !== '')

  async function continuar() {
    if (permiso !== 'permitido') return onPersonalizado()
    const r = await guardarCuentas(datos, filas)
    await refrescar({ enSegundoPlano: true })
    if (r === 'personalizado') return onPersonalizado()
    await onAvanzar()
  }
  registrarAcciones({ continuar, puede: permiso !== 'permitido' || valido })

  if (permiso !== 'permitido') {
    return (
      <div className="space-y-3">
        <p className="rounded-lg bg-slate-100 p-4 text-sm text-slate-700 dark:bg-slate-700/40 dark:text-slate-200">
          <strong>Ya configuraste esto.</strong> No tocamos tus cuentas para no cambiar lo que ya hiciste.
        </p>
        <button type="button" onClick={() => void irA('/configuracion#cuentas')} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">
          Ver mis cuentas en Configuración
        </button>
      </div>
    )
  }

  function cambiar(i: number, parcial: Partial<EdicionCuenta>) {
    setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, ...parcial } : f)))
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Pon lo que tienes hoy. No hace falta registrar el pasado.
      </p>
      <ul className="space-y-3">
        {filas.map((f, i) => (
          <li key={f.id ?? `n${i}`} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <div className="flex gap-2">
              <input
                aria-label="Nombre de la cuenta"
                value={f.nombre}
                onChange={(e) => cambiar(i, { nombre: e.target.value })}
                className={inputCls}
              />
              <select
                aria-label="Tipo de cuenta"
                value={f.tipo}
                onChange={(e) => cambiar(i, { tipo: e.target.value })}
                className={inputCls + ' w-32'}
              >
                {TIPOS.map((t) => (
                  <option key={t.value} value={t.value}>{t.texto}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <InputMonto etiqueta={`Saldo de ${f.nombre || 'la cuenta'}`} valor={f.saldo} onChange={(n) => cambiar(i, { saldo: n })} />
              </div>
              <button aria-label={`Quitar ${f.nombre || 'la cuenta'}`}
                type="button"
                disabled={filas.length <= 1}
                onClick={() => setFilas((fs) => fs.filter((_, j) => j !== i))}
                className="rounded-md px-2 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-900/20 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
              >
                Quitar
              </button>
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setFilas((fs) => [...fs, { id: null, nombre: '', tipo: 'banco', saldo: 0 }])}
        className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
      >
        + Agregar otra cuenta
      </button>
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Total hoy: {formatCOP(total)}</p>
    </div>
  )
}
