import type { MouseEvent } from 'react'

/**
 * ¿El clic cayó en lo negro del visor? La foto ocupa toda la caja aunque se vea más chica: también
 * cuenta como afuera lo que queda vacío a sus lados.
 */
export function esAfuera(e: MouseEvent): boolean {
  const en = e.target as Element
  if (en instanceof HTMLImageElement && en.naturalWidth) {
    const caja = en.getBoundingClientRect()
    const escala = Math.min(caja.width / en.naturalWidth, caja.height / en.naturalHeight)
    return (
      Math.abs(e.clientX - (caja.left + caja.width / 2)) > (en.naturalWidth * escala) / 2 ||
      Math.abs(e.clientY - (caja.top + caja.height / 2)) > (en.naturalHeight * escala) / 2
    )
  }
  return !en.closest('button, a, p, span, img, iframe')
}
