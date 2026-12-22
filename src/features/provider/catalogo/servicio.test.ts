import { describe, expect, it } from 'vitest'
import {
  erroresVariosDias,
  aDatos,
  aTarifa,
  diasDisponibles,
  DIRECCION_VACIA,
  faltaEnDireccion,
  faltaEnExcepcion,
  faltaEnTarifas,
  nuevaExcepcion,
  saldoValido,
  servicioNuevo,
  sugerenciasIncluye,
  textoDireccion,
  faltaEnExtra,
  nuevoExtra,
} from './servicio'

// Bloque B1 · RF-062 y RF-063: dirección por campos, excepciones con nombre, sugerencias y paquetes.

const direccion = {
  calle: 'Av. Hidalgo',
  numero: '234',
  interior: '',
  colonia: 'Centro',
  cp: '63000',
  municipio: 'Tepic',
  estado: 'Nayarit',
}

describe('dirección del lugar', () => {
  it('pide lo que falta y el código postal de 5 números', () => {
    expect(faltaEnDireccion(DIRECCION_VACIA)).toMatch(/^Falta la calle, el número, la colonia/)
    expect(faltaEnDireccion({ ...direccion, cp: '630' })).toBe('El código postal lleva 5 números.')
    expect(faltaEnDireccion(direccion)).toBeNull()
  })

  it('arma el mismo texto que la base (es la llave de los permisos por lugar)', () => {
    expect(textoDireccion(direccion)).toBe(
      'Av. Hidalgo 234, Col. Centro, C.P. 63000, Tepic, Nayarit',
    )
    expect(textoDireccion({ ...direccion, interior: 'Local 4' })).toBe(
      'Av. Hidalgo 234, int. Local 4, Col. Centro, C.P. 63000, Tepic, Nayarit',
    )
  })
})

describe('excepciones, sugerencias y paquetes', () => {
  it('las opciones de días se adaptan a las fechas', () => {
    const ids = (d: string, h: string) => diasDisponibles(d, h).map((x) => x.id)
    // Lunes 15 al miércoles 17 de marzo de 2027: no llega al jueves ni al fin de semana.
    expect(ids('2027-03-15', '2027-03-17')).toEqual(['todos'])
    // Jueves 18 al domingo 21: sí caben "Vie a dom" y "Sáb y dom".
    expect(ids('2027-03-18', '2027-03-21')).toEqual(['todos', 'vie-dom', 'sab-dom'])
    // Una semana o más, o sin fechas: todas.
    expect(ids('2027-03-15', '2027-03-21')).toHaveLength(4)
    expect(ids('', '')).toHaveLength(4)
  })

  it('un solo día no lleva días de la semana', () => {
    const x = nuevaExcepcion({
      nombre: '14',
      desde: '2027-02-14',
      hasta: '2027-02-14',
      dias: 'lun-jue',
      monto: '9000',
    })
    expect(aTarifa(x, 'fijo').dias).toBeNull()
    expect(aTarifa({ ...x, hasta: '2027-02-20' }, 'fijo').dias).toEqual([1, 2, 3, 4])
  })

  it('una excepción necesita nombre', () => {
    const x = nuevaExcepcion({ desde: '2027-02-14', hasta: '2027-02-14', monto: '9000' })
    expect(faltaEnExcepcion(x)).toMatch(/Ponle un nombre/)
    expect(faltaEnExcepcion({ ...x, nombre: '14 de febrero' })).toBeNull()
  })

  it('las sugerencias de "¿Qué incluye?" nunca se acaban', () => {
    const muchas = sugerenciasIncluye('pasteleria', [], 100)
    expect(sugerenciasIncluye('pasteleria', muchas.slice(0, -3))).toHaveLength(3)
    expect(sugerenciasIncluye('salones', ['Mesas y sillas'])).not.toContain('Mesas y sillas')
    expect(sugerenciasIncluye('salones', ['mesas y sillas'])).toHaveLength(5)
  })

  it('el descuento de un paquete va de 1 % a 30 %', () => {
    const s = { ...servicioNuevo('salones', { pct: 30, exige: true }), normal: '15000' }
    expect(faltaEnTarifas({ ...s, paquetes: [{ servicio: 'b', descuento: '10' }] })).toBeNull()
    expect(faltaEnTarifas({ ...s, paquetes: [{ servicio: 'b', descuento: '40' }] })).toMatch(
      /1 % a 30 %/,
    )
  })
})

