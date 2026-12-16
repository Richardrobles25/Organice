// Bloque B1 · RF-057 y RF-085 · Detección de caras en el mismo aparato: ni el video ni la foto se
// mandan a ningún servicio. La librería y sus modelos se bajan hasta que se necesitan (pesan), desde
// la propia app.
import type { FaceLandmarks68 } from '@vladmandic/face-api'
import type { Cara } from './guia'

export type FaceApi = typeof import('@vladmandic/face-api')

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
    return api
  })().catch((e) => {
    cargada = undefined
    throw e
  })
  return cargada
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

/** Todas las caras del cuadro de un video en vivo. */
export async function leerCaras(api: FaceApi, video: HTMLVideoElement): Promise<Cara[]> {
  const halladas = await api
    .detectAllFaces(video, new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 }))
    .withFaceLandmarks()
  return halladas.map((h) => medir(h.landmarks, video.videoWidth, video.videoHeight))
}
