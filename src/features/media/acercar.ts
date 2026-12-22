// Acercar una foto en el teléfono: la foto crece dentro de su hoja y se recorre con el
// desplazamiento normal, que es lo que se siente más fluido.

export const ZOOM_DOBLE_TOQUE = 2.5
const ZOOM_MAXIMO = 4

export function distancia(dedos: { [n: number]: { clientX: number; clientY: number } }): number {
  return Math.hypot(dedos[0].clientX - dedos[1].clientX, dedos[0].clientY - dedos[1].clientY)
}

/** Deja la hoja en ese acercamiento sin mover el punto (x, y) de la pantalla. Devuelve el que quedó. */
export function acercar(hoja: HTMLElement, zoom: number, x: number, y: number): number {
  const antes = Number(hoja.dataset.zoom ?? 1)
  const nuevo = Math.min(ZOOM_MAXIMO, Math.max(1, zoom))
  const foto = hoja.querySelector('img')
  if (!foto || nuevo === antes) return nuevo
  const caja = hoja.getBoundingClientRect()
  const [dx, dy] = [x - caja.left, y - caja.top]
  const izquierda = ((hoja.scrollLeft + dx) * nuevo) / antes - dx
  const arriba = ((hoja.scrollTop + dy) * nuevo) / antes - dy
  hoja.dataset.zoom = String(nuevo)
  foto.style.width = foto.style.height = nuevo === 1 ? '' : `${nuevo * 100}%`
  hoja.scrollLeft = izquierda
  hoja.scrollTop = arriba
  return nuevo
}
