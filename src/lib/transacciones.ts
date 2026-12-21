/**
 * Ejecución de varias escrituras como una sola operación, con compensación.
 *
 * Google Sheets no tiene transacciones: si un flujo escribe en dos o tres
 * hojas y falla a la mitad, lo ya escrito queda. `ejecutarConCompensacion`
 * corre los pasos en orden y, si uno falla, deshace los ya completados en
 * orden inverso. La compensación nunca lanza: cada deshacer fallido queda
 * anotado y se informa en un `ErrorTransaccion` con lo que hay que corregir
 * a mano.
 *
 * Reglas para escribir pasos:
 *  - Generar TODOS los ids antes de llamar (fuera de los pasos), para que
 *    `deshacer` sepa exactamente qué fila borrar.
 *  - `deshacer` debe ser idempotente: borrar por id (si ya no existe, no
 *    pasa nada) o restaurar una copia previa de la fila.
 *  - `pendiente` describe en lenguaje humano qué queda mal si el deshacer
 *    falla (p. ej. 'Borra el movimiento "Préstamo a Ana" de $50.000').
 */
import { ErrorApi } from './sheets'

export interface Paso {
  /** Descripción corta y humana: "registrar el movimiento". */
  nombre: string
  hacer: () => Promise<unknown>
  /** Revierte `hacer`. Debe tolerar que `hacer` no haya llegado a aplicarse. */
  deshacer?: () => Promise<unknown>
  /** Qué debe corregir el usuario a mano si `deshacer` falla. */
  pendiente?: string
}

export class ErrorTransaccion extends Error {
  /** Nombre del paso que falló. */
  pasoFallido: string
  /** true si todo lo hecho se deshizo (no quedó nada a medias). */
  rollbackCompleto: boolean
  /** Correcciones manuales necesarias (vacío si rollbackCompleto). */
  pendientes: string[]
  /** Error original del paso. */
  causa: unknown

  constructor(pasoFallido: string, rollbackCompleto: boolean, pendientes: string[], causa: unknown) {
    const motivo = causa instanceof Error ? causa.message : String(causa)
    const mensaje = rollbackCompleto
      ? `No se pudo ${pasoFallido}: ${motivo} No quedó ningún cambio a medias; puedes intentarlo de nuevo.`
      : `No se pudo ${pasoFallido}: ${motivo} Además, no se pudo deshacer todo lo anterior. Corrige a mano: ${pendientes
          .map((p) => `• ${p}`)
          .join(' ')}`
    super(mensaje)
    this.name = 'ErrorTransaccion'
    this.pasoFallido = pasoFallido
    this.rollbackCompleto = rollbackCompleto
    this.pendientes = pendientes
    this.causa = causa
    ;(this as { cause?: unknown }).cause = causa
  }
}

/** Error de "no sé si se guardó": el paso pudo haberse aplicado. */
function esIncierto(e: unknown): boolean {
  return e instanceof ErrorApi && e.codigo === 'incierto'
}

/**
 * Ejecuta los pasos en orden. Si uno falla, deshace los completados en orden
 * inverso y lanza `ErrorTransaccion`. Si el paso fallido terminó con un
 * resultado incierto (tiempo agotado en una escritura), también intenta su
 * propio `deshacer`, porque pudo haberse aplicado.
 */
export async function ejecutarConCompensacion(pasos: Paso[]): Promise<void> {
  const hechos: Paso[] = []
  for (const paso of pasos) {
    try {
      await paso.hacer()
      hechos.push(paso)
    } catch (e) {
      const aDeshacer = esIncierto(e) ? [...hechos, paso] : hechos
      const pendientes = await compensar(aDeshacer)
      throw new ErrorTransaccion(paso.nombre, pendientes.length === 0, pendientes, e)
    }
  }
}

/** Deshace en orden inverso. Nunca lanza; devuelve lo que quedó pendiente. */
async function compensar(hechos: Paso[]): Promise<string[]> {
  const pendientes: string[] = []
  for (const paso of [...hechos].reverse()) {
    if (!paso.deshacer) {
      // Un paso aplicado que no se puede revertir deja el cambio en pie.
      pendientes.push(paso.pendiente ?? `Revisa a mano el paso "${paso.nombre}".`)
      continue
    }
    try {
      await paso.deshacer()
    } catch {
      pendientes.push(paso.pendiente ?? `Revisa a mano el paso "${paso.nombre}".`)
    }
  }
  return pendientes
}
