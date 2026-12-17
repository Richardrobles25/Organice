import { describe, expect, it } from 'vitest'
import type { ReservaProveedor } from './api'
import { estadoProveedor, grupoDe, horasHasta, lineaAccion, plazo, sinMulta } from './reservas'

const AHORA = new Date('2026-12-08T12:00:00Z').getTime()
const en = (h: number) => new Date(AHORA + h * 3_600_000).toISOString()

function reserva(cambios: Partial<ReservaProveedor> = {}): ReservaProveedor {
  return {
    id: 'r1',
    folio: 'R-1001',
    status: 'anticipo_pagado',
    servicio_id: 's1',
    servicio: 'Renta del salón',
    tipo_evento: 'Boda',
    cliente: 'Ana G.',
    dia: '2027-02-14',
    dias: 1,
    turno: 'Noche',
    inicio: en(24 * 60),
    fin: en(24 * 60 + 7),
    invitados: 150,
    total: 27_900,
    anticipo: 1_000,
    pagado: 1_000,
    anticipo_vence: null,
    saldo_vence: en(24 * 57),
    sin_multa_hasta: en(22),
    creada: en(-2),
    cancelo: null,
    cambio_pendiente: false,
    por_calificar: false,
    ...cambios,
  }
}

describe('plazos', () => {
  it('redondea las horas hacia arriba y no da negativos', () => {
    expect(horasHasta(en(21.2), AHORA)).toBe(22)
    expect(horasHasta(en(-1), AHORA)).toBe(0)
    expect(horasHasta(null, AHORA)).toBe(0)
  })
  it('pasa a días después de 48 horas', () => {
    expect(plazo(22)).toBe('22 h')
    expect(plazo(72)).toBe('3 días')
    expect(plazo(24 * 1.2 + 30)).toBe('2 días')
  })
})

describe('ventana sin multa (RF-070)', () => {
  it('dentro de las 24 h no hay multa', () => {
    expect(sinMulta(reserva(), AHORA)).toBe(true)
  })
  it('después de las 24 h sí', () => {
    expect(sinMulta(reserva({ sin_multa_hasta: en(-1) }), AHORA)).toBe(false)
  })
  it('sin anticipo todavía no corre la ventana', () => {
    expect(
      sinMulta(reserva({ status: 'confirmada', pagado: 0, sin_multa_hasta: null }), AHORA),
    ).toBe(true)
  })
  it('una reserva cancelada ya no se cancela', () => {
    expect(sinMulta(reserva({ status: 'cancelada' }), AHORA)).toBe(false)
  })
})

describe('grupos de la lista', () => {
  it('lo nuevo con ventana abierta va a "Por atender"', () => {
    expect(grupoDe(reserva(), AHORA)).toBe('por_atender')
  })
  it('sin anticipo también', () => {
    expect(
      grupoDe(reserva({ status: 'confirmada', pagado: 0, sin_multa_hasta: null }), AHORA),
    ).toBe('por_atender')
  })
  it('por calificar aunque ya pasó', () => {
    expect(
      grupoDe(
        reserva({ status: 'completada', inicio: en(-50), fin: en(-40), por_calificar: true }),
        AHORA,
      ),
    ).toBe('por_atender')
  })
  it('con la ventana cerrada pasa a "Próximas"', () => {
    expect(grupoDe(reserva({ sin_multa_hasta: en(-3) }), AHORA)).toBe('proximas')
  })
  it('las completadas ya calificadas van a "Pasadas"', () => {
    expect(grupoDe(reserva({ status: 'completada', fin: en(-40) }), AHORA)).toBe('pasadas')
  })
  it('canceladas y expiradas juntas', () => {
    expect(grupoDe(reserva({ status: 'cancelada' }), AHORA)).toBe('canceladas')
    expect(grupoDe(reserva({ status: 'expirada' }), AHORA)).toBe('canceladas')
  })
})

describe('estado y línea de acción', () => {
  it('el estado es una palabra; beige si espera, rojo si se detuvo', () => {
    expect(estadoProveedor(reserva({ status: 'confirmada', pagado: 0 }))).toEqual({
      texto: 'Sin pago',
      tono: 'pendiente',
    })
    expect(estadoProveedor(reserva({ status: 'cancelada', cancelo: 'proveedor' }))).toEqual({
      texto: 'La cancelaste',
      tono: 'parado',
    })
    expect(estadoProveedor(reserva()).tono).toBeUndefined()
  })
  it('dice cuánto queda sin multa', () => {
    expect(lineaAccion(reserva(), AHORA)).toBe('Sin multa por 22 h más')
  })
  it('dice cuándo vence el anticipo', () => {
    expect(
      lineaAccion(
        reserva({ status: 'confirmada', pagado: 0, anticipo_vence: en(20), sin_multa_hasta: null }),
        AHORA,
      ),
    ).toBe('Anticipo: vence en 20 h')
  })
  it('pide calificar al cliente', () => {
    expect(lineaAccion(reserva({ status: 'completada', por_calificar: true }), AHORA)).toBe(
      'Califica al cliente',
    )
  })
  it('sin nada pendiente muestra turno e invitados', () => {
    expect(lineaAccion(reserva({ sin_multa_hasta: en(-1) }), AHORA)).toBe('Noche · 150 invitados')
  })
})
