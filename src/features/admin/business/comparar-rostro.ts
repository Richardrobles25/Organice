// Bloque B1 · RF-085 · Compara la cara del video con la foto de la identificación, en la computadora
// de quien revisa: nada se manda a ningún servicio y el resultado no se guarda. Es una ayuda: la
// decisión siempre la toma una persona. Corre en un proceso aparte (`rostro.worker.ts`) y, si el
// navegador no puede, en la página.
import { cargarCaras, medir, type FaceApi } from '@/features/provider/rostro/caras'
import { movimientosVistos, type Cara, type Movimiento } from '@/features/provider/rostro/guia'
import { girar, lienzo } from './hojas'
import { cargarRasgos, juntar, rasgosDe, semejanza } from './rasgos-cara'

/**
 * Semejanza entre dos caras (de -1 a 1). Desde `SI` confunde a menos de 1 de cada 1,000 personas
 * distintas; debajo de `NO` casi siempre es otra. Medidos en `lectura/modelos/LEEME.md`.
 */
const SI = 0.42
const NO = 0.3

export type Parecido = 'si' | 'duda' | 'no'

export const parecido = (s: number): Parecido => (s >= SI ? 'si' : s >= NO ? 'duda' : 'no')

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

/** Además de seguir la cara, los modelos para encontrarla en una credencial y compararla (16 MB). */
function cargarComparador(): Promise<FaceApi> {
  completa ??= cargarCaras()
    .then(async (api) => {
      const { cargarModelo } = await import('@/features/provider/rostro/modelos')
      await Promise.all([cargarModelo(api, 'ssdMobilenetv1'), cargarRasgos()])
      return api
    })
    .catch((e) => {
      completa = undefined
      throw e
    })
  return completa
}

/** El recorte como imagen. En el proceso aparte el lienzo es de otro tipo. */
async function aFoto(c: HTMLCanvasElement | OffscreenCanvas): Promise<string> {
  if (!('convertToBlob' in c)) return c.toDataURL('image/jpeg', 0.85)
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
  return new Promise((listo, falla) => {
    const lector = new FileReader()
    lector.onload = () => listo(lector.result as string)
    lector.onerror = () => falla(lector.error)
    lector.readAsDataURL(blob)
  })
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
    rasgos: await rasgosDe(de, mayor.landmarks.positions),
    foto: await aFoto(c),
    confianza: mayor.detection.score,
  }
}

async function caraDeIdentificacion(
  api: FaceApi,
  paginas: HTMLCanvasElement[],
): Promise<Hallada | null> {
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

/** De dónde salen los cuadros del video: del archivo directo o de un reproductor escondido. */
export type Cuadros = {
  total: number
  /** Los cuadros en esos segundos, en orden. Cada lienzo se usa antes de pedir el siguiente. */
  en(segundos: number[]): AsyncIterable<{ t: number; c: HTMLCanvasElement }>
}

async function revisarVideo(
  api: FaceApi,
  video: Cuadros,
): Promise<{ cuadros: Cara[]; caras: Hallada[] }> {
  const cuadros: Cara[] = []
  const deFrente: { t: number; giro: number }[] = []
  const opciones = new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 })
  const cuantos = Math.min(CUADROS, Math.ceil(video.total / CADA))
  for await (const { t, c } of video.en(Array.from({ length: cuantos }, (_, n) => n * CADA))) {
    const hallada = await api.detectSingleFace(c, opciones).withFaceLandmarks()
    if (!hallada) continue
    const cara = medir(hallada.landmarks, c.width, c.height)
    cuadros.push(cara)
    if (Math.abs(cara.giro) < 0.18 && cara.boca < 0.25)
      deFrente.push({ t, giro: Math.abs(cara.giro) })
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
  for await (const { c } of video.en([...new Set(momentos.filter((t) => t !== undefined))])) {
    const cara = await buscarCara(api, c)
    if (cara) caras.push(cara)
  }
  return { cuadros, caras }
}

export async function compararRostro(
  identificacion: HTMLCanvasElement[],
  video: Cuadros,
  movimientos: Movimiento[],
): Promise<Comparacion> {
  const api = await cargarComparador()
  const deId = await caraDeIdentificacion(api, identificacion)
  if (!deId) return { falta: 'identificacion' }
  const { cuadros, caras } = await revisarVideo(api, video)
  if (!caras.length) return { falta: 'video' }

  // Todas las tomas del video juntas contra la identificación; se enseña la que más se parece a ella.
  const delVideo = juntar(caras.map((x) => x.rasgos))
  const mejor = caras.reduce((a, b) =>
    semejanza(b.rasgos, deId.rasgos) > semejanza(a.rasgos, deId.rasgos) ? b : a,
  )
  return {
    parecido: parecido(semejanza(delVideo, deId.rasgos)),
    fotos: { identificacion: deId.foto, video: mejor.foto },
    movimientos: movimientosVistos(cuadros, movimientos),
    // Cada toma contra las demás: si en algún momento se pone otra persona, no se parece al resto.
    mismaPersona: caras.every(
      (x) => caras.filter((y) => semejanza(x.rasgos, y.rasgos) >= NO).length > caras.length / 2,
    ),
  }
}
