import { describe, expect, it } from 'vitest'
import {
  anticipo,
  comision,
  montoDesdePct,
  nombreTarifa,
  pctDesdeMonto,
  precioBase,
  revisarAnticipo,
  type Tarifa,
} from './catalogo'

const t = (monto: number, dias: number[] | null = null, meses: number[] | null = null): Tarifa => ({
  temporada: meses ? 'Temporada alta' : null,
  meses,
  dias,
  unidad: 'fijo',
  monto,
})

describe('catálogo: anticipo y precios', () => {
  const tarifas = [t(11000, [1, 2, 3, 4]), t(18000, [5, 6, 0]), t(22000, [5, 6, 0], [11, 12])]

  it('el precio base es la tarifa más cara sin temporada (vie a dom)', () => {
    expect(precioBase(tarifas)).toBe(18000)
    expect(precioBase([t(22000, null, [11, 12])])).toBe(22000)
    expect(precioBase([])).toBe(0)
  })

  it('porcentaje y pesos se calculan uno del otro sobre el precio base', () => {
    expect(montoDesdePct(30, 18000)).toBe(5400)
    expect(pctDesdeMonto(5400, 18000)).toBe(30)
    expect(pctDesdeMonto(4500, 18000)).toBe(25)
  })

  it('el anticipo de cada tarifa respeta el mínimo de $500 y nunca pasa del precio', () => {
    expect(anticipo(11000, 30)).toBe(3300)
    expect(anticipo(22000, 30)).toBe(6600)
    expect(anticipo(1200, 20)).toBe(500)
    expect(anticipo(400, 20)).toBe(400)
  })

  it('revisa la regla del 20 % al 50 %', () => {
    expect(revisarAnticipo(30, 18000).ok).toBe(true)
    expect(revisarAnticipo(15, 18000)).toEqual({
      ok: false,
      mensaje: 'Es menos del 20 %. Sube el anticipo.',
    })
    expect(revisarAnticipo(60, 18000).ok).toBe(false)
    expect(revisarAnticipo(20, 1500).mensaje).toMatch(/se cobran \$500/)
  })

  it('la comisión es 7 % en el plan gratuito y 4 % en Premium', () => {
    expect(comision(18000)).toBe(1260)
    expect(comision(18000, true)).toBe(720)
  })

  it('nombra las tarifas como en el diseño', () => {
    expect(nombreTarifa(tarifas[0])).toBe('Lun a jue')
    expect(nombreTarifa(tarifas[2])).toBe('Temporada alta · Vie a dom')
    expect(nombreTarifa(t(5000))).toBe('Todo el año')
  })
})
