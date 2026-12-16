import { describe, expect, it } from 'vitest'
import { pdfDeFotos } from './armar'
import { acercamiento, agrandar, enVideo, marcoDe, recuadro } from './marcos'
import { borrosidad, lleno, movimiento, orillas, problemas, type Gris } from './revisar'

// Bloque B1 · RF-056 y RF-062 · Las cuentas del escáner, con imágenes inventadas.

/** Documento claro con renglones sobre una mesa, en grises. */
function escena({ mesa = 90, papel = 210, x = 40, y = 30, w = 320, h = 200, ancho = 400 } = {}) {
  const alto = 260
  const v = new Float32Array(ancho * alto).fill(mesa)
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const letra = (j - y) % 20 > 12 && (i - x) % 7 < 3 && i > x + 30 && i < x + w - 30
      v[j * ancho + i] = letra ? papel * 0.2 : papel
    }
  return { v, ancho, alto } satisfies Gris
}

function desenfocar({ v, ancho, alto }: Gris, radio: number): Gris {
  const pasada = (de: Float32Array, paso: number) => {
    const a = new Float32Array(de.length)
    for (let i = 0; i < de.length; i++) {
      let suma = 0
      for (let d = -radio; d <= radio; d++) suma += de[i + d * paso] ?? de[i]
      a[i] = suma / (2 * radio + 1)
    }
    return a
  }
  return { v: pasada(pasada(v, 1), ancho), ancho, alto }
}

const MARCO = { x: 0.1, y: 30 / 260, w: 0.8, h: 200 / 260 }

describe('revisar la foto', () => {
  it('encuentra las orillas cuando el documento está en el recuadro', () => {
    expect(orillas(escena(), MARCO)).toBe(4)
    expect(orillas(escena({ x: 44, y: 33 }), MARCO)).toBe(4)
  })
  it('no las encuentra si está lejos o si no hay documento', () => {
    expect(orillas(escena({ x: 110, y: 80, w: 180, h: 100 }), MARCO)).toBe(0)
    expect(orillas(escena({ papel: 90 }), MARCO)).toBeLessThan(3)
  })
  it('distingue nítida de borrosa', () => {
    const nitida = escena()
    const borrosa = desenfocar(desenfocar(nitida, 5), 5)
    expect(borrosidad(nitida)).toBeLessThan(borrosidad(borrosa))
    expect(problemas(nitida, true)).toEqual([])
    expect(problemas(borrosa, true)).toContain('borrosa')
  })
  it('una credencial casi blanca no es un reflejo', () => {
    expect(problemas(escena({ papel: 250 }), true)).toEqual([])
  })
  it('sabe si el recuadro está lleno aunque la mesa sea del mismo color', () => {
    const letras = { ...MARCO, x: 70 / 400, w: 260 / 400 }
    expect(lleno(escena({ mesa: 210 }), letras)).toBe(true)
    expect(lleno(escena({ mesa: 210, x: 110, y: 80, w: 180, h: 100 }), MARCO)).toBe(false)
    expect(lleno(escena({ papel: 90, w: 0 }), MARCO)).toBe(false)
  })
  it('avisa si falta luz', () => {
    expect(problemas(escena({ mesa: 15, papel: 50 }), true)).toContain('oscura')
  })
  it('un brillo es problema en una tarjeta, no en una hoja blanca', () => {
    const g = escena({ papel: 180 })
    for (let j = 80; j < 180; j++) for (let i = 120; i < 260; i++) g.v[j * g.ancho + i] = 255
    expect(problemas(g, true)).toContain('reflejo')
    expect(problemas(g, false)).not.toContain('reflejo')
  })
  it('mide si se movió', () => {
    expect(movimiento(escena(), escena())).toBe(0)
    expect(movimiento(escena(), escena({ x: 60 }))).toBeGreaterThan(0)
  })
})

describe('recuadros', () => {
  it.each(['ine', 'pasaporte', 'hoja', 'hojaAcostada'] as const)('%s cabe en la vista', (tipo) => {
    const m = marcoDe(tipo)
    const r = agrandar(recuadro(m), 0.03)
    expect(Math.min(r.x, r.y)).toBeGreaterThanOrEqual(0)
    expect(Math.max(r.x + r.w, r.y + r.h)).toBeLessThanOrEqual(1)
    const v = enVideo(m, 1, 1920, 1080, recuadro(m))
    expect(v.w / v.h).toBeCloseTo(m.documento, 2)
  })
  it('solo amplía tarjetas con una buena cámara trasera', () => {
    expect(acercamiento(marcoDe('ine'), 2160, 3840, true)).toBeGreaterThan(1)
    expect(acercamiento(marcoDe('ine'), 1280, 720, true)).toBe(1)
    expect(acercamiento(marcoDe('hoja'), 2160, 3840, true)).toBe(1)
  })
})

describe('PDF de varias hojas', () => {
  it('cada objeto está donde dice la tabla', () => {
    const jpg = new Uint8Array([0xff, 0xd8, 1, 2, 0xff, 0xd9])
    const texto = new TextDecoder('latin1').decode(
      pdfDeFotos([
        { jpg, ancho: 850, alto: 1100 },
        { jpg, ancho: 1100, alto: 850 },
      ]),
    )
    expect(texto.startsWith('%PDF-1.4')).toBe(true)
    expect(texto).toContain('/Count 2')
    const lugares = [...texto.matchAll(/(\d{10}) 00000 n/g)].map((x) => Number(x[1]))
    expect(lugares).toHaveLength(8)
    lugares.forEach((donde, i) => expect(texto.slice(donde)).toMatch(new RegExp(`^${i + 1} 0 obj`)))
    expect(texto.slice(Number(texto.match(/startxref\n(\d+)/)![1]))).toMatch(/^xref/)
  })
})
