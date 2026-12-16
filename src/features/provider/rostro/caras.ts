// Bloque B1 · RF-057 y RF-085 · Detección de caras en el mismo aparato: ni el video ni la foto se
// mandan a ningún servicio. La librería y sus modelos se bajan hasta que se necesitan (pesan), desde
// la propia app.
import type { FaceLandmarks68 } from '@vladmandic/face-api'
import type { Cara } from './guia'

export type FaceApi = typeof import('@vladmandic/face-api')

/** Tamaño al que se revisa el video: lo que se ve en pantalla (3:4), en chico. */
const ANCHO_VISTO = 288
const ALTO_VISTO = 384

let cargada: Promise<FaceApi> | undefined

/** La librería con lo necesario para seguir una cara en vivo (unos 600 KB de modelos). */
export function cargarCaras(): Promise<FaceApi> {
  cargada ??= (async () => {
    const [api, { cargarModelo }] = await Promise.all([
      import('@vladmandic/face-api'),
      import('./modelos'),
    ])
    await Promise.all([
      cargarModelo(api, 'tinyFaceDetector'),
      cargarModelo(api, 'faceLandmark68Net'),
    ])
    await calentar(api)
    return api
  })().catch((e) => {
    cargada = undefined
    throw e
  })
  return cargada
}

const OPCIONES = { inputSize: 224, scoreThreshold: 0.4 }

/** La primera lectura prepara la tarjeta gráfica y tarda: se hace con una imagen vacía, antes de la cámara. */
async function calentar(api: FaceApi) {
  const vacio = document.createElement('canvas')
  vacio.width = ANCHO_VISTO
  vacio.height = ALTO_VISTO
  vacio.getContext('2d')?.fillRect(0, 0, ANCHO_VISTO, ALTO_VISTO)
  try {
    await api.detectAllFaces(vacio, new api.TinyFaceDetectorOptions(OPCIONES))
    await api.nets.faceLandmark68Net.detectLandmarks(vacio)
  } catch {
    // Si no se puede calentar, solo tarda más la primera vez.
  }
}

const entre = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Dónde está la cara y qué hace, en medidas que no dependen de la cámara. `x`, `y` y `alto` van de
 * 0 a 1 sobre la parte que se ve en pantalla (proporción 3:4, recortada al centro).
 */
export function medir(puntos: FaceLandmarks68, ancho: number, alto: number): Cara {
  const p = puntos.positions
  const [vistoAncho, vistoAlto] = [Math.min(ancho, alto * 0.75), Math.min(alto, ancho / 0.75)]
  const ceja = Math.min(...p.slice(17, 27).map((q) => q.y))
  const barba = p[8].y
  const [izq, der] = [entre(p[30], p[0]), entre(p[30], p[16])]
  return {
    x: ((p[0].x + p[16].x) / 2 - (ancho - vistoAncho) / 2) / vistoAncho,
    y: ((ceja + barba) / 2 - (alto - vistoAlto) / 2) / vistoAlto,
    alto: (barba - ceja) / vistoAlto,
    // Positivo = voltea a SU izquierda (en la imagen sin espejo, la nariz se va a la derecha).
    giro: (izq - der) / (izq + der),
    boca: entre(p[62], p[66]) / entre(p[60], p[64]),
  }
}

let lienzo: HTMLCanvasElement | undefined

/**
 * Todas las caras del cuadro de un video en vivo. Se revisa una copia chica de lo que se ve: en un
 * teléfono es mucho más rápido que el video completo.
 */
export async function leerCaras(api: FaceApi, video: HTMLVideoElement): Promise<Cara[]> {
  if (!lienzo) {
    lienzo = document.createElement('canvas')
    lienzo.width = ANCHO_VISTO
    lienzo.height = ALTO_VISTO
  }
  const { videoWidth: w, videoHeight: h } = video
  const [corteW, corteH] = [Math.min(w, h * 0.75), Math.min(h, w / 0.75)]
  lienzo
    .getContext('2d')!
    .drawImage(
      video,
      (w - corteW) / 2,
      (h - corteH) / 2,
      corteW,
      corteH,
      0,
      0,
      ANCHO_VISTO,
      ALTO_VISTO,
    )
  const halladas = await api
    .detectAllFaces(lienzo, new api.TinyFaceDetectorOptions(OPCIONES))
    .withFaceLandmarks()
  return halladas.map((x) => medir(x.landmarks, ANCHO_VISTO, ALTO_VISTO))
}
