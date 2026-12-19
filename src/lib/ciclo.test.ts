import { describe, expect, it } from 'vitest'
import {
  cicloActual,
  cicloAtrasado,
  cicloCalendario,
  derivarCiclos,
  diasTipicosCiclo,
  etiquetasPeriodo,
  finEstimadoCiclo,
  leerConfigPeriodo,
  proximoPagoEstimado,
} from './ciclo'
import type { CategoriaRow, ConfigRow, MovimientoRow } from '@/types/sheets'

const d = (y: number, m: number, dia: number) => new Date(y, m - 1, dia)
const cfg = (...pares: [string, string][]): ConfigRow[] =>
  pares.map(([clave, valor]) => ({ clave, valor }))

function ingreso(fecha: string, extra: Partial<MovimientoRow> = {}): MovimientoRow {
  return {
    id: fecha + Math.random(),
    fecha,
    tipo: 'ingreso',
    monto: 1000,
    bolsillo_id: 'b1',
    bolsillo_destino_id: '',
    cuenta_id: 'c1',
    cuenta_destino_id: '',
    categoria_id: '',
    descripcion: '',
    gasto_fijo_id: '',
    origen: 'manual',
    conciliado: false,
    grupo_id: '',
    es_quincena: false,
    ...extra,
  } as MovimientoRow
}
const ancla = (fecha: string) => ingreso(fecha, { es_quincena: true })

const catQuincena: CategoriaRow = {
  id: 'cat-q',
  nombre: 'Quincena',
  tipo: 'ingreso',
  bolsillo_default_id: '',
}

describe('leerConfigPeriodo', () => {
  it('sin config => quincenal', () => {
    expect(leerConfigPeriodo()).toEqual({
      frecuencia: 'quincenal',
      diaPago: null,
      diasCicloOverride: null,
    })
  })
  it('valor desconocido => quincenal', () => {
    expect(leerConfigPeriodo(cfg(['ciclo', 'bimestral'])).frecuencia).toBe('quincenal')
  })
  it('dia_pago se valida según la frecuencia', () => {
    expect(leerConfigPeriodo(cfg(['ciclo', 'mensual'], ['dia_pago', '31'])).diaPago).toBe(31)
    expect(leerConfigPeriodo(cfg(['ciclo', 'mensual'], ['dia_pago', '0'])).diaPago).toBeNull()
    expect(leerConfigPeriodo(cfg(['ciclo', 'semanal'], ['dia_pago', '6'])).diaPago).toBe(6)
    expect(leerConfigPeriodo(cfg(['ciclo', 'semanal'], ['dia_pago', '7'])).diaPago).toBeNull()
    expect(leerConfigPeriodo(cfg(['ciclo', 'quincenal'], ['dia_pago', '5'])).diaPago).toBeNull()
    expect(leerConfigPeriodo(cfg(['ciclo', 'libre'], ['dia_pago', '5'])).diaPago).toBeNull()
  })
  it('dias_ciclo es un override opcional', () => {
    expect(leerConfigPeriodo(cfg(['dias_ciclo', '10'])).diasCicloOverride).toBe(10)
    expect(leerConfigPeriodo(cfg(['dias_ciclo', 'x'])).diasCicloOverride).toBeNull()
  })
})

describe('etiquetas y días típicos', () => {
  it('etiquetas', () => {
    expect(etiquetasPeriodo('quincenal').singular).toBe('quincena')
    expect(etiquetasPeriodo('mensual').plural).toBe('meses')
    expect(etiquetasPeriodo('semanal').singular).toBe('semana')
    expect(etiquetasPeriodo('libre').singular).toBe('mes')
  })
  it('días típicos', () => {
    expect([
      diasTipicosCiclo('quincenal'),
      diasTipicosCiclo('mensual'),
      diasTipicosCiclo('semanal'),
      diasTipicosCiclo('libre'),
    ]).toEqual([15, 30, 7, 30])
  })
})

