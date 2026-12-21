import { useFinanzas } from '@/lib/FinanzasContext'
import type { DatosHoja } from '@/lib/onboarding'

/** Datos de la hoja tal como están hoy en el store, en la forma que usa el asistente. */
export function useDatosHoja(): DatosHoja {
  const f = useFinanzas()
  return {
    bolsillos: f.bolsillos,
    cuentas: f.cuentas,
    categorias: f.categorias,
    movimientos: f.movimientos,
    gastosFijos: f.gastosFijos,
    config: f.config,
  }
}
