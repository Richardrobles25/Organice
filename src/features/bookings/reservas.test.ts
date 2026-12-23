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
  plazoVencido,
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
    expect(plazoVencido('2026-12-10', '2026-12-08', 3)).toBe(true)
    expect(plazoVencido('2026-12-12', '2026-12-08', 3)).toBe(false)
    expect(pagaTodo({ anticipo: 14000, total: 14000 })).toBe(true)
    expect(pagaTodo({ anticipo: 2800, total: 14000 })).toBe(false)
  })

  it('el estado dice "Falta el pago" cuando se paga todo de una vez', () => {
    expect(estadoReserva(con({ anticipo: 10000, total: 10000 })).texto).toBe('Falta el pago')
  })
})
