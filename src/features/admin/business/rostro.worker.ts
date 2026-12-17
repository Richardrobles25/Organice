// Bloque B1 · RF-085 · La comparación de las caras, en un proceso aparte.
import './lectura/como-pagina'
import type { Movimiento } from '@/features/provider/rostro/guia'
import { compararRostro } from './comparar-rostro'
import { cuadrosDelArchivo } from './cuadros-video'
import { lienzo } from './hojas'

export type PideComparar = {
  identificacion: ImageBitmap[]
  video: Blob
  movimientos: Movimiento[]
}

self.onmessage = async ({ data }: MessageEvent<PideComparar & { id: number }>) => {
  try {
    const paginas = data.identificacion.map((x) => {
      const { c, ctx } = lienzo(x.width, x.height)
      ctx.drawImage(x, 0, 0)
      x.close()
      return c
    })
    const r = await compararRostro(paginas, await cuadrosDelArchivo(data.video), data.movimientos)
    self.postMessage({ id: data.id, r })
  } catch (e) {
    self.postMessage({ id: data.id, error: String(e) })
  }
}
