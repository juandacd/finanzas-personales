/**
 * Escrituras del asistente de primer uso. Cada una:
 * - comprueba antes que los datos sigan siendo la semilla (o lo que dejó el
 *   propio asistente); si la hoja ya fue personalizada, NO escribe nada y
 *   devuelve 'personalizado';
 * - hace todas sus escrituras con compensación (ejecutarConCompensacion): o
 *   queda todo, o no queda nada a medias;
 * - genera los ids antes de escribir.
 */
import type { BolsilloRow, CuentaRow } from '@/types/sheets'
import {
  actualizarCamposPorId,
  appendRows,
  deleteRowsByIds,
  generarId,
  reinsertarSiFaltan,
  upsertConfig,
} from './sheets'
import { ejecutarConCompensacion, type Paso } from './transacciones'
import {
  aDestinoSaldo,
  bolsillosDePlantilla,
  CLAVES_ONBOARDING,
  destinoAConfig,
  destinoDesdeConfig,
  mismaEstructura,
  permisoBolsillos,
  permisoCuentas,
  plantillaPorId,
  repartirSaldo,
  type DatosHoja,
  type DestinoConfig,
  type IdPlantilla,
  type PermisoPaso,
} from './onboarding'

export interface EdicionCuenta {
  /** Id de una cuenta existente, o null para una nueva. */
  id: string | null
  nombre: string
  tipo: string
  /** Saldo de HOY (entero, COP). */
  saldo: number
}

/** Saldo total de las cuentas indicadas. */
export function totalSaldos(cuentas: { saldo_inicial: number; activo?: boolean }[]): number {
  return cuentas.reduce((a, c) => a + (c.activo === false ? 0 : Number(c.saldo_inicial) || 0), 0)
}

/** Pasos que fijan el saldo_inicial de los bolsillos para que cuadren con `total`. */
function pasosSaldoBolsillos(
  bolsillos: BolsilloRow[],
  total: number,
  destino: DestinoConfig,
): Paso[] {
  const reparto = repartirSaldo(total, bolsillos, aDestinoSaldo(destino, bolsillos))
  const cambios = bolsillos.filter((b) => (Number(b.saldo_inicial) || 0) !== reparto[b.id])
  if (cambios.length === 0) return []
  return [
    {
      nombre: 'repartir tu saldo entre los bolsillos',
      hacer: () =>
        actualizarCamposPorId(
          'Bolsillos',
          cambios.map((b) => ({ id: b.id, valores: { saldo_inicial: reparto[b.id] } })),
        ),
      deshacer: () =>
        actualizarCamposPorId(
          'Bolsillos',
          cambios.map((b) => ({ id: b.id, valores: { saldo_inicial: Number(b.saldo_inicial) || 0 } })),
        ),
      pendiente: 'Revisa en Configuración → Saldos iniciales que cuentas y bolsillos cuadren.',
    },
  ]
}

/**
 * Paso 2: guarda las cuentas (nombres, tipos, saldos de hoy; agrega y quita) y,
 * si los bolsillos siguen siendo los del asistente, deja el saldo repartido para
 * que todo cuadre. Devuelve 'personalizado' (sin escribir) si la hoja ya no es
 * la semilla.
 */
