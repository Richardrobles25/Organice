import { describe, expect, it } from 'vitest'
import {
  aInternacional,
  formatearNumero,
  leerTelefono,
  limpiarNumero,
  MEXICO,
  numeroCompleto,
  PAISES,
} from './telefono'

const EU = PAISES.find((p) => p.id === 'US')!
const GT = PAISES.find((p) => p.id === 'GT')!

describe('teléfono con clave de país', () => {
  it('solo deja dígitos y como máximo los del país', () => {
    expect(limpiarNumero('311-555-01ab98', MEXICO)).toBe('3115550198')
    expect(limpiarNumero('31155501989999', MEXICO)).toBe('3115550198')
    expect(limpiarNumero('5555 1234 99', GT)).toBe('55551234')
  })

  it('agrupa los dígitos mientras se escriben', () => {
    expect(formatearNumero('3115550198', MEXICO)).toBe('311 555 0198')
    expect(formatearNumero('3115', MEXICO)).toBe('311 5')
    expect(formatearNumero('55551234', GT)).toBe('5555 1234')
  })

  it('pide el número completo de su país y rechaza uno repetido', () => {
    expect(numeroCompleto({ pais: MEXICO, numero: '3115550198' })).toBe(true)
    expect(numeroCompleto({ pais: MEXICO, numero: '311555019' })).toBe(false)
    expect(numeroCompleto({ pais: MEXICO, numero: '0000000000' })).toBe(false)
    expect(numeroCompleto({ pais: GT, numero: '55551234' })).toBe(true)
  })

  it('lee números guardados o pegados, con o sin clave', () => {
    expect(leerTelefono('+523115550198')).toEqual({ pais: MEXICO, numero: '3115550198' })
    expect(leerTelefono('+1 305 555 0123')).toEqual({ pais: EU, numero: '3055550123' })
    expect(leerTelefono('+502 5555 1234')).toEqual({ pais: GT, numero: '55551234' })
    expect(leerTelefono('311 555 0123')).toEqual({ pais: MEXICO, numero: '3115550123' })
    expect(leerTelefono('523115550123')).toEqual({ pais: MEXICO, numero: '3115550123' })
    expect(leerTelefono('')).toEqual({ pais: MEXICO, numero: '' })
    // Un país elegido sin número todavía.
    expect(leerTelefono('+1')).toEqual({ pais: EU, numero: '' })
  })

  it('arma el formato internacional', () => {
    expect(aInternacional({ pais: MEXICO, numero: '3115550198' })).toBe('+523115550198')
    expect(aInternacional({ pais: EU, numero: '3055550123' })).toBe('+13055550123')
  })
})
