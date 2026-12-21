import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { accionesRapidas } from './navItems'

const FOCALIZABLES = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Hoja inferior con las acciones diarias (botón "+" del móvil).
 * Cierra con Escape y tocando fuera, atrapa el foco mientras está abierta y
 * queda por encima de la barra inferior (z-50 > z-20). Al cerrar devuelve el
 * foco al botón que la abrió.
 */
export default function HojaAcciones({ onCerrar }: { onCerrar: () => void }) {
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>(FOCALIZABLES)?.focus()
    function alTeclear(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCerrar()
        return
      }
      if (e.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCALIZABLES)]
      if (items.length === 0) return
      const primero = items[0]
      const ultimo = items[items.length - 1]
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primero.focus()
      } else if (!ref.current.contains(document.activeElement)) {
        e.preventDefault()
        primero.focus()
      }
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      previo?.focus?.()
    }
  }, [onCerrar])

  return createPortal(
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-end bg-black/40"
      onClick={(e) => {
        // Solo el toque en el fondo cierra (Escape y el botón Cancelar son la vía de teclado).
        if (e.target === e.currentTarget) onCerrar()
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Acciones rápidas"
        className="w-full rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl dark:bg-slate-800"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
        <h2 className="mb-2 px-1 text-base font-semibold text-slate-900 dark:text-slate-100">¿Qué quieres hacer?</h2>
        <ul className="space-y-1">
          {accionesRapidas.map((a) => (
            <li key={a.to}>
              <button
                type="button"
                onClick={() => {
                  onCerrar()
                  navigate(a.to)
                }}
                className="flex min-h-[56px] w-full flex-col justify-center rounded-xl px-3 py-2 text-left hover:bg-slate-100 active:bg-slate-200 dark:hover:bg-slate-700 dark:active:bg-slate-600"
              >
                <span className="text-base font-medium text-slate-900 dark:text-slate-100">{a.label}</span>
                <span className="text-sm text-slate-500 dark:text-slate-400">{a.descripcion}</span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onCerrar}
          className="mt-2 min-h-[44px] w-full rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700"
        >
          Cancelar
        </button>
      </div>
    </div>,
    document.body,
  )
}
