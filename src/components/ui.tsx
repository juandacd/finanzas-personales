/**
 * Componentes y constantes de UI compartidos entre páginas.
 */

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { formatCOP, interpretarMonto } from '@/lib/format'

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

/** Estado vacío de una lista: qué falta, una acción y el enlace a Configuración. */
export function EstadoVacio({
  titulo,
  texto,
  accion,
  configuracion,
}: {
  titulo: string
  texto: string
  accion?: { to: string; texto: string }
  configuracion: string
}) {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-600">
      <p className="font-medium text-slate-800 dark:text-slate-200">{titulo}</p>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{texto}</p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm">
        {accion && (
          <Link to={accion.to} className="rounded-lg bg-brand-500 px-4 py-2 font-medium text-white hover:bg-brand-600">
            {accion.texto}
          </Link>
        )}
        <Link to={configuracion} className="font-medium text-brand-600 hover:underline dark:text-brand-400">
          Editar en Configuración
        </Link>
      </div>
    </div>
  )
}

/**
 * Debajo de un campo de dinero: si el texto no se entiende sin ambigüedad
 * (B-03), un error visible; si se entiende, el monto ya formateado.
 */
export function AvisoMonto({ texto, alineado = 'derecha' }: { texto: string; alineado?: 'derecha' | 'izquierda' }) {
  const r = interpretarMonto(texto)
  const lado = alineado === 'derecha' ? 'text-right' : 'text-left'
  if (r.estado === 'invalido') {
    return (
      <p className={`mt-1 ${lado} text-xs font-medium text-red-600 dark:text-red-400`} role="alert">
        {r.mensaje}
      </p>
    )
  }
  if (r.valor > 0) {
    return <p className={`mt-1 ${lado} text-xs text-slate-400 dark:text-slate-500`}>{formatCOP(r.valor)}</p>
  }
  return null
}

/**
 * Ayuda en una o dos frases: un botón ⓘ que muestra/oculta la explicación.
 * Funciona con toque y teclado (Enter/Espacio; Escape la cierra).
 */
export function Ayuda({ texto, etiqueta = 'Más información' }: { texto: string; etiqueta?: string }) {
  const [abierta, setAbierta] = useState(false)
  const id = useId()
  return (
    <span className="relative inline-flex align-middle">
      <button
        type="button"
        aria-label={etiqueta}
        aria-expanded={abierta}
        aria-controls={id}
        onClick={() => setAbierta((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setAbierta(false)
        }}
        className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
      >
        ⓘ
      </button>
      {abierta && (
        <span
          id={id}
          role="note"
          className="absolute left-0 top-full z-30 mt-1 w-64 max-w-[80vw] rounded-lg border border-slate-200 bg-white p-3 text-left text-xs font-normal leading-snug text-slate-700 shadow-lg dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
        >
          {texto}
        </span>
      )}
    </span>
  )
}
