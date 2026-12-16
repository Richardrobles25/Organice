import type { Rect } from './revisar'

// Bloque B1 · Recuadros del escáner y qué parte del video cae dentro de cada uno.

export type Marco = {
  /** Ancho entre alto de lo que se ve de la cámara. */
  vista: number
  /** Ancho entre alto del documento. */
  documento: number
  /** Tarjeta con mica: se revisan reflejos y se piden más orillas. */
  tarjeta: boolean
}

const MARCOS = {
  ine: { vista: 4 / 3, documento: 85.6 / 54, tarjeta: true },
  pasaporte: { vista: 4 / 3, documento: 125 / 88, tarjeta: true },
  hoja: { vista: 3 / 4, documento: 8.5 / 11, tarjeta: false },
  hojaAcostada: { vista: 4 / 3, documento: 11 / 8.5, tarjeta: false },
} satisfies Record<string, Marco>

export type TipoMarco = keyof typeof MARCOS
export const marcoDe = (tipo: TipoMarco): Marco => MARCOS[tipo]

/** Dónde va el recuadro dentro de lo que se ve (de 0 a 1), centrado. */
export function recuadro({ vista, documento }: Marco): Rect {
  const w = Math.min(0.9, (0.9 * documento) / vista)
  const h = (w * vista) / documento
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
}

/**
 * Los teléfonos no enfocan muy de cerca: con una cámara de buena resolución la tarjeta se ve
 * ampliada, para que la persona la deje más lejos y salga nítida.
 */
export const acercamiento = (m: Marco, ancho: number, alto: number, trasera: boolean) =>
  m.tarjeta && trasera && Math.min(ancho, alto) >= 1400 ? 1.7 : 1

/** Esa parte de lo que se ve, en puntos del video (que se recorta al centro para llenar la vista). */
export function enVideo(m: Marco, zoom: number, ancho: number, alto: number, r: Rect): Rect {
  const w = Math.min(ancho, alto * m.vista) / zoom
  const h = w / m.vista
  const x = Math.max(0, (ancho - w) / 2 + r.x * w)
  const y = Math.max(0, (alto - h) / 2 + r.y * h)
  return { x, y, w: Math.min(r.w * w, ancho - x), h: Math.min(r.h * h, alto - y) }
}

export const agrandar = (r: Rect, cuanto: number): Rect => ({
  x: r.x - r.w * cuanto,
  y: r.y - r.h * cuanto,
  w: r.w * (1 + 2 * cuanto),
  h: r.h * (1 + 2 * cuanto),
})
