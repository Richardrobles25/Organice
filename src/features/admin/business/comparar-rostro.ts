// Bloque B1 · RF-085 · Compara la cara del video con la foto de la identificación, en la computadora
// de quien revisa: nada se manda a ningún servicio y el resultado no se guarda. Es una ayuda: la
// decisión siempre la toma una persona.
import { cargarCaras, medir, type FaceApi } from '@/features/provider/rostro/caras'
import { movimientosVistos, type Cara, type Movimiento } from '@/features/provider/rostro/guia'
import { girar, hojas, lienzo } from './hojas'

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
const MOMENTOS = 7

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

type Punto = { x: number; y: number }
type Puntos = { getLeftEye(): Punto[]; getRightEye(): Punto[]; getMouth(): Punto[] }

const centro = (p: Punto[]): Punto => ({
  x: p.reduce((t, q) => t + q.x, 0) / p.length,
  y: p.reduce((t, q) => t + q.y, 0) / p.length,
})

/** Lado del recorte que espera el modelo. */
const LADO = 150

/** La cara derecha (ojos a nivel) y siempre en el mismo lugar, para comparar parte con parte. */
function enderezar(de: HTMLCanvasElement, puntos: Puntos, espejo: boolean): HTMLCanvasElement {
  const [izq, der, boca] = [puntos.getLeftEye(), puntos.getRightEye(), puntos.getMouth()].map(
    centro,
  )
  const alto =
    (Math.hypot(izq.x - boca.x, izq.y - boca.y) + Math.hypot(der.x - boca.x, der.y - boca.y)) / 2
  const medio = centro([izq, der, boca])
  const { c, ctx } = lienzo(LADO, LADO)
  ctx.imageSmoothingQuality = 'high'
  if (espejo) {
    ctx.translate(LADO, 0)
    ctx.scale(-1, 1)
  }
  ctx.translate(LADO / 2, LADO * 0.43)
  ctx.scale((LADO * 0.45) / alto, (LADO * 0.45) / alto)
  ctx.rotate(-Math.atan2(der.y - izq.y, der.x - izq.x))
  ctx.drawImage(de, -medio.x, -medio.y)
  return c
}

/**
 * Quita lo que no es de la cara: el color de la luz (un foco o una cortina roja) y lo lavado o
 * oscuro de la foto. `gris` además quita todo el color, como en una credencial desteñida.
 */
export function emparejar(d: Uint8ClampedArray, gris: boolean) {
  const n = d.length / 4
  const canales = [0, 1, 2].map((k) => {
    const cuenta = new Uint32Array(256)
    for (let i = k; i < d.length; i += 4) cuenta[d[i]]++
    const corte = (parte: number) => {
      let suma = 0
      for (let v = 0; v < 256; v++) if ((suma += cuenta[v]) >= n * parte) return v
      return 255
    }
    return [corte(0.02), corte(0.98)]
  })
  for (let i = 0; i < d.length; i += 4) {
    const v = canales.map(([min, max], k) =>
      Math.max(0, Math.min(255, ((d[i + k] - min) * 235) / Math.max(24, max - min) + 10)),
    )
    const luz = 0.3 * v[0] + 0.5 * v[1] + 0.2 * v[2]
    for (let k = 0; k < 3; k++) d[i + k] = gris ? luz : v[k]
  }
}

const promedio = (todos: Float32Array[]): Float32Array =>
  todos[0].map((_, i) => todos.reduce((t, r) => t + r[i], 0) / todos.length)

/** Los rasgos de una cara: el promedio de verla derecha y en espejo, con color y sin color. */
export async function rasgosDe(
  api: FaceApi,
  de: HTMLCanvasElement,
  puntos: Puntos,
): Promise<Float32Array> {
  const vistas = [false, true].flatMap((espejo) =>
    [false, true].map((gris) => {
      const c = enderezar(de, puntos, espejo)
      const ctx = c.getContext('2d')!
      const imagen = ctx.getImageData(0, 0, LADO, LADO)
      emparejar(imagen.data, gris)
      ctx.putImageData(imagen, 0, 0)
      return c
    }),
  )
  return promedio((await api.computeFaceDescriptor(vistas)) as Float32Array[])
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
  const mayor = caras.sort((a, b) => b.detection.box.area - a.detection.box.area)[0]
  if (!mayor) return null
  const { x, y, width, height } = mayor.detection.box
  const lado = Math.max(width, height) * 1.5
  const { c, ctx } = lienzo(240, 240)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 240, 240)
  ctx.drawImage(de, x + width / 2 - lado / 2, y + height / 2 - lado / 2, lado, lado, 0, 0, 240, 240)
  return {
    rasgos: await rasgosDe(api, de, mayor.landmarks),
    foto: c.toDataURL('image/jpeg', 0.85),
    confianza: mayor.detection.score,
  }
}

async function caraDeIdentificacion(api: FaceApi, archivo: Blob): Promise<Hallada | null> {
  const paginas = await hojas(archivo)
  // Si la foto viene acostada o de cabeza, se queda con el giro en el que la cara es más clara.
  let mejor: (Hallada & { confianza: number }) | null = null
  // En una credencial lavada cuesta más verla: si no aparece, se busca con menos exigencia.
  for (const seguridad of [0.4, 0.15]) {
    for (const grados of [0, 90, 270, 180]) {
      for (const pagina of paginas) {
        const cara = await buscarCara(api, girar(pagina, grados), seguridad)
        if (cara && cara.confianza > (mejor?.confianza ?? 0)) mejor = cara
      }
      if (mejor && mejor.confianza > 0.8) break
    }
    if (mejor) break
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
    const deFrente: { t: number; giro: number }[] = []
    const opciones = new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 })
    for (let n = 0; n < CUADROS && n * CADA < total; n++) {
      await ir(n * CADA)
      const hallada = await api.detectSingleFace(c, opciones).withFaceLandmarks()
      if (!hallada) continue
      const cara = medir(hallada.landmarks, c.width, c.height)
      cuadros.push(cara)
      if (Math.abs(cara.giro) < 0.18 && cara.boca < 0.25)
        deFrente.push({ t: n * CADA, giro: Math.abs(cara.giro) })
    }

    // Siete momentos repartidos en todo el video: de cada tramo, donde mira más de frente.
    const momentos = Array.from({ length: MOMENTOS }, (_, i) => {
      const tramo = deFrente.slice(
        Math.floor((i * deFrente.length) / MOMENTOS),
        Math.floor(((i + 1) * deFrente.length) / MOMENTOS),
      )
      return tramo.sort((a, b) => a.giro - b.giro)[0]?.t
    })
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
