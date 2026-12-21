/**
 * Coordinación de refrescos del store (FinanzasContext), separada de React para
 * poder probarla.
 */

/**
 * Envuelve una tarea para que corra de a una: si se pide mientras otra está en
 * curso, se encadena UNA sola ejecución más al terminar (todos los pedidos
 * intermedios se unen a esa). Así diez "refrescar" seguidos hacen como mucho
 * dos lecturas, y la última siempre empieza después del último pedido.
 */
export function unaALaVez<A extends unknown[]>(
  tarea: (...args: A) => Promise<void>,
): (...args: A) => Promise<void> {
  let enCurso: Promise<void> | null = null
  let siguiente: Promise<void> | null = null
  const lanzar = (...args: A): Promise<void> => {
    if (!enCurso) {
      const p = tarea(...args).finally(() => {
        enCurso = null
      })
      enCurso = p
      return p
    }
    if (!siguiente) {
      siguiente = enCurso
        .catch(() => undefined)
        .then(() => {
          siguiente = null
          return lanzar(...args)
        })
    }
    return siguiente
  }
  return lanzar
}

/**
 * Lee y devuelve el resultado solo si no hubo cambios locales (parches
 * optimistas) mientras se leía: una lectura que empezó antes de un parche puede
 * no incluir la escritura recién hecha y "deshacerla" en pantalla. Reintenta
 * hasta `intentos` veces; si siempre hubo cambios, devuelve null (no aplicar).
 */
export async function leerSinCambiosLocales<T>(
  leer: () => Promise<T>,
  version: () => number,
  intentos = 3,
): Promise<T | null> {
  for (let i = 0; i < intentos; i++) {
    const antes = version()
    const datos = await leer()
    if (antes === version()) return datos
  }
  return null
}
