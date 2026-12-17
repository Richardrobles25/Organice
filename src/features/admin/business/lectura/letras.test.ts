import { describe, expect, it } from 'vitest'
import { cajasDe, descifrar } from './letras'

describe('RF-085 · lector de texto', () => {
  it('encuentra cada renglón con su inclinación', () => {
    const [w, h] = [200, 100]
    const mapa = new Float32Array(w * h)
    for (let x = 20; x < 160; x++)
      for (let k = 0; k < 8; k++) {
        mapa[(10 + k) * w + x] = 0.9
        mapa[(50 + k + Math.round(x * 0.1)) * w + x] = 0.9
      }
    const [recto, chueco] = cajasDe(mapa, w, h)
    expect(recto.angulo).toBeCloseTo(0, 2)
    expect(recto.y).toBeCloseTo(13.5, 0)
    expect(chueco.angulo).toBeCloseTo(0.1, 1)
  })

  it('junta las letras repetidas y conserva las dobles', () => {
    const letras = ['A', '<']
    const pasos = [1, 1, 2, 0, 2, 3]
    const datos = new Float32Array(pasos.length * 4)
    pasos.forEach((k, t) => (datos[t * 4 + k] = 1))
    expect(descifrar(datos, pasos.length, 4, letras)).toEqual({ texto: 'A<<', confianza: 1 })
  })
})
