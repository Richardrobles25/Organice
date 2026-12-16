// Bloque B1 · RF-085 · Una identificación como imágenes, para buscar la cara o leer su texto.
import { conPdf } from './pdf'

export function lienzo(ancho: number, alto: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(ancho))
  c.height = Math.max(1, Math.round(alto))
  return { c, ctx: c.getContext('2d', { willReadFrequently: true })! }
}

/** La identificación como imágenes: la foto tal cual o las primeras hojas del PDF. */
export async function hojas(archivo: Blob, lado = 1600): Promise<HTMLCanvasElement[]> {
  if (!archivo.type.startsWith('application/pdf')) {
    const imagen = await createImageBitmap(archivo)
    const escala = Math.min(1, lado / Math.max(imagen.width, imagen.height))
    const { c, ctx } = lienzo(imagen.width * escala, imagen.height * escala)
    ctx.drawImage(imagen, 0, 0, c.width, c.height)
    imagen.close()
    return [c]
  }
  return conPdf(archivo, async (pdf) => {
    const lista: HTMLCanvasElement[] = []
    for (let n = 1; n <= Math.min(pdf.numPages, 2); n++) {
      const hoja = await pdf.getPage(n)
      const base = hoja.getViewport({ scale: 1 })
      const viewport = hoja.getViewport({ scale: lado / Math.max(base.width, base.height) })
      const { c } = lienzo(viewport.width, viewport.height)
      await hoja.render({ canvas: c, viewport }).promise
      lista.push(c)
    }
    return lista
  })
}

export function girar(de: HTMLCanvasElement, grados: number): HTMLCanvasElement {
  if (!grados) return de
  const acostada = grados % 180 !== 0
  const { c, ctx } = lienzo(acostada ? de.height : de.width, acostada ? de.width : de.height)
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((grados * Math.PI) / 180)
  ctx.drawImage(de, -de.width / 2, -de.height / 2)
  return c
}
