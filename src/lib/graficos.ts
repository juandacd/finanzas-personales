/**
 * Agrupa en una sola porción "Otros" las porciones menores a `umbral` (5 %) del
 * total de una dona. Si solo una porción es pequeña no se agrupa (no ganaría
 * nada). El orden de las demás se conserva y "Otros" va al final.
 */
export function agruparOtros<T extends { name: string; value: number }>(
  items: T[],
  crearOtros: (value: number) => T,
  umbral = 0.05,
): T[] {
  const total = items.reduce((a, x) => a + x.value, 0)
  if (total <= 0) return items
  const pequenas = items.filter((x) => x.value / total < umbral)
  if (pequenas.length < 2) return items
  const grandes = items.filter((x) => x.value / total >= umbral)
  const suma = pequenas.reduce((a, x) => a + x.value, 0)
  return [...grandes, crearOtros(suma)]
}