describe('cicloCalendario', () => {
  it('quincenal: 1–15 y 16–fin de mes', () => {
    expect(cicloCalendario(d(2026, 6, 10), 'quincenal')).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-15',
    })
    expect(cicloCalendario(d(2026, 6, 20), 'quincenal')).toMatchObject({
      inicio: '2026-06-16',
      fin: '2026-06-30',
    })
    expect(cicloCalendario(d(2026, 2, 20), 'quincenal').fin).toBe('2026-02-28')
  })
  it('mensual sin día de pago: mes calendario', () => {
    expect(cicloCalendario(d(2026, 6, 10), 'mensual')).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-30',
    })
  })
  it('mensual con día de pago', () => {
    expect(cicloCalendario(d(2026, 6, 10), 'mensual', 5)).toMatchObject({
      inicio: '2026-06-05',
      fin: '2026-07-04',
    })
    // antes del día de pago => ciclo que empezó el mes anterior
    expect(cicloCalendario(d(2026, 6, 3), 'mensual', 5)).toMatchObject({
      inicio: '2026-05-05',
      fin: '2026-06-04',
    })
  })
  it('mensual: día 31 se acota en meses de 30 días y en febrero', () => {
    expect(cicloCalendario(d(2026, 4, 30), 'mensual', 31)).toMatchObject({
      inicio: '2026-04-30',
      fin: '2026-05-30',
    })
    expect(cicloCalendario(d(2026, 2, 28), 'mensual', 31)).toMatchObject({
      inicio: '2026-02-28',
      fin: '2026-03-30',
    })
    // año bisiesto
    expect(cicloCalendario(d(2028, 2, 29), 'mensual', 31).inicio).toBe('2028-02-29')
    // enero 31 -> el ciclo termina el 27 feb (28 feb es el siguiente pago)
    expect(cicloCalendario(d(2026, 2, 10), 'mensual', 31)).toMatchObject({
      inicio: '2026-01-31',
      fin: '2026-02-27',
    })
  })
  it('semanal: lunes–domingo por defecto', () => {
    // 2026-06-10 es miércoles
    expect(cicloCalendario(d(2026, 6, 10), 'semanal')).toMatchObject({
      inicio: '2026-06-08',
      fin: '2026-06-14',
    })
    // domingo pertenece a la semana que empezó el lunes anterior
    expect(cicloCalendario(d(2026, 6, 14), 'semanal').inicio).toBe('2026-06-08')
  })
  it('semanal con día de pago (viernes = 5)', () => {
    expect(cicloCalendario(d(2026, 6, 10), 'semanal', 5)).toMatchObject({
      inicio: '2026-06-05',
      fin: '2026-06-11',
    })
    // hoy es el día de pago
    expect(cicloCalendario(d(2026, 6, 12), 'semanal', 5).inicio).toBe('2026-06-12')
  })
  it('libre: mes calendario', () => {
    expect(cicloCalendario(d(2026, 6, 10), 'libre')).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-30',
    })
  })
})

describe('finEstimadoCiclo (corrección del off-by-one)', () => {
  it('quincenal dura 15 días: inicio + 14', () => {
    expect(finEstimadoCiclo('2026-06-01', 'quincenal')).toBe('2026-06-15')
    expect(finEstimadoCiclo('2026-06-16', 'quincenal')).toBe('2026-06-30')
  })
  it('semanal dura 7 días: inicio + 6', () => {
    expect(finEstimadoCiclo('2026-06-08', 'semanal')).toBe('2026-06-14')
  })
  it('mensual: un mes menos un día, según calendario', () => {
    expect(finEstimadoCiclo('2026-06-05', 'mensual')).toBe('2026-07-04')
    expect(finEstimadoCiclo('2026-01-01', 'mensual')).toBe('2026-01-31')
    expect(finEstimadoCiclo('2026-02-01', 'mensual')).toBe('2026-02-28')
  })
  it('dias_ciclo como override: n días de duración', () => {
    expect(finEstimadoCiclo('2026-06-01', 'quincenal', 10)).toBe('2026-06-10')
  })
})

