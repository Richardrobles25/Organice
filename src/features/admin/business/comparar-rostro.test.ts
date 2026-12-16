import { describe, expect, it } from 'vitest'
import { emparejar, parecido } from './comparar-rostro'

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

  it('lo dudoso se queda para que decida una persona', () => {
    expect([0.4, 0.55, 0.7].map(parecido)).toEqual(['si', 'duda', 'no'])
  })
})
