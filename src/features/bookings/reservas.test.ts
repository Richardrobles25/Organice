import { describe, expect, it } from 'vitest'
import { ContractError } from '@/shared/contracts'
import {
  aError,
  anticipoDe,
  diasHasta,
  estadoReserva,
  faltaAnticipo,
  faltan,
  pagaTodo,
  porPagar,
  totalPaquete,
  totalExtras,
  nombreExtra,
  extrasATexto,
  extrasDeTexto,
  extrasElegidos,
  type OpcionPaquete,
  type Reserva,
} from './api'
import { conceptos } from './cuenta'
import {
  devolucionAlApartar,
  devolucionDe,
  devuelveTodo,
  nombreAnticipo,
  plazoVencido,
  proveedorCancelaHasta,
  textoCancelada,
  textoDevolucion,
  tiempoParaPagar,
} from './plazos'

const base = {
  status: 'confirmada',
  total: 10000,
  anticipo: 2000,
  pagado: 0,
  anticipo_pagado_el: null,
} as unknown as Reserva

const con = (x: Partial<Reserva>) => ({ ...base, ...x }) as Reserva

describe('motor de reservas en la app', () => {
  it('el anticipo va de 20 a 50 %, con mínimo de $500 y nunca más que el total', () => {
    expect(anticipoDe(18000, 30)).toBe(5400)
    expect(anticipoDe(1000, 20)).toBe(500)
    expect(anticipoDe(300, 20)).toBe(300)
  })

  it('RF-063 · los cargos extra se suman completos, también con paquete', () => {
    const mesero = { id: 'm', nombre: 'Mesero', precio: 500, maximo: 10, cantidad: 3 }
    expect(totalExtras([mesero])).toBe(1500)
    expect(nombreExtra(mesero)).toBe('Mesero (3)')
    const junto = { nombre: 'Mesas', precio: 4000, descuento: 10 } as OpcionPaquete
    const renglones = conceptos({
      nombre: 'Salón',
      cuantos: 1,
      seguidos: 1,
      solo: 10000,
      juntos: [junto],
      extras: [mesero],
      total: 12600 + 1500,
    })
    expect(renglones.map((c) => c.concepto)).toEqual([
      'Salón',
      'Mesas',
      'Descuento por apartarlos juntos',
      'Mesero (3)',
      'Total',
    ])
    expect(renglones[2].monto).toContain('1,400')
    expect(renglones[4].monto).toContain('14,100')
  })

  it('RF-062 · la cuenta separa el precio normal de lo que sube esa fecha', () => {
    const tarifa = {
      temporada: 'Navidad',
      desde: '2026-12-25',
      hasta: '2026-12-25',
      cadaAnio: true,
      dias: null,
      unidad: 'persona' as const,
      monto: 120,
    }
    const renglones = conceptos({
      nombre: 'Banquete',
      cuantos: 1,
      seguidos: 1,
      solo: 12000,
      extras: [],
      total: 12000,
      cambios: [{ nombre: 'Navidad', dias: ['2026-12-25'], tarifa, normal: 100 }],
      veces: 100,
    })
    expect(renglones.map((c) => `${c.concepto}: ${c.monto}`)).toEqual([
      'Banquete · precio normal: $10,000',
      'Navidad: +$2,000',
      'Total: $12,000',
    ])
  })

  it('RF-063 · los extras viajan en la dirección y nunca pasan del máximo', () => {
    const texto = extrasATexto([
      { id: 'a', cantidad: 1 },
      { id: 'b', cantidad: 3 },
    ])
    expect(texto).toBe('a,b:3')
    expect(extrasDeTexto(texto)).toEqual({ a: 1, b: 3 })
    expect(extrasDeTexto('a:0,b:-2,c:x,,')).toEqual({})
    expect(extrasDeTexto(null)).toEqual({})
    const opciones = [{ id: 'b', nombre: 'Mesero', precio: 500, maximo: 2 }]
    // Lo que el proveedor ya quitó ("a") se ignora.
    expect(extrasElegidos(opciones, extrasDeTexto(texto))).toEqual([
      { ...opciones[0], cantidad: 2 },
    ])
  })

  it('RF-063 · el paquete descuenta en los dos; con varios, el principal lleva el mayor', () => {
    const o = (precio: number, descuento: number) => ({ precio, descuento }) as OpcionPaquete
    expect(totalPaquete(10000, [])).toBe(10000)
    expect(totalPaquete(10000, [o(4000, 10)])).toBe(12600)
    expect(totalPaquete(10000, [o(4000, 10), o(2000, 20)])).toBe(8000 + 3600 + 1600)
  })

  it('lo que falta pagar depende de lo ya pagado', () => {
    expect(porPagar(base)).toBe(10000)
    expect(porPagar(con({ status: 'anticipo_pagado', pagado: 2000 }))).toBe(8000)
    expect(porPagar(con({ status: 'pagada', pagado: 10000 }))).toBe(0)
    expect(porPagar(con({ status: 'cancelada' }))).toBe(0)
  })

  it('los estados se dicen con una palabra; beige si espera algo, rojo si se detuvo', () => {
    expect(estadoReserva(base)).toEqual({ texto: 'Falta el anticipo', tono: 'pendiente' })
    expect(estadoReserva(con({ status: 'esperando_pago' })).tono).toBe('pendiente')
    expect(estadoReserva(con({ status: 'anticipo_pagado' })).texto).toBe('Anticipo pagado')
    expect(estadoReserva(con({ status: 'expirada' })).tono).toBe('parado')
    expect(faltaAnticipo(con({ status: 'confirmada', anticipo_pagado_el: '2026-12-01' }))).toBe(
      false,
    )
  })

  it('los errores de la base se vuelven errores del contrato', () => {
    const e = aError({ message: 'El 14/02/2027 ya está ocupado en ese turno', code: 'ORTKN' })
    expect(e).toBeInstanceOf(ContractError)
    expect(e.code).toBe('date_taken')
    expect(aError({ message: 'x', code: '42501' }).code).toBe('forbidden')
  })

  it('cuenta los días que faltan', () => {
    expect(diasHasta('2027-02-14', '2026-12-08')).toBe(68)
    expect(faltan(68)).toBe('Faltan 68 días')
    expect(faltan(0)).toBe('Es hoy')
  })
})

