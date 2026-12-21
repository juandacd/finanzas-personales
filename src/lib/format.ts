/**
 * Utilidades de formato para pesos colombianos (COP).
 */

const formatterSinDecimales = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

const formatterConDecimales = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * Formatea un valor numérico como pesos colombianos.
 *
 * Usa el formato colombiano: separador de miles con punto y símbolo `$`.
 * Por defecto no muestra decimales.
 *
 * @param valor Monto en COP (puede ser negativo).
 * @param opciones.conDecimales Si es `true`, muestra dos decimales.
 * @returns El monto formateado, p. ej. `formatCOP(1500000)` → `"$ 1.500.000"`.
 */
export function formatCOP(
  valor: number,
  opciones: { conDecimales?: boolean } = {},
): string {
  const numero = Number.isFinite(valor) ? valor : 0
  const formatter = opciones.conDecimales
    ? formatterConDecimales
    : formatterSinDecimales
  return formatter.format(numero)
}

/**
 * Resultado de interpretar el texto de un campo de dinero.
 * - 'vacio': no hay nada escrito (o solo "$", "COP", espacios).
 * - 'ok': se entendió sin ambigüedad.
 * - 'invalido': no es un monto, o es ambiguo (p. ej. "1.5000", "1.50.0").
 *   `valor` es entonces lo que daba la regla antigua (solo los dígitos), para
 *   no cambiar lo que ven los cálculos que no muestran errores; los formularios
 *   de registro muestran `mensaje` y no dejan guardar.
 */
export interface MontoInterpretado {
  valor: number
  estado: 'vacio' | 'ok' | 'invalido'
  mensaje?: string
}

/** Regla antigua: borra todo lo que no sea dígito o "-". */
function soloDigitosConSigno(texto: string): number {
  const limpio = texto.replace(/[^\d-]/g, '')
  if (limpio === '' || limpio === '-') return 0
  const n = Number(limpio)
  return Number.isFinite(n) ? n : 0
}

/** "1.500.000" con un solo tipo de separador: primer grupo 1–3 dígitos, los demás exactamente 3. */
function gruposDeMiles(texto: string, sep: string): string | null {
  const partes = texto.split(sep)
  if (!/^\d{1,3}$/.test(partes[0])) return null
  for (const p of partes.slice(1)) if (!/^\d{3}$/.test(p)) return null
  return partes.join('')
}

/** Entero + decimales (1–2 dígitos) → entero más cercano; la mitad exacta va hacia abajo. */
function redondear(entero: string, decimales: string): number {
  const base = Number(entero || '0')
  if (decimales === '') return base
  const escala = 10 ** decimales.length
  return Number(decimales) * 2 > escala ? base + 1 : base
}

const AMBIGUO = 'No se entiende el monto. Escríbelo sin decimales, por ejemplo 12500 o 12.500.'

/**
 * Interpreta un monto en COP escrito a mano. COP no usa decimales.
 *
 * Reglas (B-03):
 * 1. Se ignoran "$", "COP" y los espacios. Un "-" al inicio lo hace negativo
 *    (los formularios que no admiten negativos ya lo rechazan aparte).
 * 2. Sin separadores: el número tal cual ("1500000" → 1500000).
 * 3. Un solo tipo de separador ("." o ","):
 *    - grupos de 3 dígitos tras cada separador = miles: "12.500" → 12500,
 *      "1.500.000" → 1500000, "1,500,000" → 1500000;
 *    - UN separador seguido de 1 o 2 dígitos = decimales: "1,5", "12.50";
 *    - un separador al final se ignora ("12." → 12, mientras se escribe).
 * 4. Los dos separadores: el ÚLTIMO es el decimal (una sola vez, 0–2 dígitos)
 *    y el otro, miles en grupos de 3: "12.500,50" → 12500,
 *    "$ 1.500.000,00" → 1500000, "1,500,000.00" → 1500000.
 * 5. Los decimales se redondean al entero más cercano y la mitad exacta hacia
 *    abajo: "1,6" → 2, "1.5" → 1, "12.500,50" → 12500 (los centavos "50" se
 *    descartan).
 * 6. Cualquier otra cosa ("abc", "1.5000", "1.50.0", "12-5") es 'invalido'.
 */
