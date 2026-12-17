// Bloque B1 · RF-085 · Lector de texto (PaddleOCR) en un proceso aparte, para que la página no se trabe.
// Corre en esta computadora: la imagen no se manda a ningún servicio.
import encontrarUrl from './modelos/encontrar.onnx?url'
import leerUrl from './modelos/leer.onnx?url'
import listaDeLetras from './modelos/letras.txt?raw'
import { cajasDe, descifrar, type Renglon } from './letras'
import { abrirModelo } from './motor'

/** Lado mayor al que se busca el texto. */
const LADO = 1600
/** Alto de renglón que espera el modelo. */
const ALTO = 48

const listos = Promise.all([abrirModelo(encontrarUrl), abrirModelo(leerUrl)])
listos.catch(() => {})
const letras = listaDeLetras.replace(/\r/g, '').split('\n')

function lienzo(ancho: number, alto: number) {
  const c = new OffscreenCanvas(ancho, alto)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  return { c, ctx }
}

/** Los colores como los espera el modelo: azul, verde y rojo por separado. */
function entrada(
  ctx: OffscreenCanvasRenderingContext2D,
  media: number[],
  rango: number[],
): [Float32Array, number[]] {
  const { width: w, height: h } = ctx.canvas
  const d = ctx.getImageData(0, 0, w, h).data
  const n = w * h
  const f = new Float32Array(n * 3)
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < n; i++) f[k * n + i] = (d[i * 4 + 2 - k] / 255 - media[k]) / rango[k]
  return [f, [1, 3, h, w]]
}

async function leer(imagen: ImageBitmap): Promise<Renglon[]> {
  const [encontrar, reconocer] = await listos
  const escala = Math.min(1.5, LADO / Math.max(imagen.width, imagen.height))
  const [w, h] = [imagen.width, imagen.height].map((x) =>
    Math.max(32, Math.round((x * escala) / 32) * 32),
  )
  const { ctx } = lienzo(w, h)
  ctx.drawImage(imagen, 0, 0, w, h)
  const { data } = await encontrar(...entrada(ctx, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]))
  const mapa = data as Float32Array

  const renglones: Renglon[] = []
  for (const caja of cajasDe(mapa, w, h)) {
    const ancho = Math.round((caja.ancho / caja.alto) * ALTO)
    if (ancho < 12) continue
    const r = lienzo(Math.max(ALTO, Math.min(2400, ancho)), ALTO)
    // Se recorta de la imagen original, no de la reducida, y ya derecho.
    r.ctx.translate(Math.min(2400, ancho) / 2, ALTO / 2)
    r.ctx.scale(ALTO / caja.alto, ALTO / caja.alto)
    r.ctx.rotate(-caja.angulo)
    r.ctx.translate(-caja.x, -caja.y)
    r.ctx.drawImage(imagen, 0, 0, w, h)
    const sale = await reconocer(...entrada(r.ctx, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]))
    const dice = descifrar(sale.data as Float32Array, sale.dims[1], sale.dims[2], letras)
    if (dice.texto && dice.confianza > 0.5) {
      // La caja, en medidas de la imagen que llegó.
      const enImagen = {
        ...caja,
        x: caja.x / escala,
        y: caja.y / escala,
        ancho: caja.ancho / escala,
        alto: caja.alto / escala,
      }
      renglones.push({ ...dice, caja: enImagen })
    }
  }
  return renglones
}

self.onmessage = async ({ data }: MessageEvent<{ id: number; imagen: ImageBitmap }>) => {
  try {
    self.postMessage({ id: data.id, r: await leer(data.imagen) })
  } catch (e) {
    self.postMessage({ id: data.id, error: String(e) })
  } finally {
    data.imagen.close()
  }
}
