import type { ComponentType, SVGProps } from 'react'
import {
  IconInicio,
  IconMovimientos,
  IconBolsillos,
  IconCuentas,
  IconGastosFijos,
  IconEstadisticas,
  IconMetas,
  IconPrestamos,
  IconDeudas,
  IconInversiones,
  IconConfiguracion,
} from './icons'

type Icono = ComponentType<SVGProps<SVGSVGElement>>

export interface NavItem {
  /** Ruta de React Router. */
  to: string
  /** Etiqueta visible en la navegación. */
  label: string
  /** Icono asociado. */
  icon: Icono
  /** Descripción de una línea (página "Más"). */
  descripcion: string
}

export interface GrupoNav {
  titulo: string
  items: NavItem[]
}

const I = {
  inicio: { to: '/', label: 'Inicio', icon: IconInicio, descripcion: 'El resumen de tu dinero.' },
  movimientos: { to: '/movimientos', label: 'Movimientos', icon: IconMovimientos, descripcion: 'Todo lo que has registrado.' },
  bolsillos: { to: '/bolsillos', label: 'Bolsillos', icon: IconBolsillos, descripcion: 'Cómo se reparte tu dinero.' },
  cuentas: { to: '/cuentas', label: 'Cuentas', icon: IconCuentas, descripcion: 'Dónde tienes tu plata y cuánto hay en cada una.' },
  fijos: { to: '/fijos', label: 'Gastos fijos', icon: IconGastosFijos, descripcion: 'Arriendo, servicios y otros pagos que se repiten.' },
  metas: { to: '/metas', label: 'Metas', icon: IconMetas, descripcion: 'Lo que quieres ahorrar y cuánto llevas.' },
  prestamos: { to: '/prestamos', label: 'Préstamos (te deben)', icon: IconPrestamos, descripcion: 'La plata que le prestaste a otras personas.' },
  deudas: { to: '/deudas', label: 'Deudas (debes)', icon: IconDeudas, descripcion: 'La plata que debes y lo que ya has pagado.' },
  inversiones: { to: '/inversiones', label: 'Inversiones', icon: IconInversiones, descripcion: 'Lo que has invertido y cómo va.' },
  estadisticas: { to: '/estadisticas', label: 'Estadísticas', icon: IconEstadisticas, descripcion: 'Gráficas de en qué gastas y cómo evoluciona tu dinero.' },
  configuracion: { to: '/configuracion', label: 'Configuración', icon: IconConfiguracion, descripcion: 'Cuentas, bolsillos, categorías y cómo recibes tu dinero.' },
} satisfies Record<string, NavItem>

/** Barra lateral (escritorio), agrupada con encabezados pequeños. */
export const gruposNav: GrupoNav[] = [
  { titulo: 'Principal', items: [I.inicio, I.movimientos, I.bolsillos, I.cuentas] },
  { titulo: 'Planificación', items: [I.fijos, I.metas] },
  { titulo: 'Dinero con otras personas', items: [I.prestamos, I.deudas] },
  { titulo: 'Análisis', items: [I.estadisticas, I.inversiones] },
  { titulo: 'Ajustes', items: [I.configuracion] },
]

/** Filas de la página "Más" (móvil), en este orden. */
export const itemsMas: NavItem[] = [
  I.cuentas,
  I.fijos,
  I.metas,
  I.prestamos,
  I.deudas,
  I.inversiones,
  I.estadisticas,
  I.configuracion,
]

/** Pestañas fijas de la barra inferior (móvil). "Más" y el "+" se dibujan aparte. */
export const pestanasIzquierda: NavItem[] = [I.inicio, I.movimientos]
export const pestanasDerecha: NavItem[] = [I.bolsillos]

/**
 * ¿La ruta pertenece a "Más"? (la pestaña "Más" se ve activa en cualquiera de
 * estas páginas, además de /mas).
 */
export function rutaDeMas(pathname: string): boolean {
  if (pathname === '/mas' || pathname === '/diagnostico') return true
  return itemsMas.some((i) => pathname === i.to || pathname.startsWith(i.to + '/'))
}

/** Acciones diarias del botón "+". */
export interface AccionRapida {
  to: string
  label: string
  descripcion: string
}
export const accionesRapidas: AccionRapida[] = [
  { to: '/gasto', label: 'Registrar gasto', descripcion: 'Algo que pagaste.' },
  { to: '/ingreso', label: 'Registrar ingreso', descripcion: 'Plata que te entró.' },
  { to: '/transferir', label: 'Transferir entre cuentas', descripcion: 'Mover plata de una cuenta a otra.' },
  { to: '/fijos', label: 'Pagar un gasto fijo', descripcion: 'Elige el pago en tu lista de gastos fijos.' },
]
