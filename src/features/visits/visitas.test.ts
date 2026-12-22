import { describe, expect, it } from 'vitest'
import { presentar } from '@/features/notifications/textos'
import { cuando, diaCorto, duracion } from './textos'

describe('textos de visitas', () => {
  it('dice el día y la hora', () => {
    expect(cuando('2027-01-02T10:30')).toBe('sábado 2 de enero de 2027 a las 10:30')
    expect(diaCorto('2027-01-02')).toEqual({ semana: 'sáb', numero: 2, mes: 'ene' })
  })

  it('dice cuánto dura', () => {
    expect(duracion(30)).toBe('30 minutos')
    expect(duracion(60)).toBe('1 hora')
    expect(duracion(90)).toBe('1 hora y media')
  })
})

describe('avisos de visitas', () => {
  const base = {
    negocio: 'Banquetes Doña Chuy',
    servicio: 'Paquete básico',
    cuando: '2027-01-02T10:30',
  }

  it('al proveedor le dice quién y cuándo, y lo lleva a ese día del calendario', () => {
    const p = presentar({
      type: 'visita_nueva',
      data: { ...base, cliente: 'María', enlace: '/proveedor/calendario?dia=2027-01-02' },
    })
    expect(p.titulo).toBe('María agendó una visita')
    expect(p.texto).toBe('Paquete básico, sábado 2 de enero a las 10:30.')
    expect(p.enlace).toBe('/proveedor/calendario?dia=2027-01-02')
  })

  it('al cliente le dice qué negocio la canceló y por qué', () => {
    const p = presentar({
      type: 'visita_cancelada',
      data: { ...base, motivo: 'Tenemos mantenimiento', enlace: '/visitas' },
    })
    expect(p.titulo).toBe('Banquetes Doña Chuy canceló tu visita')
    expect(p.texto).toBe('Era el sábado 2 de enero a las 10:30. Tenemos mantenimiento')
  })

  it('recuerda la visita un día antes', () => {
    expect(presentar({ type: 'visita_recordatorio', data: base }).titulo).toBe(
      'Mañana es tu visita',
    )
    expect(
      presentar({ type: 'visita_recordatorio', data: { ...base, cliente: 'María' } }).titulo,
    ).toBe('Mañana te visita María')
  })
})
