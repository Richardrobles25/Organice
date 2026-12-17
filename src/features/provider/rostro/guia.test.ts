import { describe, expect, it } from 'vitest'
import {
  avanzar,
  GUIA_INICIAL,
  LIMITE,
  movimientosVistos,
  soloVoltear,
  type Cara,
  type Guia,
  type Movimiento,
} from './guia'

// Bloque B1 · RF-057 · La guía del video: qué pide, cuándo avanza y cuándo vuelve a empezar.

const FRENTE: Cara = { x: 0.5, y: 0.56, alto: 0.34, giro: 0, boca: 0.05 }
const PASOS: Movimiento[] = ['izquierda', 'derecha']
const HACE: Record<Movimiento, Cara> = {
  izquierda: { ...FRENTE, giro: 0.45 },
  derecha: { ...FRENTE, giro: -0.45 },
}

/** Repite lo que se ve durante `ms` y devuelve cómo queda la guía. */
function ver(g: Guia, caras: Cara[], ms: number, reloj: { t: number }, pasos = PASOS): Guia {
  for (const fin = reloj.t + ms; reloj.t < fin; reloj.t += 80) g = avanzar(g, caras, pasos, reloj.t)
  return g
}

describe('guía del video del rostro', () => {
  it('con la cara en su lugar pide los movimientos en orden y termina de frente', () => {
    const r = { t: 0 }
    let g = ver(GUIA_INICIAL, [FRENTE], 1200, r)
    expect(g.texto).toBe('Voltea a tu izquierda')
    for (const [i, m] of PASOS.entries()) {
      g = ver(g, [HACE[m]], 500, r)
      expect(g.hechos).toBe(i + 1)
      g = ver(g, [FRENTE], 700, r)
    }
    expect(g.fase).toBe('fin')
  })

  it('no avanza con otro movimiento ni con uno de un instante', () => {
    const r = { t: 0 }
    let g = ver(GUIA_INICIAL, [FRENTE], 1200, r)
    g = ver(g, [HACE.derecha], 2000, r)
    expect(g.hechos).toBe(0)
    g = ver(ver(g, [HACE.izquierda], 80, r), [FRENTE], 80, r)
    expect(g.hechos).toBe(0)
  })

  it('dice cómo acomodarse y solo se pone verde cuando está bien', () => {
    const di = (c: Cara) => avanzar(GUIA_INICIAL, [c], PASOS, 0)
    expect(di({ ...FRENTE, alto: 0.15 })).toMatchObject({ texto: 'Acércate un poco', bien: false })
    expect(di({ ...FRENTE, alto: 0.6 })).toMatchObject({ texto: 'Aléjate un poco', bien: false })
    expect(di({ ...FRENTE, x: 0.8 })).toMatchObject({ texto: 'Pon tu cara dentro del círculo' })
    expect(di({ ...FRENTE, giro: 0.4 })).toMatchObject({ texto: 'Mira de frente' })
    expect(di(FRENTE).bien).toBe(true)
  })

  it('vuelve a empezar si la cara se va o aparece otra persona, pero aguanta un parpadeo', () => {
    const r = { t: 0 }
    const g = ver(GUIA_INICIAL, [FRENTE], 1200, r)
    const parpadeo = ver(g, [], 160, r)
    expect(parpadeo).toMatchObject({ fase: 'mover', texto: 'Voltea a tu izquierda' })
    expect(ver(g, [], 2000, { ...r })).toMatchObject({ fase: 'acomodar', hechos: 0 })
    expect(ver(g, [FRENTE, FRENTE], 900, { ...r }).motivo).toMatch(/otra persona/)
  })

  it('si voltea de más y se pierde la cara, le dice que regrese y el giro cuenta', () => {
    const r = { t: 0 }
    const g = ver(GUIA_INICIAL, [FRENTE], 1200, r)
    const perdida = ver(ver(g, [HACE.izquierda], 160, r), [], 700, r)
    expect(perdida).toMatchObject({ hechos: 0, texto: 'Volteaste de más, regresa un poco' })
    expect(ver(perdida, [HACE.izquierda], 80, r).hechos).toBe(1)
    // Si al volver ya no está volteada, no cuenta.
    expect(ver(perdida, [FRENTE], 400, r).hechos).toBe(0)
  })

  it('vuelve a empezar si se tarda demasiado', () => {
    const r = { t: 0 }
    const g = ver(GUIA_INICIAL, [FRENTE], 1200, r)
    expect(avanzar(g, [FRENTE], PASOS, r.t + LIMITE).motivo).toMatch(/tiempo/)
  })
})

it('del sorteo de la base solo se pide voltear a los dos lados, en ese orden', () => {
  expect(soloVoltear(['boca', 'derecha', 'acercate'])).toEqual(['derecha', 'izquierda'])
  expect(soloVoltear(['derecha', 'boca', 'izquierda'])).toEqual(['derecha', 'izquierda'])
  expect(soloVoltear(['acercate', 'izquierda', 'boca'])).toEqual(['izquierda', 'derecha'])
})

describe('revisar un video ya grabado', () => {
  it('reconoce los movimientos solo en el orden que se pidieron', () => {
    const video = [FRENTE, HACE.izquierda, FRENTE, HACE.derecha, FRENTE]
    expect(movimientosVistos(video, PASOS)).toEqual([true, true])
    expect(movimientosVistos(video, ['derecha', 'izquierda'])).toEqual([true, false])
    expect(movimientosVistos([FRENTE, FRENTE], PASOS)).toEqual([false, false])
    expect(movimientosVistos([], PASOS)).toEqual([false, false])
  })
})