export async function guardarCuentas(
  datos: DatosHoja,
  edicion: EdicionCuenta[],
): Promise<PermisoPaso | 'ok'> {
  if (permisoCuentas(datos) !== 'permitido') return 'personalizado'

  const nombres = edicion.map((e) => e.nombre.trim())
  if (edicion.length === 0) throw new Error('Deja al menos una cuenta.')
  if (nombres.some((n) => n === '')) throw new Error('Cada cuenta necesita un nombre.')
  if (new Set(nombres.map((n) => n.toLowerCase())).size !== nombres.length) {
    throw new Error('Dos cuentas tienen el mismo nombre. Cámbiale uno.')
  }

  const existentes = new Map(datos.cuentas.map((c) => [c.id, c]))
  const idsFinales = new Set(edicion.filter((e) => e.id).map((e) => e.id as string))
  const quitadas = datos.cuentas.filter((c) => !idsFinales.has(c.id))
  const nuevas: CuentaRow[] = edicion
    .filter((e) => !e.id || !existentes.has(e.id))
    .map((e) => ({
      id: generarId(),
      nombre: e.nombre.trim(),
      tipo: e.tipo,
      saldo_inicial: Math.round(e.saldo),
      activo: true,
      bolsillo_fijo_id: '',
    }))
  const modificadas = edicion
    .filter((e) => e.id && existentes.has(e.id))
    .map((e) => ({ e, antes: existentes.get(e.id as string) as CuentaRow }))
    .filter(
      ({ e, antes }) =>
        antes.nombre !== e.nombre.trim() ||
        antes.tipo !== e.tipo ||
        (Number(antes.saldo_inicial) || 0) !== Math.round(e.saldo),
    )

  const total =
    edicion.reduce((a, e) => a + Math.round(e.saldo), 0)

  const pasos: Paso[] = []
  if (nuevas.length > 0) {
    pasos.push({
      nombre: 'agregar las cuentas nuevas',
      hacer: () => appendRows('Cuentas', nuevas),
      deshacer: () => deleteRowsByIds('Cuentas', nuevas.map((c) => c.id)),
      pendiente: 'Borra en Configuración → Cuentas las cuentas que quedaron de más.',
    })
  }
  if (modificadas.length > 0) {
    pasos.push({
      nombre: 'actualizar tus cuentas',
      hacer: () =>
        actualizarCamposPorId(
          'Cuentas',
          modificadas.map(({ e }) => ({
            id: e.id as string,
            valores: { nombre: e.nombre.trim(), tipo: e.tipo, saldo_inicial: Math.round(e.saldo) },
          })),
        ),
      deshacer: () =>
        actualizarCamposPorId(
          'Cuentas',
          modificadas.map(({ antes }) => ({
            id: antes.id,
            valores: {
              nombre: antes.nombre,
              tipo: antes.tipo,
              saldo_inicial: Number(antes.saldo_inicial) || 0,
            },
          })),
        ),
      pendiente: 'Revisa en Configuración → Cuentas los nombres y saldos.',
    })
  }
  if (quitadas.length > 0) {
    pasos.push({
      nombre: 'quitar las cuentas que no usas',
      hacer: () => deleteRowsByIds('Cuentas', quitadas.map((c) => c.id)),
      deshacer: () => reinsertarSiFaltan('Cuentas', quitadas),
      pendiente: 'Vuelve a crear en Configuración → Cuentas las cuentas que quitaste.',
    })
  }
  // Si los bolsillos siguen siendo los del asistente, el saldo de hoy se reparte
  // de una vez: así cuentas y bolsillos cuadran siempre, también si se cierra aquí.
  if (permisoBolsillos(datos) === 'permitido') {
    const repartir = pasosSaldoBolsillos(datos.bolsillos, total, destinoDesdeConfig(datos.config))
    if (repartir.length > 0) {
      pasos.push(...repartir)
      // Estos saldos los dejó el asistente: la pantalla 3 sigue pudiendo rehacerlos.
      pasos.push({
        nombre: 'guardar tu avance',
        hacer: () => upsertConfig(CLAVES_ONBOARDING.bolsillosOk, 'true'),
      })
    }
  }
  pasos.push({
    nombre: 'guardar tu avance',
    hacer: () => upsertConfig(CLAVES_ONBOARDING.cuentasOk, 'true'),
  })

  await ejecutarConCompensacion(pasos)
  return 'ok'
}

/**
 * Paso 3: deja los bolsillos de la plantilla (reemplaza el bolsillo sembrado y
 * agrega los demás, con ids nuevos y los colores de la app) y reparte el saldo
 * de hoy según el destino elegido para que todo cuadre al peso. Devuelve
 * 'personalizado' (sin escribir) si los bolsillos ya no son los de la semilla.
 */
export async function aplicarPlantilla(
  datos: DatosHoja,
  id: IdPlantilla,
  destino: DestinoConfig,
): Promise<PermisoPaso | 'ok'> {
  if (permisoBolsillos(datos) !== 'permitido') return 'personalizado'

  const plantilla = plantillaPorId(id)
  const total = totalSaldos(datos.cuentas)
  const pasos: Paso[] = []

  if (mismaEstructura(datos.bolsillos, plantilla)) {
    // Ya están los bolsillos de la plantilla: solo se recalcula el saldo.
    pasos.push(...pasosSaldoBolsillos(datos.bolsillos, total, destino))
  } else {
    const base = bolsillosDePlantilla(plantilla, generarId)
    const reparto = repartirSaldo(total, base, aDestinoSaldo(destino, base))
    const nuevos: BolsilloRow[] = base.map((b) => ({ ...b, saldo_inicial: reparto[b.id] }))
    const viejos = datos.bolsillos
    pasos.push(
      {
        nombre: 'crear los bolsillos nuevos',
        hacer: () => appendRows('Bolsillos', nuevos),
        deshacer: () => deleteRowsByIds('Bolsillos', nuevos.map((b) => b.id)),
        pendiente: 'Borra en Configuración → Bolsillos los bolsillos que quedaron repetidos.',
      },
      {
        nombre: 'quitar el bolsillo inicial',
        hacer: () => deleteRowsByIds('Bolsillos', viejos.map((b) => b.id)),
        deshacer: () => reinsertarSiFaltan('Bolsillos', viejos),
        pendiente: 'Revisa en Configuración → Bolsillos que no falte ni sobre ninguno.',
      },
    )
  }
  pasos.push(
    {
      nombre: 'guardar tu avance',
      hacer: async () => {
        await upsertConfig(CLAVES_ONBOARDING.bolsillosOk, 'true')
        await upsertConfig(CLAVES_ONBOARDING.destino, destinoAConfig(destino))
      },
    },
  )
  await ejecutarConCompensacion(pasos)
  return 'ok'
}

/** Marca de silencio para quien ya usaba la app: nunca se le muestra el asistente. */
export async function silenciarOnboarding(): Promise<void> {
  await upsertConfig(CLAVES_ONBOARDING.completo, 'true')
  await upsertConfig(CLAVES_ONBOARDING.checklistOculta, 'true')
}
