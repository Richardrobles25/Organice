import { describe, expect, it } from 'vitest'
import { lunesDeLaSemana, saludo } from './tiempo'

describe('inicio del proveedor', () => {
  it('saluda según la hora del negocio, no la de quien mira', () => {
    // 15:00 UTC = 08:00 en Tepic y 09:00 en Ciudad de México.
    const ahora = new Date('2026-12-02T15:00:00Z')
    expect(saludo('America/Mazatlan', ahora)).toBe('Buen día')
    expect(saludo('America/Mazatlan', new Date('2026-12-02T22:00:00Z'))).toBe('Buenas tardes')
    expect(saludo('America/Mazatlan', new Date('2026-12-03T04:00:00Z'))).toBe('Buenas noches')
  })

  it('la semana empieza el lunes', () => {
    // Miércoles 02/12/2026 → lunes 30/11/2026; domingo 06/12 → mismo lunes.
    expect(lunesDeLaSemana('America/Mazatlan', new Date('2026-12-02T18:00:00Z'))).toBe('2026-11-30')
    expect(lunesDeLaSemana('America/Mazatlan', new Date('2026-12-06T18:00:00Z'))).toBe('2026-11-30')
  })
})
