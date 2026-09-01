/**
 * Modelo de datos de "Mis Finanzas".
 * Todos los montos se representan en pesos colombianos (COP) como números enteros.
 */

/** Perfil del usuario autenticado (p. ej. vía Google). */
export interface Usuario {
  id: string
  nombre: string
  email: string
  /** URL de la foto de perfil. */
  fotoUrl?: string
}
