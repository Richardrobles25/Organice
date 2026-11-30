import { describe, expect, it } from 'vitest'
import {
  formatDate,
  formatDateLong,
  formatDateTime,
  formatDayMonth,
  formatMoney,
  formatNumber,
  formatTime,
  parseDate,
} from './formato'

// Tepic está en UTC−7 todo el año. Estas pruebas pasan igual en cualquier zona horaria
// (GitHub Actions corre en UTC), porque las funciones siempre formatean en la hora de Tepic.

describe('fechas', () => {
  it('formatea DD/MM/AAAA', () => {
    expect(formatDate('2027-02-14')).toBe('14/02/2027')
    expect(formatDate(new Date('2027-02-14T19:00:00Z'))).toBe('14/02/2027')
  })

  it('un día del calendario (columna date) no cambia por la zona horaria', () => {
    expect(formatDate('2027-01-01')).toBe('01/01/2027')
    expect(formatDate('2026-12-31')).toBe('31/12/2026')
  })

  it('un instante se muestra en la hora de Tepic, aunque en UTC ya sea otro día', () => {
    // 02:00 UTC del 15 = 19:00 del 14 en Tepic.
    expect(formatDate('2027-02-15T02:00:00Z')).toBe('14/02/2027')
    expect(formatTime('2027-02-15T02:00:00Z')).toBe('19:00')
  })

  it('formatea la fecha larga sin coma', () => {
    expect(formatDateLong('2027-02-14')).toBe('domingo 14 de febrero de 2027')
    expect(formatDateLong('2027-02-13')).toBe('sábado 13 de febrero de 2027')
  })

  it('formatea día y mes', () => {
    expect(formatDayMonth('2027-02-14')).toBe('14 de febrero')
  })

  it('formatea la hora en 24 horas', () => {
    expect(formatTime('2027-02-14T01:00:00Z')).toBe('18:00')
    expect(formatTime('2027-02-14T07:05:00Z')).toBe('00:05')
  })

  it('formatea fecha y hora juntas', () => {
    expect(formatDateTime('2027-02-15T03:30:00Z')).toBe('14/02/2027 20:30')
  })

  it('rechaza fechas que no existen', () => {
    expect(() => formatDate('2027-02-30')).toThrow(RangeError)
    expect(() => formatDate('no es fecha')).toThrow(RangeError)
  })
})

describe('parseDate', () => {
  it('convierte lo que escribe la persona al formato de la base', () => {
    expect(parseDate('14/02/2027')).toBe('2027-02-14')
    expect(parseDate('1/2/2027')).toBe('2027-02-01')
    expect(parseDate('  14/02/2027 ')).toBe('2027-02-14')
  })

  it('devuelve null si la fecha no existe o está mal escrita', () => {
    expect(parseDate('31/02/2027')).toBeNull()
    expect(parseDate('29/02/2027')).toBeNull()
    expect(parseDate('2027-02-14')).toBeNull()
    expect(parseDate('14-02-2027')).toBeNull()
    expect(parseDate('')).toBeNull()
  })

  it('acepta el 29 de febrero en año bisiesto', () => {
    expect(parseDate('29/02/2028')).toBe('2028-02-29')
  })
})

describe('dinero', () => {
  it('formatea pesos con centavos', () => {
    expect(formatMoney(12500)).toBe('$12,500.00')
    expect(formatMoney(500)).toBe('$500.00')
    expect(formatMoney(0.5)).toBe('$0.50')
  })

  it('acepta montos que llegan como texto desde la base', () => {
    expect(formatMoney('18000.00')).toBe('$18,000.00')
  })

  it('formatea sin centavos para precios redondos', () => {
    expect(formatMoney(18000, { cents: false })).toBe('$18,000')
    expect(formatMoney(1234567, { cents: false })).toBe('$1,234,567')
  })

  it('rechaza montos inválidos', () => {
    expect(() => formatMoney('abc')).toThrow(RangeError)
  })
})

describe('números', () => {
  it('usa separador de miles y decimales opcionales', () => {
    expect(formatNumber(1250)).toBe('1,250')
    expect(formatNumber(4.8, 1)).toBe('4.8')
    expect(formatNumber('150')).toBe('150')
  })
})
