import { describe, expect, it } from 'vitest'
import { haceMeses, leerEnlace, mismoNombre, revisarRfc } from './comprobar'

describe('RF-085 · nombre del documento', () => {
  it.each([
    ['Carmen López', 'LOPEZ GARCIA CARMEN', true],
    ['Quinta Santa Elena', 'Quinta Santa Elena, S.A. de C.V.', true],
    ['Carmen López', 'Carmen Ruiz', false],
    ['Carmen', 'Carmen López', false],
    ['Nayarit', 'NAYARIT', true],
    ['', 'Carmen López', false],
    ['S.A. de C.V.', 'Quinta Santa Elena', false],
  ])('%s y %s: %s', (a, b, si) => expect(mismoNombre(a, b)).toBe(si))
})

describe('RF-085 · enlace del QR', () => {
  it.each([
    'https://siat.sat.gob.mx/app/qr/x.jsf?D1=10',
    'https://tepic.gob.mx/folio/1',
    'https://qr.ine.mx/1',
  ])('%s es oficial', (u) => expect(leerEnlace(u).tipo).toBe('oficial'))
  it.each([
    'https://sat.gob.mx.validar.com/x',
    'https://satgob.mx/x',
    'https://misat-gob.mx/x',
    'http://siat.sat.gob.mx/x',
    'https://sat.gob.mx@malo.com/x',
    'https://usuario@sat.gob.mx/x',
  ])('%s no es oficial y no da enlace', (u) => {
    const e = leerEnlace(u)
    expect(e.tipo).toBe('ajeno')
    expect(e).not.toHaveProperty('url')
  })
  it.each(['LF-0123', 'javascript:alert(1)', 'data:text/html,x'])('%s es solo texto', (t) =>
    expect(leerEnlace(t).tipo).toBe('texto'),
  )
})

describe('RF-085 · RFC', () => {
  it('acepta los bien escritos', () => {
    expect(revisarRfc('GODE561231GR8', 'fisica')).toBeNull()
    expect(revisarRfc('sat-970701-nn3', 'moral')).toBeNull()
  })
  it.each([
    ['GODE561231GR7', 'fisica', /último carácter/],
    ['GODE561331GR8', 'fisica', /fecha/],
    ['GODE560230GR8', 'fisica', /fecha/],
    ['SAT970701NN3', 'fisica', /13 caracteres/],
    ['1234561231GR8', 'fisica', /forma/],
  ] as const)('%s (%s)', (rfc, persona, problema) =>
    expect(revisarRfc(rfc, persona)).toMatch(problema),
  )
})

it.each([
  ['2026-12-15', '2026-09-15'],
  ['2026-05-31', '2026-02-28'],
  ['2026-02-10', '2025-11-10'],
])('RF-085 · 3 meses antes de %s es %s', (hoy, antes) => expect(haceMeses(hoy, 3)).toBe(antes))
