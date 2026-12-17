import { describe, expect, it } from 'vitest'
import { disparo, DISPARO_INICIAL, type Cuadro } from './disparo'

// Bloque B1 · RF-056 · Cuándo vale la pena leer el cuadro para tomar la foto sola.

const BIEN: Cuadro = { orillas: 4, lleno: true, problemas: [], quieta: true }

/** Repite un cuadro hasta que se pueda leer o pasen `ms`; devuelve cuándo. */
function ver(c: Partial<Cuadro>, ms: number) {
  let d = DISPARO_INICIAL
  for (let t = 0; t <= ms; t += 100) {
    d = disparo(d, { ...BIEN, ...c }, t)
    if (d.leer) return { d, t }
  }
  return { d, t: undefined }
}

describe('cuándo se lee el cuadro', () => {
  it('en cuanto queda en el recuadro, nítida y quieta', () => {
    expect(ver({}, 2000).t).toBe(300)
  })
  it('con un dedo tapando dos orillas, o sobre una mesa del mismo color', () => {
    expect(ver({ orillas: 2 }, 2000).t).toBe(300)
    expect(ver({ orillas: 0 }, 4000).t).toBeLessThanOrEqual(1500)
  })
  it.each(['borrosa', 'reflejo', 'oscura'] as const)('nunca %s, por más que se espere', (p) => {
    const { d, t } = ver({ problemas: [p] }, 60_000)
    expect(t).toBeUndefined()
    expect(d.texto).toEqual(expect.any(String))
  })
  it('nunca si se mueve ni si no hay documento', () => {
    expect(ver({ quieta: false }, 60_000).t).toBeUndefined()
    expect(ver({ orillas: 0, lleno: false }, 60_000).t).toBeUndefined()
  })
  it('un cuadro suelto que falla no cambia la indicación; quitar el documento sí', () => {
    const mal: Cuadro = { ...BIEN, orillas: 0, lleno: false }
    let d = disparo(DISPARO_INICIAL, BIEN, 0)
    d = disparo(d, mal, 300)
    expect(d.lugarHasta).toBe(0)
    d = disparo(d, mal, 800)
    expect(d.lugarHasta).toBeUndefined()
  })
})