export function interpretarMonto(texto: string): MontoInterpretado {
  const limpio = (texto ?? '').replace(/cop/gi, '').replace(/[$\s\u00a0\u202f]/g, '')
  if (limpio === '') return { valor: 0, estado: 'vacio' }

  const negativo = limpio.startsWith('-')
  const cuerpo = negativo ? limpio.slice(1) : limpio
  const invalido: MontoInterpretado = {
    valor: soloDigitosConSigno(texto ?? ''),
    estado: 'invalido',
    mensaje: AMBIGUO,
  }
  if (!/^[\d.,]+$/.test(cuerpo) || !/\d/.test(cuerpo)) {
    return { ...invalido, mensaje: 'Escribe solo números, por ejemplo 12500.' }
  }

  const conSigno = (n: number): MontoInterpretado => ({ valor: negativo && n !== 0 ? -n : n, estado: 'ok' })
  const tienePunto = cuerpo.includes('.')
  const tieneComa = cuerpo.includes(',')

  if (!tienePunto && !tieneComa) return conSigno(Number(cuerpo))

  if (tienePunto !== tieneComa) {
    const sep = tienePunto ? '.' : ','
    const partes = cuerpo.split(sep)
    if (partes.length === 2) {
      const [ent, dec] = partes
      if (dec === '') return ent === '' ? invalido : conSigno(Number(ent))
      if (dec.length === 3) {
        const miles = gruposDeMiles(cuerpo, sep)
        return miles === null ? invalido : conSigno(Number(miles))
      }
      if (dec.length <= 2) return conSigno(redondear(ent, dec))
      return invalido
    }
    const miles = gruposDeMiles(cuerpo, sep)
    return miles === null ? invalido : conSigno(Number(miles))
  }

  // Los dos separadores: el último es el decimal.
  const decimal = cuerpo.lastIndexOf('.') > cuerpo.lastIndexOf(',') ? '.' : ','
  const otro = decimal === '.' ? ',' : '.'
  const pos = cuerpo.lastIndexOf(decimal)
  const ent = cuerpo.slice(0, pos)
  const dec = cuerpo.slice(pos + 1)
  if (ent.includes(decimal) || dec.length > 2 || dec.includes(otro)) return invalido
  const miles = gruposDeMiles(ent, otro)
  return miles === null ? invalido : conSigno(redondear(miles, dec))
}

/**
 * Convierte el texto de un input en un entero en COP con las reglas de
 * `interpretarMonto`. Nunca lanza: lo vacío da 0 y lo que no se entiende da lo
 * mismo que antes (solo los dígitos). Para avisar al usuario, usa
 * `interpretarMonto` y su `mensaje`.
 */
export function parseMontoInput(texto: string): number {
  return interpretarMonto(texto).valor
}

/** Solo los dígitos (para campos que se formatean a sí mismos con puntos de miles). */
export function parseDigitos(texto: string): number {
  const d = (texto ?? '').replace(/\D/g, '')
  return d === '' ? 0 : Number(d)
}

/**
 * Fecha de HOY en formato `yyyy-mm-dd` según la hora LOCAL del usuario.
 * Se evita `toISOString()` porque devuelve la fecha en UTC y en zonas con
 * desfase negativo (p. ej. Colombia, UTC−5) puede adelantar un día.
 */
export function hoyLocal(): string {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/**
 * Fecha corta legible: "21 dic" (con el año si no es el actual: "21 dic 2025").
 * Acepta `yyyy-mm-dd` (se toma como fecha LOCAL, sin desfase de zona) o una
 * fecha ISO completa con hora (p. ej. `modifiedTime` de Drive), que se muestra
 * en la zona local. Si no se puede interpretar, devuelve el texto tal cual.
 */
export function formatFecha(iso: string, hoy: Date = new Date()): string {
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  const d = soloFecha
    ? new Date(Number(soloFecha[1]), Number(soloFecha[2]) - 1, Number(soloFecha[3]))
    : new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const base = `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`
  return d.getFullYear() === hoy.getFullYear() ? base : `${base} ${d.getFullYear()}`
}