describe('reservas de último momento (regla P05)', () => {
  it('si el plazo del saldo ya pasó, se paga el total', () => {
    const ahora = new Date('2026-12-08T17:00:00Z') // 10:00 en Tepic
    const noche = (dia: string) => ({ dia, inicio: '20:00', zona: 'America/Mazatlan' })
    expect(plazoVencido(noche('2026-12-10'), 3, ahora)).toBe(true)
    expect(plazoVencido(noche('2026-12-12'), 3, ahora)).toBe(false)
    // El último día cuenta la hora, igual que la base: a las 10:00 todavía no son las 20:00.
    expect(plazoVencido(noche('2026-12-11'), 3, ahora)).toBe(false)
    expect(plazoVencido({ ...noche('2026-12-11'), inicio: '09:00' }, 3, ahora)).toBe(true)
    expect(pagaTodo({ anticipo: 14000, total: 14000 })).toBe(true)
    expect(pagaTodo({ anticipo: 2800, total: 14000 })).toBe(false)
  })

  it('el estado dice "Falta el pago" cuando se paga todo de una vez', () => {
    expect(estadoReserva(con({ anticipo: 10000, total: 10000 })).texto).toBe('Falta el pago')
  })
})

describe('hasta cuándo se devuelve todo (RF-037)', () => {
  const ahora = new Date('2026-12-23T20:00:00Z') // 13:00 en Tepic
  const cita = (dia: string, inicio = '20:00') => ({ dia, inicio, zona: 'America/Mazatlan' })

  it('con el evento en dos días no promete 7: llega hasta que empieza', () => {
    expect(devolucionAlApartar([cita('2026-12-25')], ahora)).toBe(
      'Te devolvemos todo si cancelas antes de que empiece tu evento, el 25/12/2026 a las 20:00.',
    )
  })

  it('con el evento lejos son los 7 días; si queda justo, dice las dos cosas', () => {
    expect(devolucionAlApartar([cita('2027-02-14')], ahora)).toBe(
      'Te devolvemos todo si cancelas en los 7 días siguientes a pagar.',
    )
    expect(devolucionAlApartar([cita('2026-12-30')], ahora)).toMatch(
      /7 días siguientes a pagar y antes de que empiece/,
    )
    expect(devolucionAlApartar([cita('2026-12-25'), cita('2027-02-14')], ahora)).toMatch(/7 días/)
  })

  it('el tiempo para pagar nunca pasa del inicio del evento', () => {
    expect(tiempoParaPagar(cita('2026-12-23'), 'oxxo', ahora)).toMatch(/hasta que empiece/)
    expect(tiempoParaPagar(cita('2026-12-25'), 'oxxo', ahora)).toMatch(/24 horas/)
    expect(tiempoParaPagar(cita('2026-12-23'), 'tarjeta', ahora)).toMatch(/15 minutos/)
  })

  it('ya pagada, la fecha límite es la que llegue primero', () => {
    const pagada = {
      anticipo_pagado_el: '2026-12-23T20:00:00Z',
      zona: 'America/Mazatlan',
      cancelo: null,
      cancelada_el: null,
    }
    const pronto = { ...pagada, inicio: '2026-12-26T03:00:00Z' }
    const lejos = { ...pagada, inicio: '2027-02-15T03:00:00Z' }
    expect(textoDevolucion(pronto, ahora.getTime())).toBe(
      'Si cancelas antes de que empiece tu evento (25/12/2026 20:00), te devolvemos todo lo que pagaste.',
    )
    expect(textoDevolucion(lejos, ahora.getTime())).toBe(
      'Si cancelas antes del 30/12/2026 13:00, te devolvemos todo lo que pagaste.',
    )
    expect(devuelveTodo(lejos, Date.parse('2026-12-31T00:00:00Z'))).toBe(false)
    expect(textoDevolucion(lejos, Date.parse('2026-12-31T00:00:00Z'))).toBeNull()
    expect(devolucionDe({ ...lejos, anticipo_pagado_el: null })).toBeNull()
    expect(
      textoCancelada({ ...lejos, cancelo: 'usuario', cancelada_el: '2026-12-24T00:00:00Z' }),
    ).toMatch(/todo lo que pagaste/)
    expect(
      textoCancelada({ ...lejos, cancelo: 'usuario', cancelada_el: '2027-01-10T00:00:00Z' }),
    ).toMatch(/política/)
    expect(
      textoCancelada({ ...lejos, cancelo: 'proveedor', cancelada_el: '2027-01-10T00:00:00Z' }),
    ).toMatch(/todo lo que pagaste/)
  })

  it('el proveedor no puede cancelar después de que empezó el evento', () => {
    expect(
      proveedorCancelaHasta({
        proveedor_cancela_hasta: '2026-12-24T20:00:00Z',
        inicio: '2026-12-24T03:00:00Z',
      })?.toISOString(),
    ).toBe('2026-12-24T03:00:00.000Z')
  })

  it('no dice un porcentaje que no es: el mínimo de $500 y el total tienen su nombre', () => {
    expect(nombreAnticipo(18000, 5400, 30)).toBe('Anticipo (30 %)')
    expect(nombreAnticipo(1000, 500, 20)).toBe('Anticipo (mínimo $500)')
    expect(nombreAnticipo(8000, 8000, 30)).toBe('Se paga al apartar')
  })
})
