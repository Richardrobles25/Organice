import { describe, expect, it } from 'vitest'
import { claveHorario, conHorario } from './api'

describe('RF-067 · reservas por horas', () => {
  it('una reserva sin turno se nombra por su horario, en la zona del lugar', () => {
    const r = { turno: null, inicio: '2031-03-10T17:00:00Z', fin: '2031-03-10T21:00:00Z' }
    expect(conHorario(r, 'America/Mazatlan').turno).toBe('De 10:00 a 14:00')
  })
  it('una con turno se queda igual', () => {
    const r = { turno: 'Noche', inicio: '2031-03-10T17:00:00Z', fin: '2031-03-10T21:00:00Z' }
    expect(conHorario(r).turno).toBe('Noche')
  })
  it('otro horario libre se distingue de un turno', () => {
    const base = {
      day: '2031-03-10',
      shift_name: '',
      start_time: '',
      end_time: '',
      state: 'libre' as const,
    }
    expect(claveHorario({ ...base, shift_id: null, inicio: '15:30' })).toBe('hora:15:30')
    expect(claveHorario({ ...base, shift_id: 't1' })).toBe('t1')
  })
})
