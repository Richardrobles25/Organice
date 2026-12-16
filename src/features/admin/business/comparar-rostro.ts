// Bloque B1 · RF-085 · Compara la cara del video con la foto de la identificación, en la computadora
// de quien revisa: nada se manda a ningún servicio y el resultado no se guarda. Es una ayuda: la
// decisión siempre la toma una persona.
import { cargarCaras, medir, type FaceApi } from '@/features/provider/rostro/caras'
import { movimientosVistos, type Cara, type Movimiento } from '@/features/provider/rostro/guia'
import { conPdf } from './pdf'

/** Distancia entre dos caras: con menos de `SI` casi siempre es la misma persona; con más de `NO`, otra. */
const SI = 0.5
const NO = 0.6

export type Parecido = 'si' | 'duda' | 'no'

export const parecido = (distancia: number): Parecido =>
  distancia <= SI ? 'si' : distancia <= NO ? 'duda' : 'no'

export type Comparacion =
  | { falta: 'identificacion' | 'video' }
  | {
      falta?: undefined
      parecido: Parecido
      /** Recortes para comparar a simple vista. */
      fotos: { identificacion: string; video: string }
      /** Cada movimiento que se pidió, si se ve en el video y en orden. */
      movimientos: boolean[]
      /** La misma cara de principio a fin. */
      mismaPersona: boolean
    }

type Hallada = { rasgos: Float32Array; foto: string }

/** Segundos entre los cuadros que se revisan, y tope de cuadros. */
const CADA = 0.2
const CUADROS = 220

let completa: Promise<FaceApi> | undefined

/** Además de seguir la cara, los modelos para encontrarla en una credencial y compararla (12 MB). */
function cargarComparador(): Promise<FaceApi> {
  completa ??= cargarCaras()
    .then(async (api) => {
      const { cargarModelo } = await import('@/features/provider/rostro/modelos')
      await Promise.all([
        cargarModelo(api, 'ssdMobilenetv1'),
        cargarModelo(api, 'faceRecognitionNet'),
      ])
      return api
    })
    .catch((e) => {
      completa = undefined
      throw e
    })
  return completa
}

function lienzo(ancho: number, alto: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(ancho))
  c.height = Math.max(1, Math.round(alto))
  return { c, ctx: c.getContext('2d', { willReadFrequently: true })! }
}

/** La identificación como imágenes: la foto tal cual o las primeras hojas del PDF. */
async function hojas(archivo: Blob): Promise<HTMLCanvasElement[]> {
  const LADO = 1600
  if (!archivo.type.startsWith('application/pdf')) {
    const imagen = await createImageBitmap(archivo)
    const escala = Math.min(1, LADO / Math.max(imagen.width, imagen.height))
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
      const viewport = hoja.getViewport({ scale: LADO / Math.max(base.width, base.height) })
      const { c } = lienzo(viewport.width, viewport.height)
      await hoja.render({ canvas: c, viewport }).promise
      lista.push(c)
    }
    return lista
  })
}

function girar(de: HTMLCanvasElement, grados: number): HTMLCanvasElement {
  if (!grados) return de
  const acostada = grados % 180 !== 0
  const { c, ctx } = lienzo(acostada ? de.height : de.width, acostada ? de.width : de.height)
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((grados * Math.PI) / 180)
  ctx.drawImage(de, -de.width / 2, -de.height / 2)
  return c
}

/** La cara más grande (la INE trae otra chiquita) con sus rasgos y un recorte para verla. */
async function buscarCara(
  api: FaceApi,
  de: HTMLCanvasElement,
  seguridad = 0.4,
): Promise<(Hallada & { confianza: number }) | null> {
  const caras = await api
    .detectAllFaces(de, new api.SsdMobilenetv1Options({ minConfidence: seguridad }))
    .withFaceLandmarks()
    .withFaceDescriptors()
  const mayor = caras.sort((a, b) => b.detection.box.area - a.detection.box.area)[0]
  if (!mayor) return null
  const { x, y, width, height } = mayor.detection.box
  const lado = Math.max(width, height) * 1.5
  const { c, ctx } = lienzo(240, 240)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 240, 240)
  ctx.drawImage(de, x + width / 2 - lado / 2, y + height / 2 - lado / 2, lado, lado, 0, 0, 240, 240)
  return {
    rasgos: mayor.descriptor,
    foto: c.toDataURL('image/jpeg', 0.85),
    confianza: mayor.detection.score,
  }
}