describe('RF-063 · cargos extra', () => {
  const base = { ...servicioNuevo('salones', { pct: 30, exige: true }), normal: '15000' }
  const hora = nuevoExtra({ nombre: 'Hora extra', precio: '800' })
  it('piden nombre, precio y un máximo de 1 a 50, sin repetirse', () => {
    expect(faltaEnExtra(hora)).toBeNull()
    expect(faltaEnExtra({ ...hora, nombre: '' })).toMatch(/nombre/)
    expect(faltaEnExtra({ ...hora, precio: '' })).toMatch(/precio/)
    expect(faltaEnExtra({ ...hora, maximo: '0' })).toMatch(/1 a 50/)
    const otra = nuevoExtra({ nombre: ' hora EXTRA', precio: '900' })
    expect(faltaEnExtra(otra, [hora, otra])).toMatch(/mismo nombre|ese nombre/)
    expect(faltaEnTarifas({ ...base, extras: [{ ...hora, precio: '' }] })).toMatch(/^Hora extra:/)
  })
  it('se guardan como números y, si no se pudieron leer, no se tocan', () => {
    expect(aDatos({ ...base, extras: [hora] }, false).extras).toEqual([
      { nombre: 'Hora extra', precio: 800, maximo: 1 },
    ])
    expect(aDatos({ ...base, extras: [] }, false).extras).toEqual([])
    expect(aDatos({ ...base, extras: null }, false)).not.toHaveProperty('extras')
  })
})

describe('RF-126 · rentar varios días seguidos', () => {
  const base = servicioNuevo('salones', { pct: 30, exige: true })
  it('empieza en un solo día y así se guarda', () => {
    expect(base.variosDias).toBe(false)
    expect(aDatos(base, false).variosDias).toEqual({ max: 1, descuento: null, desde: null })
  })
  it('revisa el máximo y el descuento', () => {
    const v = { ...base, variosDias: true, diasMax: '5', descuentoDias: '', descuentoDesde: '' }
    expect(erroresVariosDias(v)).toEqual({})
    expect(erroresVariosDias({ ...v, diasMax: '1' }).max).toBe('De 2 a 30 días')
    expect(erroresVariosDias({ ...v, descuentoDias: '60', descuentoDesde: '3' }).descuento).toBe(
      'De 1 a 50 %',
    )
    expect(erroresVariosDias({ ...v, descuentoDias: '10', descuentoDesde: '6' }).desde).toBe(
      'De 2 a 5 días',
    )
    expect(faltaEnTarifas({ ...v, normal: '1000', diasMax: '' })).toMatch(/hasta cuántos días/)
  })
  it('guarda el máximo con su descuento', () => {
    const v = { ...base, variosDias: true, diasMax: '5', descuentoDias: '10', descuentoDesde: '3' }
    expect(aDatos(v, false).variosDias).toEqual({ max: 5, descuento: 10, desde: 3 })
  })
})

describe('plazo del saldo (regla P05)', () => {
  it('un servicio nuevo pide el saldo 3 días antes y lo manda al guardar', () => {
    const s = servicioNuevo('salones', { pct: 30, exige: true })
    expect(s.saldoDias).toBe('3')
    expect(aDatos({ ...s, saldoDias: '10' }, false).saldoDias).toBe(10)
  })

  it('acepta de 1 a 30 días; fuera de rango vuelve a 3', () => {
    expect(saldoValido('1')).toBe(true)
    expect(saldoValido('30')).toBe(true)
    expect(saldoValido('0')).toBe(false)
    expect(saldoValido('31')).toBe(false)
    expect(saldoValido('')).toBe(false)
    expect(
      aDatos({ ...servicioNuevo('salones', { pct: 30, exige: true }), saldoDias: '45' }, false)
        .saldoDias,
    ).toBe(3)
  })
})