describe('cicloActual con ingresos ancla', () => {
  const movs = [ancla('2026-06-01'), ancla('2026-06-16')]

  it('termina el día antes del siguiente ancla', () => {
    expect(cicloActual(movs, d(2026, 6, 10))).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-15',
    })
  })
  it('sin siguiente ancla usa el fin estimado (15 días exactos)', () => {
    expect(cicloActual([ancla('2026-06-16')], d(2026, 6, 20))).toMatchObject({
      inicio: '2026-06-16',
      fin: '2026-06-30',
    })
  })
  it('mensual anclado', () => {
    const c = cfg(['ciclo', 'mensual'])
    expect(cicloActual([ancla('2026-06-05')], d(2026, 6, 20), [], c)).toMatchObject({
      inicio: '2026-06-05',
      fin: '2026-07-04',
    })
  })
  it('semanal anclado', () => {
    const c = cfg(['ciclo', 'semanal'])
    expect(cicloActual([ancla('2026-06-05')], d(2026, 6, 8), [], c)).toMatchObject({
      inicio: '2026-06-05',
      fin: '2026-06-11',
    })
  })
  it('un ingreso extra (no ancla) nunca inicia un ciclo', () => {
    const m = [ancla('2026-06-01'), ingreso('2026-06-08')]
    expect(cicloActual(m, d(2026, 6, 10)).inicio).toBe('2026-06-01')
  })
  it('sin ancla cae al ciclo calendario de la frecuencia', () => {
    expect(cicloActual([], d(2026, 6, 20))).toMatchObject({
      inicio: '2026-06-16',
      fin: '2026-06-30',
    })
    expect(
      cicloActual([], d(2026, 6, 20), [], cfg(['ciclo', 'mensual'], ['dia_pago', '25'])),
    ).toMatchObject({ inicio: '2026-05-25', fin: '2026-06-24' })
  })
  it('un ancla futura no cuenta todavía', () => {
    expect(cicloActual([ancla('2026-06-25')], d(2026, 6, 10))).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-15',
    })
  })
})

describe('pago atrasado', () => {
  it('el ciclo sigue abierto con fin = hoy', () => {
    // ciclo quincenal iniciado el 1 jun termina el 15; hoy es 20 y no llegó pago
    const c = cicloActual([ancla('2026-06-01')], d(2026, 6, 20))
    expect(c.inicio).toBe('2026-06-01')
    expect(c.fin).toBe('2026-06-20')
  })
  it('semanal y mensual también', () => {
    expect(
      cicloActual([ancla('2026-06-01')], d(2026, 6, 20), [], cfg(['ciclo', 'semanal'])).fin,
    ).toBe('2026-06-20')
    expect(
      cicloActual([ancla('2026-05-01')], d(2026, 6, 20), [], cfg(['ciclo', 'mensual'])).fin,
    ).toBe('2026-06-20')
  })
  it('el último día del ciclo no se considera atrasado', () => {
    expect(cicloActual([ancla('2026-06-01')], d(2026, 6, 15)).fin).toBe('2026-06-15')
  })
})

describe("modo 'libre'", () => {
  const c = cfg(['ciclo', 'libre'])
  it('ignora los anclas', () => {
    expect(cicloActual([ancla('2026-06-10')], d(2026, 6, 20), [], c)).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-30',
    })
  })
  it('derivarCiclos: un ciclo por mes con movimientos + mes actual', () => {
    const r = derivarCiclos(
      [ingreso('2026-04-10'), ingreso('2026-04-20'), ingreso('2026-06-02')],
      d(2026, 6, 20),
      [],
      c,
    )
    expect(r.map((x) => x.inicio)).toEqual(['2026-04-01', '2026-06-01'])
    expect(r[1].fin).toBe('2026-06-30')
  })
  it('derivarCiclos: sin movimientos devuelve el mes actual', () => {
    expect(derivarCiclos([], d(2026, 6, 20), [], c)).toHaveLength(1)
  })
  it('derivarCiclos: máximo 12 meses', () => {
    const movs = Array.from({ length: 14 }, (_, i) =>
      ingreso(`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-05`),
    )
    expect(derivarCiclos(movs, d(2026, 2, 20), [], c)).toHaveLength(12)
  })
  it('no hay próximo pago estimado', () => {
    expect(proximoPagoEstimado([], d(2026, 6, 20), [], c)).toBeNull()
  })
})

