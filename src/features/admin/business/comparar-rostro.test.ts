import { describe, expect, it } from 'vitest'
import { parecido } from './comparar-rostro'
import { acomodo, emparejar, juntar, semejanza } from './rasgos-cara'

const cara = (tinte: number[]) =>
  Uint8ClampedArray.from(
    Array.from({ length: 200 }, (_, i) => [...tinte.map((t) => (40 + i * 0.7) * t), 255]).flat(),
  )

describe('RF-085 · comparar caras', () => {
  it('quita el color de la luz: con foco rojo queda igual que con luz blanca', () => {
    const blanca = cara([1, 1, 1])
    const roja = cara([1, 0.6, 0.6])
    emparejar(blanca, false)
    emparejar(roja, false)
    const diferencia = Math.max(...blanca.map((v, i) => Math.abs(v - roja[i])))
    expect(diferencia).toBeLessThan(8)
  })

  it('en gris los tres colores valen lo mismo', () => {
    const d = cara([1, 0.5, 0.8])
    emparejar(d, true)
    expect([d[4], d[5]]).toEqual([d[6], d[4]])
  })

  it('lleva los ojos y la boca a su lugar aunque la cara esté chueca y grande', () => {
    const lugar = [
      [38.2946, 51.6963],
      [73.5318, 51.5014],
      [56.0252, 71.7366],
      [41.5493, 92.3655],
      [70.7299, 92.2041],
    ]
    // La misma cara, tres veces más grande, girada y en otro lado.
    const [c, s] = [3 * Math.cos(0.4), 3 * Math.sin(0.4)]
    const [io, dor, nariz, bi, bd] = lugar.map(([x, y]) => ({
      x: c * x - s * y + 200,
      y: s * x + c * y + 90,
    }))
    const p = Array.from({ length: 68 }, () => ({ x: 0, y: 0 }))
    for (let i = 36; i < 42; i++) p[i] = io
    for (let i = 42; i < 48; i++) p[i] = dor
    Object.assign(p, { 30: nariz, 48: bi, 54: bd })
    const [a, b, d, e, x0, y0] = acomodo(p)
    expect(a * nariz.x + d * nariz.y + x0).toBeCloseTo(lugar[2][0], 1)
    expect(b * nariz.x + e * nariz.y + y0).toBeCloseTo(lugar[2][1], 1)
  })

  it('junta varias tomas y compara solo la dirección', () => {
    const uno = juntar([new Float32Array([3, 0]), new Float32Array([0, 3])])
    expect(semejanza(uno, juntar([new Float32Array([5, 5])]))).toBeCloseTo(1)
    expect(semejanza(uno, juntar([new Float32Array([1, -1])]))).toBeCloseTo(0)
  })

  it('lo dudoso se queda para que decida una persona', () => {
    expect([0.5, 0.35, 0.1].map(parecido)).toEqual(['si', 'duda', 'no'])
  })
})
