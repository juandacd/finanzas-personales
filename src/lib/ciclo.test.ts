import { describe, expect, it } from 'vitest'
import {
  cicloActual,
  cicloAtrasado,
  cicloCalendario,
  agregarRegimen,
  derivarCiclos,
  estadoPagoEsperado,
  fechasAnclaPago,
  diasTipicosCiclo,
  etiquetasPeriodo,
  finEstimadoCiclo,
  leerConfigPeriodo,
  leerHistorial,
  quitarRegimen,
  regimenEn,
  serializarHistorial,
  type Regimen,
  proximoPagoEstimado,
  ventanaPagoDias,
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

const parte = (fecha: string, extra: Partial<MovimientoRow> = {}) =>
  ingreso(fecha, { es_quincena: true, ...extra })

describe('ventanaPagoDias', () => {
  it('por defecto: quincenal 5, mensual 7, semanal 2, libre 7 (tope)', () => {
    expect(ventanaPagoDias()).toBe(5)
    expect(ventanaPagoDias(cfg(['ciclo', 'mensual']))).toBe(7)
    expect(ventanaPagoDias(cfg(['ciclo', 'semanal']))).toBe(2)
    expect(ventanaPagoDias(cfg(['ciclo', 'libre']))).toBe(7)
  })
  it('ventana_pago_dias configurada (si es válida)', () => {
    expect(ventanaPagoDias(cfg(['ventana_pago_dias', '3']))).toBe(3)
    expect(ventanaPagoDias(cfg(['ventana_pago_dias', '0']))).toBe(0)
    expect(ventanaPagoDias(cfg(['ventana_pago_dias', 'x']))).toBe(5)
    expect(ventanaPagoDias(cfg(['ventana_pago_dias', '-2']))).toBe(5)
  })
})

describe('agrupación de anclas en eventos de pago', () => {
  const mensual = cfg(['ciclo', 'mensual'])

  it('dos cuentas el mismo día = un solo ciclo', () => {
    const m = [
      parte('2026-06-30', { cuenta_id: 'banco' }),
      parte('2026-06-30', { cuenta_id: 'bonos' }),
    ]
    expect(derivarCiclos(m, d(2026, 7, 10), [], mensual)).toHaveLength(1)
    expect(fechasAnclaPago(m, [], mensual)).toEqual(['2026-06-30'])
  })
  it('segunda parte 2 días después = un solo ciclo, con la fecha más temprana', () => {
    const m = [parte('2026-06-30'), parte('2026-07-02')]
    expect(derivarCiclos(m, d(2026, 7, 10), [], mensual).map((c) => c.inicio)).toEqual([
      '2026-06-30',
    ])
    expect(cicloActual(m, d(2026, 7, 10), [], mensual).inicio).toBe('2026-06-30')
  })
  it('segunda parte fuera de la ventana = ciclo nuevo', () => {
    // quincenal: ventana 5; 6 días después ya es otro pago
    const m = [parte('2026-06-01'), parte('2026-06-07')]
    expect(fechasAnclaPago(m, [])).toEqual(['2026-06-01', '2026-06-07'])
    expect(cicloActual(m, d(2026, 6, 10)).inicio).toBe('2026-06-07')
  })
  it('justo en el borde de la ventana todavía se une', () => {
    expect(fechasAnclaPago([parte('2026-06-01'), parte('2026-06-06')], [])).toEqual([
      '2026-06-01',
    ])
  })
  it('la ventana se mide desde el primer ancla del evento, no encadenada', () => {
    const m = [parte('2026-06-01'), parte('2026-06-05'), parte('2026-06-09')]
    expect(fechasAnclaPago(m, [])).toEqual(['2026-06-01', '2026-06-09'])
  })
  it('partes con el mismo grupo_id son un solo evento aunque excedan la ventana', () => {
    const m = [
      parte('2026-06-01', { grupo_id: 'g1' }),
      parte('2026-06-12', { grupo_id: 'g1' }),
    ]
    expect(fechasAnclaPago(m, [])).toEqual(['2026-06-01'])
    expect(derivarCiclos(m, d(2026, 6, 20)).map((c) => c.inicio)).toEqual(['2026-06-01'])
  })
  it('ventana_pago_dias configurada cambia la agrupación', () => {
    const m = [parte('2026-06-01'), parte('2026-06-04')]
    expect(fechasAnclaPago(m, [], cfg(['ventana_pago_dias', '2']))).toHaveLength(2)
    expect(fechasAnclaPago(m, [], cfg(['ventana_pago_dias', '3']))).toHaveLength(1)
  })
  it('anclas legacy sueltas no cambian', () => {
    const m = [
      ingreso('2026-06-01', { categoria_id: 'cat-q' }),
      ingreso('2026-06-16', { categoria_id: 'cat-q' }),
    ]
    expect(fechasAnclaPago(m, [catQuincena])).toEqual(['2026-06-01', '2026-06-16'])
  })
  it('quincenal: anclas separadas 15 días nunca se unen', () => {
    expect(fechasAnclaPago([parte('2026-06-01'), parte('2026-06-16')], [])).toHaveLength(2)
    expect(fechasAnclaPago([parte('2026-06-16'), parte('2026-07-01')], [])).toHaveLength(2)
  })
  it('libre sigue ignorando los anclas', () => {
    const m = [parte('2026-06-10'), parte('2026-06-12')]
    expect(cicloActual(m, d(2026, 6, 20), [], cfg(['ciclo', 'libre'])).inicio).toBe('2026-06-01')
  })
})

describe('estadoPagoEsperado', () => {
  it('a tiempo', () => {
    expect(estadoPagoEsperado([parte('2026-06-01')], d(2026, 6, 10))).toEqual({
      fechaEsperada: '2026-06-16',
      diasAtraso: 0,
      estado: 'a_tiempo',
    })
    // el mismo día esperado todavía no cuenta como atraso
    expect(estadoPagoEsperado([parte('2026-06-01')], d(2026, 6, 16)).estado).toBe('a_tiempo')
  })
  it('1 día tarde: en tolerancia', () => {
    expect(estadoPagoEsperado([parte('2026-06-01')], d(2026, 6, 17))).toEqual({
      fechaEsperada: '2026-06-16',
      diasAtraso: 1,
      estado: 'en_tolerancia',
    })
  })
  it('hasta la ventana inclusive es tolerancia; después, atrasado', () => {
    expect(estadoPagoEsperado([parte('2026-06-01')], d(2026, 6, 21)).estado).toBe('en_tolerancia')
    expect(estadoPagoEsperado([parte('2026-06-01')], d(2026, 6, 22))).toMatchObject({
      diasAtraso: 6,
      estado: 'atrasado',
    })
  })
  it('el ciclo sigue abierto (fin = hoy) en tolerancia y atrasado', () => {
    const m = [parte('2026-06-01')]
    expect(cicloActual(m, d(2026, 6, 17)).fin).toBe('2026-06-17')
    expect(cicloActual(m, d(2026, 6, 25)).fin).toBe('2026-06-25')
  })
  it('pago registrado con fecha pasada (fecha real de llegada)', () => {
    // hoy 18 jun; el usuario registra el pago que llegó el 16
    const m = [parte('2026-06-01'), parte('2026-06-16')]
    expect(cicloActual(m, d(2026, 6, 18)).inicio).toBe('2026-06-16')
    expect(estadoPagoEsperado(m, d(2026, 6, 18))).toEqual({
      fechaEsperada: '2026-07-01',
      diasAtraso: 0,
      estado: 'a_tiempo',
    })
  })
  it('sin ancla todavía: no aplica', () => {
    const r = estadoPagoEsperado([], d(2026, 6, 10))
    expect(r.estado).toBe('no_aplica')
    expect(r.diasAtraso).toBe(0)
    expect(r.fechaEsperada).toBe('2026-06-16')
  })
  it('libre: no aplica y sin fecha', () => {
    expect(
      estadoPagoEsperado([parte('2026-06-01')], d(2026, 6, 20), [], cfg(['ciclo', 'libre'])),
    ).toEqual({ fechaEsperada: null, diasAtraso: 0, estado: 'no_aplica' })
  })
  it('mensual con dia_pago: pago tardío o adelantado espera el siguiente día de pago', () => {
    const c = cfg(['ciclo', 'mensual'], ['dia_pago', '30'])
    // llegó el 2 jul (tarde): siguiente esperado 30 jul
    expect(estadoPagoEsperado([parte('2026-07-02')], d(2026, 7, 10), [], c).fechaEsperada).toBe(
      '2026-07-30',
    )
    // llegó el 28 jun (adelantado): el siguiente es 30 jul, no el 30 jun
    expect(estadoPagoEsperado([parte('2026-06-28')], d(2026, 6, 29), [], c).fechaEsperada).toBe(
      '2026-07-30',
    )
    // el ciclo arranca en el pago real, no en el día configurado
    expect(cicloActual([parte('2026-07-02')], d(2026, 7, 10), [], c).inicio).toBe('2026-07-02')
  })
  it('semanal con dia_pago (viernes)', () => {
    const c = cfg(['ciclo', 'semanal'], ['dia_pago', '5'])
    // pagado el sábado 6 (tarde) -> siguiente viernes 12
    expect(estadoPagoEsperado([parte('2026-06-06')], d(2026, 6, 8), [], c)).toMatchObject({
      fechaEsperada: '2026-06-12',
      estado: 'a_tiempo',
    })
    // el viernes 12 pasó sin pago: 1 día tarde, ventana semanal = 2
    expect(estadoPagoEsperado([parte('2026-06-06')], d(2026, 6, 13), [], c).estado).toBe(
      'en_tolerancia',
    )
    expect(estadoPagoEsperado([parte('2026-06-06')], d(2026, 6, 15), [], c).estado).toBe(
      'atrasado',
    )
  })
})

// ---------------------------------------------------------------------------
// Historial de regímenes
// ---------------------------------------------------------------------------

const reg = (
  desde: string,
  ciclo: Regimen['ciclo'],
  extra: Partial<Regimen> = {},
): Regimen => ({
  desde,
  ciclo,
  dia_pago: null,
  ventana_pago_dias: null,
  nota: '',
  ...extra,
})
const conHistorial = (h: Regimen[], ...pares: [string, string][]): ConfigRow[] =>
  cfg(['historial_ciclo', serializarHistorial(h)], ...pares)

describe('historial: lectura y utilidades', () => {
  it('sin historial, [] o JSON malformado => comportamiento legado', () => {
    const legado = cfg(['ciclo', 'mensual'], ['dia_pago', '5'])
    for (const raw of ['', '[]', 'no es json', '{"a":1}', '[1,"x",null]']) {
      const c = [...legado, { clave: 'historial_ciclo', valor: raw }]
      expect(leerHistorial(c)).toEqual([])
      expect(regimenEn(c, '2026-06-10')).toMatchObject({ frecuencia: 'mensual', diaPago: 5 })
      expect(cicloActual([parte('2026-06-05')], d(2026, 6, 10), [], c).fin).toBe('2026-07-04')
    }
  })
  it('ignora entradas inválidas, ordena y deja la última de cada fecha', () => {
    const raw = JSON.stringify([
      { desde: '2026-07-01', ciclo: 'quincenal' },
      { desde: 'ayer', ciclo: 'mensual' },
      { desde: '2026-01-01', ciclo: 'bimestral' },
      { desde: '2026-01-01', ciclo: 'mensual', dia_pago: 40 },
      { desde: '2026-01-01', ciclo: 'semanal', dia_pago: 5, nota: 'x' },
    ])
    const h = leerHistorial([{ clave: 'historial_ciclo', valor: raw }])
    expect(h.map((r) => [r.desde, r.ciclo, r.dia_pago])).toEqual([
      ['2026-01-01', 'semanal', 5],
      ['2026-07-01', 'quincenal', null],
    ])
  })
  it('agregarRegimen siembra 1900-01-01 desde las claves antiguas la primera vez', () => {
    const legado = cfg(['ciclo', 'mensual'], ['dia_pago', '30'])
    const h = agregarRegimen([], reg('2026-07-01', 'quincenal'), legado)
    expect(h.map((r) => r.desde)).toEqual(['1900-01-01', '2026-07-01'])
    expect(h[0]).toMatchObject({ ciclo: 'mensual', dia_pago: 30 })
    // ya con historial no vuelve a sembrar; misma fecha => reemplaza
    const h2 = agregarRegimen(h, reg('2026-07-01', 'semanal'), legado)
    expect(h2).toHaveLength(2)
    expect(h2[1].ciclo).toBe('semanal')
  })
  it('quitarRegimen y serializar (ida y vuelta)', () => {
    const h = [reg('1900-01-01', 'mensual'), reg('2026-07-01', 'quincenal', { nota: 'nuevo trabajo' })]
    expect(quitarRegimen(h, '2026-07-01')).toHaveLength(1)
    expect(quitarRegimen(h, '2000-01-01')).toHaveLength(2)
    expect(leerHistorial([{ clave: 'historial_ciclo', valor: serializarHistorial(h) }])).toEqual(h)
  })
  it('regimenEn: antes de la primera usa la primera; fechas futuras no aplican aún', () => {
    const c = conHistorial([reg('2026-03-01', 'mensual'), reg('2026-09-01', 'semanal')])
    expect(regimenEn(c, '2026-01-01').frecuencia).toBe('mensual')
    expect(regimenEn(c, '2026-08-31').frecuencia).toBe('mensual')
    expect(regimenEn(c, '2026-09-01').frecuencia).toBe('semanal')
  })
})

describe('historial: cambio de mensual a quincenal', () => {
  const c = conHistorial([reg('1900-01-01', 'mensual'), reg('2026-07-01', 'quincenal')])
  const movs = [
    parte('2026-04-05'),
    parte('2026-05-05'),
    parte('2026-06-05'),
    parte('2026-07-01'),
    parte('2026-07-16'),
  ]
  it('los ciclos viejos siguen siendo mensuales y los nuevos quincenales', () => {
    const r = derivarCiclos(movs, d(2026, 7, 20), [], c)
    expect(r.map((x) => [x.inicio, x.fin, x.frecuencia])).toEqual([
      ['2026-04-05', '2026-05-04', 'mensual'],
      ['2026-05-05', '2026-06-04', 'mensual'],
      ['2026-06-05', '2026-06-30', 'mensual'], // no pasa del día anterior al cambio
      ['2026-07-01', '2026-07-15', 'quincenal'],
      ['2026-07-16', '2026-07-20', 'quincenal'],
    ])
  })
  it('cicloActual usa el régimen de hoy', () => {
    expect(cicloActual(movs, d(2026, 7, 20), [], c)).toMatchObject({
      inicio: '2026-07-16',
      frecuencia: 'quincenal',
    })
  })
  it('sin pago real, el régimen nuevo arranca el día `desde`', () => {
    const r = derivarCiclos([parte('2026-06-05')], d(2026, 7, 10), [], c)
    expect(r.map((x) => [x.inicio, x.fin, x.frecuencia])).toEqual([
      ['2026-06-05', '2026-06-30', 'mensual'],
      ['2026-07-01', '2026-07-10', 'quincenal'],
    ])
  })
  it('un pago real dentro de la tolerancia del régimen nuevo se absorbe', () => {
    // ventana quincenal = 5: un pago el 4 jul no abre otro ciclo
    const r = derivarCiclos([parte('2026-06-05'), parte('2026-07-04')], d(2026, 7, 10), [], c)
    expect(r.filter((x) => x.frecuencia === 'quincenal').map((x) => x.inicio)).toEqual([
      '2026-07-01',
    ])
  })
})

describe('historial: cambio a libre a mitad de ciclo', () => {
  const c = conHistorial([reg('1900-01-01', 'mensual'), reg('2026-06-20', 'libre')])
  const movs = [parte('2026-06-05'), ingreso('2026-06-25'), ingreso('2026-07-03')]
  it('cierra el ciclo anterior el día antes del cambio', () => {
    expect(cicloActual(movs, d(2026, 6, 10), [], c)).toMatchObject({
      inicio: '2026-06-05',
      fin: '2026-06-19',
      frecuencia: 'mensual',
    })
  })
  it('el primer ciclo libre arranca en `desde` y luego son meses de calendario', () => {
    expect(cicloActual(movs, d(2026, 6, 25), [], c)).toMatchObject({
      inicio: '2026-06-20',
      fin: '2026-06-30',
      frecuencia: 'libre',
    })
    expect(cicloActual(movs, d(2026, 7, 10), [], c)).toMatchObject({
      inicio: '2026-07-01',
      fin: '2026-07-31',
      frecuencia: 'libre',
    })
    expect(derivarCiclos(movs, d(2026, 7, 10), [], c).map((x) => [x.inicio, x.fin, x.frecuencia])).toEqual([
      ['2026-06-05', '2026-06-19', 'mensual'],
      ['2026-06-20', '2026-06-30', 'libre'],
      ['2026-07-01', '2026-07-31', 'libre'],
    ])
  })
  it('los anclas fechados dentro del régimen libre se ignoran; los anteriores cuentan', () => {
    const m = [parte('2026-06-05'), parte('2026-06-28')]
    expect(fechasAnclaPago(m, [], c)).toEqual(['2026-06-05'])
  })
  it('estadoPagoEsperado no aplica en régimen libre', () => {
    expect(estadoPagoEsperado(movs, d(2026, 7, 10), [], c).estado).toBe('no_aplica')
  })
})

describe('historial: régimen con fecha futura', () => {
  const c = conHistorial([reg('1900-01-01', 'mensual'), reg('2026-08-01', 'quincenal')])
  it('antes de su fecha rige el anterior, y el ciclo no pasa del día previo al cambio', () => {
    const r = cicloActual([parte('2026-06-05')], d(2026, 7, 10), [], c)
    expect(r.frecuencia).toBe('mensual')
    expect(r.inicio).toBe('2026-06-05')
    expect(r.fin).toBe('2026-07-31')
    expect(leerConfigPeriodo(conHistorial([reg('1900-01-01', 'mensual'), reg('2999-01-01', 'semanal')])).frecuencia).toBe('mensual')
  })
  it('al llegar su fecha entra en vigor', () => {
    expect(cicloActual([parte('2026-06-05')], d(2026, 8, 3), [], c)).toMatchObject({
      inicio: '2026-08-01',
      fin: '2026-08-15',
      frecuencia: 'quincenal',
    })
  })
})

describe('historial: eventos de pago de varias partes en cada régimen', () => {
  const c = conHistorial([reg('1900-01-01', 'mensual'), reg('2026-08-01', 'quincenal')])
  it('régimen mensual: ventana 7', () => {
    expect(fechasAnclaPago([parte('2026-06-30'), parte('2026-07-05')], [], c)).toEqual([
      '2026-06-30',
    ])
  })
  it('régimen quincenal: ventana 5', () => {
    const m = [parte('2026-08-20'), parte('2026-08-25'), parte('2026-08-27')]
    expect(fechasAnclaPago(m, [], c)).toEqual(['2026-08-20', '2026-08-27'])
  })
  it('la ventana es la del régimen del PRIMER ancla del evento', () => {
    // 28 jul (mensual, ventana 7) y 4 ago (7 días después) => un evento
    expect(fechasAnclaPago([parte('2026-07-28'), parte('2026-08-04')], [], c)).toEqual([
      '2026-07-28',
    ])
  })
  it('ventana_pago_dias del régimen sobreescribe el valor por defecto', () => {
    const c2 = conHistorial([reg('1900-01-01', 'quincenal', { ventana_pago_dias: 1 })])
    expect(fechasAnclaPago([parte('2026-06-01'), parte('2026-06-03')], [], c2)).toHaveLength(2)
  })
})

describe('historial: pago atrasado a través de un cambio de régimen', () => {
  const c = conHistorial([reg('1900-01-01', 'quincenal'), reg('2026-07-01', 'mensual')])
  it('el ciclo viejo sigue abierto hasta el día antes del cambio', () => {
    // quincena del 1 jun sin pago nuevo: su fin estimado (15 jun) ya pasó
    expect(cicloActual([parte('2026-06-01')], d(2026, 6, 25), [], c)).toMatchObject({
      inicio: '2026-06-01',
      fin: '2026-06-30',
      frecuencia: 'quincenal',
    })
    expect(estadoPagoEsperado([parte('2026-06-01')], d(2026, 6, 25), [], c).estado).toBe(
      'atrasado',
    )
  })
  it('tras el cambio, el atraso se mide con el régimen nuevo', () => {
    const r = derivarCiclos([parte('2026-06-01')], d(2026, 7, 3), [], c)
    expect(r.map((x) => [x.inicio, x.fin, x.frecuencia])).toEqual([
      ['2026-06-01', '2026-06-30', 'quincenal'],
      ['2026-07-01', '2026-07-03', 'mensual'],
    ])
    expect(cicloActual([parte('2026-06-01')], d(2026, 7, 3), [], c).fin).toBe('2026-07-31')
  })
})

describe('Ciclo.frecuencia sin historial', () => {
  it('cada ciclo trae la frecuencia del régimen', () => {
    expect(cicloActual([], d(2026, 6, 10)).frecuencia).toBe('quincenal')
    expect(cicloActual([], d(2026, 6, 10), [], cfg(['ciclo', 'libre'])).frecuencia).toBe('libre')
    expect(derivarCiclos([parte('2026-06-01')], d(2026, 6, 10), [], cfg(['ciclo', 'semanal']))[0].frecuencia).toBe('semanal')
  })
})

describe('historial: volver a un trabajo fijo meses después', () => {
  const c = conHistorial([
    reg('1900-01-01', 'mensual'),
    reg('2026-03-01', 'libre'),
    reg('2026-07-01', 'mensual', { dia_pago: 28, nota: 'Empresa Y' }),
  ])
  const movs = [parte('2026-02-28'), ingreso('2026-04-10'), ingreso('2026-06-15'), parte('2026-07-28')]
  it('los tramos quedan etiquetados con su propio régimen', () => {
    const r = derivarCiclos(movs, d(2026, 8, 5), [], c)
    expect(r.map((x) => [x.inicio, x.fin, x.frecuencia])).toEqual([
      ['2026-02-28', '2026-02-28', 'mensual'],
      ['2026-03-01', '2026-03-31', 'libre'],
      ['2026-04-01', '2026-04-30', 'libre'],
      ['2026-06-01', '2026-06-30', 'libre'],
      ['2026-07-01', '2026-07-27', 'mensual'],
      ['2026-07-28', '2026-08-05', 'mensual'],
    ])
  })
  it('el ciclo actual es mensual de nuevo y arranca en el pago real', () => {
    expect(cicloActual(movs, d(2026, 8, 5), [], c)).toMatchObject({
      inicio: '2026-07-28',
      frecuencia: 'mensual',
    })
  })
})
