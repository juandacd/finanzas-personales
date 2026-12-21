/**
 * Componentes y constantes de UI compartidos entre páginas.
 */

import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export const inputCls =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100'

export function Modal({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  // Escape = pulsar el botón "Cancelar" del propio modal (el de <Acciones>). Si
  // está deshabilitado (guardando) o el modal no lo tiene (p. ej. el de primer
  // uso), no hace nada.
  useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      ref.current?.querySelector<HTMLButtonElement>('button[data-cancelar]')?.click()
    }
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [])

  // Portal a <body>: así queda por encima de la barra de navegación inferior y del
  // encabezado móvil (z-20) sin depender del contexto de apilado de <main>.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div ref={ref} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 shadow-lg dark:bg-slate-800">
        <h2 className="mb-4 text-lg font-semibold text-slate-900 dark:text-slate-100">{titulo}</h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
      {children}
    </label>
  )
}

export function Alerta({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-400" role="alert">{children}</p>
  )
}

export function Acciones({
  onCancelar,
  onConfirmar,
  cargando,
  deshabilitado,
  textoConfirmar,
  peligro,
  enviar,
}: {
  onCancelar: () => void
  onConfirmar: () => void
  cargando: boolean
  deshabilitado: boolean
  textoConfirmar: string
  peligro?: boolean
  /** El botón principal envía el <form> que envuelve a Acciones (Enter guarda). */
  enviar?: boolean
}) {
  return (
    <div className="mt-6 flex justify-end gap-2">
      <button
        type="button"
        data-cancelar
        onClick={onCancelar}
        disabled={cargando}
        className="px-4 py-2 text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
      >
        Cancelar
      </button>
      <button
        type={enviar ? 'submit' : 'button'}
        onClick={enviar ? undefined : onConfirmar}
        disabled={deshabilitado}
        className={[
          'rounded-lg px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50',
          peligro ? 'bg-red-600 hover:bg-red-700' : 'bg-brand-500 hover:bg-brand-600',
        ].join(' ')}
      >
        {cargando ? 'Guardando…' : textoConfirmar}
      </button>
    </div>
  )
}
