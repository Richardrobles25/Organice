import { describe, expect, it } from 'vitest'
import { disparo, DISPARO_INICIAL, type Cuadro, type Disparo } from './disparo'

// Bloque B1 · RF-056 · Cuándo se toma la foto sola.

const BIEN: Cuadro = { orillas: 4, lleno: true, problemas: [], quieta: true }

/** Repite un cuadro hasta que se tome la foto o pasen `ms`; devuelve cuándo se tomó. */
function ver(c: Partial<Cuadro>, ms: number, d: Disparo = DISPARO_INICIAL, desde = 0) {
  for (let t = desde; t <= desde + ms; t += 100) {
    d = disparo(d, { ...BIEN, ...c }, t)
    if (d.tomar) return { d, t: t - desde }
  }
  return { d, t: undefined }
}

describe('la foto se toma sola', () => {
  it('en cuanto queda en el recuadro, nítida y quieta', () => {
    expect(ver({}, 2000).t).toBeLessThanOrEqual(500)
    expect(disparo(DISPARO_INICIAL, BIEN, 0).verde).toBe(true)
  })
  it('también si la mano tiembla, un poco después', () => {
    expect(ver({ quieta: false }, 3000).t).toBe(1200)
  })
  it('con un dedo tapando dos orillas', () => {
    expect(ver({ orillas: 2 }, 2000).t).toBeLessThanOrEqual(500)
  })
  it('sobre una mesa del mismo color, si el recuadro está lleno', () => {
    expect(ver({ orillas: 0 }, 4000).t).toBeLessThanOrEqual(2000)
  })
  it('borrosa o con reflejo avisa qué corregir y al rato toma la mejor', () => {
    const { d, t } = ver({ problemas: ['borrosa'] }, 2000)
    expect(t).toBeUndefined()
    expect(d).toMatchObject({ verde: false, texto: expect.stringMatching(/borrosa/i) })
    expect(ver({ problemas: ['reflejo'] }, 5000).t).toBe(3000)
  })
  it('nunca a oscuras ni si no hay documento', () => {
    expect(ver({ problemas: ['oscura'] }, 9000).t).toBeUndefined()
    expect(ver({ orillas: 0, lleno: false }, 9000).t).toBeUndefined()
  })
  it('un cuadro suelto que falla no la reinicia, quitar el documento sí', () => {
    let { d } = ver({}, 200)
    d = disparo(d, { ...BIEN, orillas: 0, lleno: false }, 300)
    expect(d.verde).toBe(true)
    d = disparo(d, { ...BIEN, orillas: 0, lleno: false }, 800)
    expect(d).toMatchObject({ verde: false, texto: null })
  })
})
