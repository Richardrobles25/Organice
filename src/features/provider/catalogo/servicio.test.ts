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
  faltaPorHoras,
  textoHoras,
  horasQueVe,
  vecesPorEvento,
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

describe('RF-067 · apartar por horas', () => {
  const base = { ...servicioNuevo('mobiliario', { pct: 30, exige: true }), unidad: 'hora' as const }
  it('cobrar por hora basta: el cliente elige la hora, con un rango ya puesto', () => {
    expect(aDatos({ ...base, duracion: '3' }, false).porHoras).toEqual({
      desde: '10:00',
      hasta: '18:00',
      entre: 60,
      maximoAlDia: null,
      cada: 30,
    })
    // Quien no cobra por hora sigue con sus horarios fijos.
    expect(aDatos({ ...base, duracion: '3', unidad: 'fijo' }, false).porHoras).toBeNull()
  })
  it('el evento vale el precio por sus horas y no lleva paquetes', () => {
    expect(vecesPorEvento({ ...base, duracion: '3' })).toBe(3)
    expect(vecesPorEvento({ ...base, duracion: '' })).toBe(1)
    expect(vecesPorEvento({ ...base, unidad: 'fijo', duracion: '6' })).toBe(1)
    const v = { ...base, duracion: '3', paquetes: [{ servicio: 'otro', descuento: '10' }] }
    expect(aDatos(v, false).paquetes).toEqual([])
    expect(aDatos({ ...v, unidad: 'fijo' }, false).paquetes).toHaveLength(1)
  })
  it('pide las horas que se rentan y un rango en orden', () => {
    const v = { ...base, horaDesde: '10:00', horaHasta: '18:00' }
    expect(faltaPorHoras(v)).toMatch(/cuántas horas/)
    expect(faltaPorHoras({ ...v, duracion: '4', horaHasta: '09:00' })).toMatch(
      /después de la primera/,
    )
    expect(faltaPorHoras({ ...v, duracion: '4' })).toBeNull()
    expect(faltaEnTarifas({ ...v, normal: '500' })).toMatch(/^Por horas/)
    // Solo aplica si cobra por hora.
    expect(faltaPorHoras({ ...v, unidad: 'fijo' })).toBeNull()
  })
  it('guarda el rango y apaga los varios días', () => {
    const v = {
      ...base,
      duracion: '4',
      horaDesde: '10:00',
      horaHasta: '18:00',
      entreEventos: '30',
      cadaCuanto: '120',
      maximoAlDia: 3,
      variosDias: true,
      diasMax: '3',
    }
    expect(aDatos(v, false).porHoras).toEqual({
      desde: '10:00',
      hasta: '18:00',
      entre: 30,
      maximoAlDia: 3,
      cada: 120,
    })
    expect(aDatos(v, false).variosDias).toEqual({ max: 1, descuento: null, desde: null })
  })
  it('enseña las horas que verá el cliente, sin pasarse de la última', () => {
    const v = { horaDesde: '10:00', horaHasta: '12:30', cadaCuanto: '60' }
    expect(horasQueVe(v)).toEqual(['10:00', '11:00', '12:00'])
    expect(horasQueVe({ ...v, cadaCuanto: '30' })).toHaveLength(6)
    expect(horasQueVe({ ...v, horaHasta: '10:00' })).toEqual(['10:00'])
    expect(horasQueVe({ ...v, cadaCuanto: '45' })).toEqual(['10:00', '10:45', '11:30', '12:15'])
    // A medio escribir no hay lista, y no se puede guardar.
    for (const mal of ['', '0', '4', '721']) {
      expect(horasQueVe({ ...v, cadaCuanto: mal })).toEqual([])
      expect(faltaPorHoras({ ...base, ...v, duracion: '3', cadaCuanto: mal })).toMatch(
        /de 5 minutos a 12 horas/,
      )
    }
  })
  it('las horas se leen como lo que se renta, no como mínimo', () => {
    expect(textoHoras({ ...base, duracion: '4' })).toBe('4 horas')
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
