import { describe, expect, it } from 'vitest'
import { cambiosDePrecio, explicarCambio, vecesPrecio, type Tarifa } from './tarifas'

// RF-062 · Por qué una fecha cuesta distinto.

const normal: Tarifa = {
  temporada: null,
  desde: null,
  hasta: null,
  cadaAnio: false,
  dias: null,
  unidad: 'fijo',
  monto: 5000,
}
const navidad: Tarifa = {
  ...normal,
  temporada: 'Navidad',
  desde: '2026-12-25',
  hasta: '2026-12-25',
  cadaAnio: true,
  monto: 6000,
}
const finde: Tarifa = { ...normal, temporada: 'Fines de semana', dias: [5, 6, 0], monto: 7000 }

const explica = (tarifas: Tarifa[], dias: string[]) =>
  cambiosDePrecio(tarifas, dias).map((c) => explicarCambio(c, dias.length))

describe('por qué cambia el precio', () => {
  it('dice el nombre del día, lo que cuesta y el precio normal', () => {
    expect(explica([normal, navidad], ['2027-12-25'])).toEqual([
      {
        titulo: 'Esta fecha tiene otro precio: Navidad',
        texto: 'El proveedor cobra $6,000 el 25 de diciembre. Su precio normal es $5,000.',
      },
    ])
  })

  it('no dice nada en un día de precio normal', () => {
    expect(explica([normal, navidad], ['2026-12-23'])).toEqual([])
    expect(explica([normal, { ...navidad, monto: 5000 }], ['2026-12-25'])).toEqual([])
  })

  it('la fecha le gana al día de la semana, como en la base', () => {
    // El 25 de diciembre de 2026 es viernes.
    expect(explica([normal, finde, navidad], ['2026-12-25'])[0].titulo).toContain('Navidad')
  })

  it('en varios días junta los que cambian por la misma razón', () => {
    const dias = ['2027-01-07', '2027-01-08', '2027-01-09']
    const [c, ...mas] = explica([normal, finde], dias)
    expect(mas).toEqual([])
    expect(c.titulo).toBe('2 de tus días tienen otro precio: Fines de semana')
    expect(c.texto).toContain('de viernes a domingo')
  })

  it('sin nombre también se explica, con la unidad en que se cobra', () => {
    const martes: Tarifa = { ...normal, unidad: 'persona', dias: [2], monto: 200 }
    const [c] = explica([{ ...normal, unidad: 'persona', monto: 250 }, martes], ['2027-01-05'])
    expect(c.titulo).toBe('Esta fecha tiene otro precio')
    expect(c.texto).toBe(
      'El proveedor cobra $200 por persona los martes. Su precio normal es $250 por persona.',
    )
  })

  it('multiplica por invitados o por las horas del turno, también si pasa de medianoche', () => {
    expect(vecesPrecio('persona', 150)).toBe(150)
    expect(vecesPrecio('fijo', 150)).toBe(1)
    expect(vecesPrecio('hora', 150)).toBeNull()
    expect(vecesPrecio('hora', 150, { inicio: '20:00', fin: '01:30' })).toBe(5.5)
  })
})