describe('derivarCiclos con anclas', () => {
  it('sin anclas devuelve []', () => {
    expect(derivarCiclos([], d(2026, 6, 20))).toEqual([])
  })
  it('último ciclo llega hasta hoy', () => {
    const r = derivarCiclos([ancla('2026-06-01'), ancla('2026-06-16')], d(2026, 6, 20))
    expect(r.map((x) => [x.inicio, x.fin])).toEqual([
      ['2026-06-01', '2026-06-15'],
      ['2026-06-16', '2026-06-20'],
    ])
  })
})

describe('proximoPagoEstimado', () => {
  it('desde el ancla + duración típica', () => {
    expect(proximoPagoEstimado([ancla('2026-06-01')], d(2026, 6, 10))).toBe('2026-06-16')
    expect(
      proximoPagoEstimado([ancla('2026-06-05')], d(2026, 6, 10), [], cfg(['ciclo', 'mensual'])),
    ).toBe('2026-07-05')
  })
  it('con dia_pago usa la próxima ocurrencia', () => {
    expect(
      proximoPagoEstimado(
        [],
        d(2026, 6, 10),
        [],
        cfg(['ciclo', 'mensual'], ['dia_pago', '25']),
      ),
    ).toBe('2026-06-25')
    expect(
      proximoPagoEstimado([], d(2026, 6, 10), [], cfg(['ciclo', 'semanal'], ['dia_pago', '5'])),
    ).toBe('2026-06-12')
  })
})

describe('compatibilidad con hojas antiguas', () => {
  it('categoría "Quincena" sin es_quincena ancla el ciclo', () => {
    const m = [ingreso('2026-06-01', { categoria_id: 'cat-q' })]
    expect(cicloActual(m, d(2026, 6, 10), [catQuincena])).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-15',
    })
  })
  it('el nombre de categoría no distingue mayúsculas', () => {
    const cat = { ...catQuincena, nombre: '  QUINCENA ' }
    const m = [ingreso('2026-06-16', { categoria_id: 'cat-q' })]
    expect(cicloActual(m, d(2026, 6, 20), [cat]).inicio).toBe('2026-06-16')
  })
  it('egresos con categoría Quincena no anclan', () => {
    const m = [ingreso('2026-06-16', { categoria_id: 'cat-q', tipo: 'egreso' })]
    expect(cicloActual(m, d(2026, 6, 20), [catQuincena]).inicio).toBe('2026-06-16')
    // (sin ancla: respaldo calendario, que casualmente también es 16)
    expect(derivarCiclos(m, d(2026, 6, 20), [catQuincena])).toEqual([])
  })
  it('hoja sin clave `ciclo` y con dias_ciclo=15 se comporta como quincenal', () => {
    const c = cfg(['moneda', 'COP'], ['dias_ciclo', '15'])
    expect(cicloActual([ancla('2026-06-01')], d(2026, 6, 10), [], c)).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-15',
    })
  })
})

describe('cicloAtrasado', () => {
  it('true cuando el fin estimado pasó sin ancla nuevo', () => {
    expect(cicloAtrasado([ancla('2026-06-01')], d(2026, 6, 20))).toBe(true)
  })
  it('false dentro del ciclo, sin anclas o en libre', () => {
    expect(cicloAtrasado([ancla('2026-06-01')], d(2026, 6, 15))).toBe(false)
    expect(cicloAtrasado([], d(2026, 6, 20))).toBe(false)
    expect(
      cicloAtrasado([ancla('2026-06-01')], d(2026, 6, 20), [], cfg(['ciclo', 'libre'])),
    ).toBe(false)
  })
  it('false si ya llegó un ancla más reciente', () => {
    expect(
      cicloAtrasado([ancla('2026-06-01'), ancla('2026-06-18')], d(2026, 6, 20)),
    ).toBe(false)
  })
})