async function caraDeIdentificacion(api: FaceApi, archivo: Blob): Promise<Hallada | null> {
  const paginas = await hojas(archivo)
  // Si la foto viene acostada o de cabeza, se queda con el giro en el que la cara es más clara.
  let mejor: (Hallada & { confianza: number }) | null = null
  for (const grados of [0, 90, 270, 180]) {
    for (const pagina of paginas) {
      const cara = await buscarCara(api, girar(pagina, grados))
      if (cara && cara.confianza > (mejor?.confianza ?? 0)) mejor = cara
    }
    if (mejor && mejor.confianza > 0.8) break
  }
  return mejor
}

const evento = (v: HTMLVideoElement, nombre: string) =>
  new Promise<void>((listo, falla) => {
    v.addEventListener(nombre, () => listo(), { once: true })
    v.addEventListener('error', () => falla(new Error('video')), { once: true })
  })

async function revisarVideo(
  api: FaceApi,
  archivo: Blob,
): Promise<{ cuadros: Cara[]; caras: Hallada[] }> {
  const url = URL.createObjectURL(archivo)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  try {
    const abierto = evento(v, 'loadeddata')
    v.src = url
    await abierto
    // Los videos recién grabados no traen su duración hasta que se recorren una vez.
    if (!Number.isFinite(v.duration)) {
      const final = evento(v, 'seeked')
      v.currentTime = 1e7
      await final
    }
    const total = Number.isFinite(v.duration) ? v.duration : v.currentTime
    const { c, ctx } = lienzo(v.videoWidth, v.videoHeight)
    const ir = async (t: number) => {
      const listo = evento(v, 'seeked')
      v.currentTime = t
      await listo
      ctx.drawImage(v, 0, 0)
    }

    const cuadros: Cara[] = []
    const deFrente: number[] = []
    const opciones = new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 })
    for (let n = 0; n < CUADROS && n * CADA < total; n++) {
      await ir(n * CADA)
      const hallada = await api.detectSingleFace(c, opciones).withFaceLandmarks()
      if (!hallada) continue
      const cara = medir(hallada.landmarks, c.width, c.height)
      cuadros.push(cara)
      if (Math.abs(cara.giro) < 0.18 && cara.boca < 0.25) deFrente.push(n * CADA)
    }

    // Cinco momentos de frente repartidos en todo el video.
    const momentos = [0, 0.25, 0.5, 0.75, 1].map(
      (f) => deFrente[Math.round(f * (deFrente.length - 1))],
    )
    const caras: Hallada[] = []
    for (const t of new Set(momentos)) {
      if (t === undefined) continue
      await ir(t)
      const cara = await buscarCara(api, c)
      if (cara) caras.push(cara)
    }
    return { cuadros, caras }
  } finally {
    v.removeAttribute('src')
    v.load()
    URL.revokeObjectURL(url)
  }
}

export async function compararRostro(
  identificacion: Blob,
  video: Blob,
  movimientos: Movimiento[],
): Promise<Comparacion> {
  const api = await cargarComparador()
  const deId = await caraDeIdentificacion(api, identificacion)
  if (!deId) return { falta: 'identificacion' }
  const { cuadros, caras } = await revisarVideo(api, video)
  if (!caras.length) return { falta: 'video' }

  const orden = caras
    .map((x) => ({ ...x, d: api.euclideanDistance(x.rasgos, deId.rasgos) }))
    .sort((a, b) => a.d - b.d)
  const media = orden[Math.floor(orden.length / 2)]
  return {
    parecido: parecido(media.d),
    fotos: { identificacion: deId.foto, video: media.foto },
    movimientos: movimientosVistos(cuadros, movimientos),
    mismaPersona: caras.every((x) => api.euclideanDistance(x.rasgos, caras[0].rasgos) <= NO),
  }
}
