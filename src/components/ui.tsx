/**
 * Componentes y constantes de UI compartidos entre páginas.
 */

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { formatCOP, interpretarMonto } from '@/lib/format'

export const inputCls =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100'

const FOCALIZABLES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let modalesAbiertos = 0

/**
 * Único modal de la app (G-01): role="dialog" + aria-modal + aria-labelledby,
 * foco inicial en el primer campo (o en la acción principal), foco atrapado,
 * Escape cierra (si no se está guardando), el fondo no se desplaza y el foco
 * vuelve a quien lo abrió. Se pinta en un portal por encima de la barra inferior.
 */
export function Modal({
  titulo,
  children,
  onCerrar,
  ancho = 'md',
}: {
  titulo: string
  children: React.ReactNode
  /** Cierre por Escape. Sin él, Escape pulsa el botón "Cancelar" (de <Acciones>), si está habilitado. */
  onCerrar?: () => void
  ancho?: 'sm' | 'md'
}) {
  const ref = useRef<HTMLDivElement>(null)
  const tituloId = useId()
  const cerrarRef = useRef(onCerrar)
  cerrarRef.current = onCerrar

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null
    const cont = ref.current
    // Bloqueo de scroll del fondo (contador: soporta modales apilados).
    modalesAbiertos += 1
    const overflowAntes = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    // Foco inicial: primer campo; si no hay, la acción principal (el último
    // botón de <Acciones>); si no, el contenedor.
    if (cont) {
      const campo = cont.querySelector<HTMLElement>('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])')
      if (campo) campo.focus()
      else {
        const botones = Array.from(cont.querySelectorAll<HTMLElement>('button:not([disabled])'))
        const principal = botones.filter((x) => !x.hasAttribute('data-cancelar')).pop() ?? botones[0]
        ;(principal ?? cont).focus()
      }
    }

    function alTeclear(e: KeyboardEvent) {
      if (!cont) return
      if (e.key === 'Escape') {
        if (!esUltimo(cont)) return
        e.stopPropagation()
        if (cerrarRef.current) cerrarRef.current()
        else cont.querySelector<HTMLButtonElement>('button[data-cancelar]')?.click()
        return
      }
      if (e.key !== 'Tab' || !esUltimo(cont)) return
      const items = Array.from(cont.querySelectorAll<HTMLElement>(FOCALIZABLES)).filter((x) => x.offsetParent !== null || x === document.activeElement)
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const primero = items[0]
      const ultimo = items[items.length - 1]
      const activo = document.activeElement
      if (e.shiftKey && (activo === primero || !cont.contains(activo))) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && (activo === ultimo || !cont.contains(activo))) {
        e.preventDefault()
        primero.focus()
      }
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      modalesAbiertos -= 1
      if (modalesAbiertos === 0) document.body.style.overflow = overflowAntes
      if (previo && document.contains(previo)) previo.focus()
    }
  }, [])

  // Portal a <body>: queda por encima de la barra inferior y del encabezado móvil (z-20).
  return createPortal(
    <div
      data-modal
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
        className={`max-h-[90vh] w-full overflow-y-auto rounded-xl bg-white p-6 shadow-lg focus:outline-none dark:bg-slate-800 ${ancho === 'sm' ? 'max-w-sm' : 'max-w-md'}`}
      >
        <h2 id={tituloId} className="mb-4 text-lg font-semibold text-slate-900 dark:text-slate-100">{titulo}</h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Solo el modal más reciente (el último en el DOM) reacciona a teclas. */
function esUltimo(cont: HTMLElement): boolean {
  const todos = document.querySelectorAll('[data-modal] [role="dialog"]')
  return todos[todos.length - 1] === cont
}

/**
 * Teclado de un grupo de radios personalizados (role="radio"): flechas mueven y
 * eligen, Inicio/Fin saltan al primero/último. Se pone en el onKeyDown del
 * contenedor role="radiogroup"; cada radio usa tabIndex itinerante.
 */
export function alTeclearRadios(e: React.KeyboardEvent<HTMLElement>) {
  const paso =
    e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
  if (!paso && e.key !== 'Home' && e.key !== 'End') return
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled])'))
  const actual = radios.indexOf(document.activeElement as HTMLElement)
  if (actual < 0 || radios.length === 0) return
  e.preventDefault()
  const destino =
    e.key === 'Home' ? 0 : e.key === 'End' ? radios.length - 1 : (actual + paso + radios.length) % radios.length
  radios[destino].focus()
  radios[destino].click()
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
        className="px-4 py-2 text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center"
      >
        Cancelar
      </button>
      <button
        type={enviar ? 'submit' : 'button'}
        onClick={enviar ? undefined : onConfirmar}
        disabled={deshabilitado}
        className={[
          'min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium text-white sm:min-h-0 disabled:cursor-not-allowed disabled:opacity-50',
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
          <Link to={accion.to} className="rounded-lg bg-brand-500 px-4 py-2 font-medium text-white hover:bg-brand-600 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center">
            {accion.texto}
          </Link>
        )}
        <Link to={configuracion} className="font-medium text-brand-600 hover:underline dark:text-brand-400 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center">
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
        className="relative ml-1 inline-flex h-6 w-6 items-center before:absolute before:-inset-2.5 before:content-['']  justify-center rounded-full text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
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
