import { describe, expect, it } from 'vitest'
import {
  addDays,
  formatDays,
  formatDate,
  formatDateLong,
  formatDateTime,
  formatDayMonth,
  formatMonthYear,
  formatMoney,
  formatNumber,
  formatTime,
  isMexicoTimeZone,
  MEXICO_TIME_ZONES,
  parseDate,
  todayIn,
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

  it('formatea mes y año sin el día', () => {
    expect(formatMonthYear('2027-01-31')).toBe('enero 2027')
  })

  it('formatea la hora en 24 horas', () => {
    expect(formatTime('2027-02-14T01:00:00Z')).toBe('18:00')
    expect(formatTime('2027-02-14T07:05:00Z')).toBe('00:05')
  })

  it('formatea fecha y hora juntas', () => {
    expect(formatDateTime('2027-02-15T03:30:00Z')).toBe('14/02/2027 20:30')
  })

  it('muestra la hora del lugar del evento, no la de quien mira', () => {
    // El mismo instante: 02:00 UTC del 15 de febrero.
    const instante = '2027-02-15T02:00:00Z'
    expect(formatTime(instante, { timeZone: 'America/Mazatlan' })).toBe('19:00') // Tepic
    expect(formatTime(instante, { timeZone: 'America/Bahia_Banderas' })).toBe('20:00') // Nuevo Vallarta
    expect(formatTime(instante, { timeZone: 'America/Mexico_City' })).toBe('20:00') // Guadalajara
    expect(formatTime(instante, { timeZone: 'America/Cancun' })).toBe('21:00')
    expect(formatTime(instante, { timeZone: 'America/Tijuana' })).toBe('18:00')
    // En Cancún ya es otro día.
    expect(formatDate('2027-02-15T05:30:00Z', { timeZone: 'America/Cancun' })).toBe('15/02/2027')
    expect(formatDate('2027-02-15T05:30:00Z', { timeZone: 'America/Mazatlan' })).toBe('14/02/2027')
  })

  it('sin zona usa la de Tepic', () => {
    expect(formatTime('2027-02-15T02:00:00Z')).toBe(
      formatTime('2027-02-15T02:00:00Z', { timeZone: 'America/Mazatlan' }),
    )
  })

  it('un día del calendario es el mismo en cualquier zona', () => {
    expect(formatDate('2027-02-14', { timeZone: 'America/Cancun' })).toBe('14/02/2027')
    expect(formatDate('2027-02-14', { timeZone: 'America/Tijuana' })).toBe('14/02/2027')
  })

  it('rechaza una zona horaria que no existe', () => {
    expect(() => formatTime('2027-02-15T02:00:00Z', { timeZone: 'Hora/De_Tepic' })).toThrow(
      RangeError,
    )
  })

  it('rechaza fechas que no existen', () => {
    expect(() => formatDate('2027-02-30')).toThrow(RangeError)
    expect(() => formatDate('no es fecha')).toThrow(RangeError)
  })
})

describe('zonas horarias de México', () => {
  it('todas las zonas de la lista existen en el navegador', () => {
    for (const zona of MEXICO_TIME_ZONES) {
      expect(() => formatTime('2027-02-15T02:00:00Z', { timeZone: zona.id })).not.toThrow()
    }
  })

  it('reconoce cuáles son de México', () => {
    expect(isMexicoTimeZone('America/Cancun')).toBe(true)
    expect(isMexicoTimeZone('Europe/Madrid')).toBe(false)
  })

  it('calcula el día de hoy en cada lugar', () => {
    // 23:30 en Tepic del 14 = 06:30 UTC del 15.
    const ahora = new Date('2027-02-15T06:30:00Z')
    expect(todayIn({ timeZone: 'America/Mazatlan' }, ahora)).toBe('2027-02-14')
    expect(todayIn({ timeZone: 'America/Cancun' }, ahora)).toBe('2027-02-15')
    expect(todayIn({}, ahora)).toBe('2027-02-14')
  })
})

describe('RF-126 · varios días', () => {
  it('suma días y cruza meses y años', () => {
    expect(addDays('2027-02-27', 2)).toBe('2027-03-01')
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
  })
  it('escribe el rango con "a"', () => {
    expect(formatDays('2027-03-05')).toBe('05/03/2027')
    expect(formatDays('2027-03-05', 3)).toBe('05/03/2027 a 07/03/2027')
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
