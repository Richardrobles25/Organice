import { describe, expect, it } from 'vitest'
import {
  anticipo,
  comision,
  montoDesdePct,
  nombreTarifa,
  pctDesdeMonto,
  precioBase,
  revisarAnticipo,
  tarifaDeFecha,
  teQueda,
  pagaCliente,
  type Tarifa,
} from './catalogo'

const t = (monto: number, extra: Partial<Tarifa> = {}): Tarifa => ({
  temporada: null,
  desde: null,
  hasta: null,
  cadaAnio: false,
  dias: null,
  unidad: 'fijo',
  monto,
  ...extra,
})

describe('catálogo: anticipo y precios', () => {
  it('el precio base es el precio normal; sin él, 0 (hay que escribirlo)', () => {
    expect(precioBase([t(18000), t(22000, { dias: [5, 6, 0] })])).toBe(18000)
    expect(precioBase([t(11000, { dias: [1, 2, 3, 4] }), t(18000, { dias: [5, 6, 0] })])).toBe(0)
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

  it('la comisión es 7 % en el plan gratuito y 4 % en Premium; el cliente paga aparte', () => {
    expect(comision(18000)).toBe(1260)
    expect(comision(18000, 0.04)).toBe(720)
    expect(teQueda(18000)).toBe(16740)
    const cuotas = { comision: 0.07, tarifaServicio: 0.03, tarifaServicioActiva: false }
    expect(pagaCliente(18000, cuotas)).toBe(18000)
    expect(pagaCliente(18000, { ...cuotas, tarifaServicioActiva: true })).toBe(18540)
  })

  it('nombra las tarifas', () => {
    expect(nombreTarifa(t(5000))).toBe('Precio normal')
    expect(nombreTarifa(t(9000, { temporada: 'Fines de semana', dias: [5, 6, 0] }))).toBe(
      'Fines de semana · Vie a dom',
    )
    expect(
      nombreTarifa(t(9000, { desde: '2027-02-14', hasta: '2027-02-14', cadaAnio: true })),
    ).toBe('14 de febrero · cada año')
    expect(nombreTarifa(t(9000, { desde: '2027-03-21', hasta: '2027-03-28' }))).toBe(
      '21/03/2027 al 28/03/2027',
    )
  })
})

describe('precio de cada fecha (igual que precio_de_fecha en la base)', () => {
  const tarifas = [
    t(10000),
    t(14000, { temporada: 'Fines de semana', dias: [5, 6, 0] }),
    t(16000, { temporada: 'Diciembre', desde: '2026-12-01', hasta: '2026-12-31', cadaAnio: true }),
    t(20000, {
      temporada: '14 de febrero',
      desde: '2027-02-14',
      hasta: '2027-02-14',
      cadaAnio: true,
    }),
    t(18000, { temporada: 'Semana Santa', desde: '2027-03-21', hasta: '2027-03-28' }),
    t(15000, { temporada: 'Fiestas', desde: '2026-12-20', hasta: '2027-01-06', cadaAnio: true }),
  ]
  const precio = (fecha: string) => tarifaDeFecha(tarifas, fecha)?.monto

  it('un día cualquiera cobra el normal y un sábado el de fines de semana', () => {
    expect(precio('2027-01-13')).toBe(10000)
    expect(precio('2027-01-16')).toBe(14000)
  })

  it('las fechas especiales ganan, y entre dos gana la de menos días', () => {
    expect(precio('2027-12-11')).toBe(16000) // sábado de diciembre: diciembre
    expect(precio('2027-12-24')).toBe(15000) // dentro de "Fiestas", más corta que diciembre
    expect(precio('2028-02-14')).toBe(20000) // se repite cada año
  })

  it('una fecha que no se repite solo aplica ese año; un rango puede cruzar el fin de año', () => {
    expect(precio('2027-03-24')).toBe(18000)
    expect(precio('2028-03-22')).toBe(10000)
    expect(precio('2029-01-03')).toBe(15000)
  })
})
