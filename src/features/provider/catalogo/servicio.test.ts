import { describe, expect, it } from 'vitest'
import {
  DIRECCION_VACIA,
  faltaEnDireccion,
  faltaEnExcepcion,
  faltaEnTarifas,
  nuevaExcepcion,
  servicioNuevo,
  sugerenciasIncluye,
  textoDireccion,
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
