// Bloque B1 · RF-085 · Lee el texto de la identificación en la computadora de quien revisa: ni la
// imagen ni los datos se mandan a ningún servicio, y nada se guarda. El lector (Tesseract, unos 5 MB)
// se baja de la propia app la primera vez que se usa.
import type { Worker } from 'tesseract.js'
import { girar, hojas } from './hojas'
import { leerDatos, type DatosIne } from './datos-ine'

let lector: Promise<Worker> | undefined

function cargarLector(): Promise<Worker> {
  lector ??= (async () => {
    const [
      { createWorker, OEM },
      { default: workerPath },
      { default: corePath },
      { default: letras },
    ] = await Promise.all([
      import('tesseract.js'),
      import('tesseract.js/dist/worker.min.js?url'),
      import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
      import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'),
    ])
    const completa = (dir: string) => new URL(dir, location.href).href
    return createWorker('eng', OEM.LSTM_ONLY, {
      // El lector le agrega "/eng.traineddata.gz" a la dirección: así queda como parámetro y no estorba.
      langPath: `${completa(letras)}?de=`,
      workerPath: completa(workerPath),
      corePath: completa(corePath),
      workerBlobURL: false,
      cacheMethod: 'none',
    })
  })().catch((e) => {
    lector = undefined
    throw e
  })
  return lector
}

/** Suelta la memoria del lector al salir de la revisión. */
export async function soltarLector() {
  const viejo = lector
  lector = undefined
  await (await viejo?.catch(() => undefined))?.terminate()
}

type Caja = { x0: number; y0: number; x1: number; y1: number }
type Renglon = { texto: string; caja: Caja }

const PARA_MAQUINA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<'

async function leer(
  w: Worker,
  imagen: HTMLCanvasElement,
  modo: string,
  solo = '',
): Promise<{
  texto: string
  renglones: Renglon[]
}> {
  await w.setParameters({
    tessedit_pageseg_mode: modo as never,
    tessedit_char_whitelist: solo,
  })
  const { data } = await w.recognize(imagen, {}, { text: true, blocks: true })
  const renglones = (data.blocks ?? []).flatMap((b) =>
    b.paragraphs.flatMap((p) => p.lines.map((l) => ({ texto: l.text, caja: l.bbox }))),
  )
  return { texto: data.text, renglones }
}

/** Recorta una franja, la pasa a grises con buen contraste y la deja con letra de buen tamaño. */
function franja(de: HTMLCanvasElement, caja: Caja): HTMLCanvasElement {
  const ancho = caja.x1 - caja.x0
  const escala = Math.max(1, 1500 / ancho)
  const c = document.createElement('canvas')
  c.width = Math.round(ancho * escala) + 40
  c.height = Math.round((caja.y1 - caja.y0) * escala) + 40
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(de, caja.x0, caja.y0, ancho, caja.y1 - caja.y0, 20, 20, c.width - 40, c.height - 40)
  const imagen = ctx.getImageData(20, 20, c.width - 40, c.height - 40)
  const d = imagen.data
  const cuenta = new Uint32Array(256)
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])
    d[i] = g
    cuenta[g]++
  }
  const total = d.length / 4
  const corte = (parte: number) => {
    let suma = 0
    for (let g = 0; g < 256; g++) if ((suma += cuenta[g]) >= total * parte) return g
    return 255
  }
  // El fondo de la credencial trae dibujos claros: se aclaran, y la letra se oscurece.
  const [negro, blanco] = [corte(0.03), corte(0.6)]
  for (let i = 0; i < d.length; i += 4)
    d[i] =
      d[i + 1] =
      d[i + 2] =
        Math.max(0, Math.min(255, ((d[i] - negro) * 255) / Math.max(1, blanco - negro)))
  ctx.putImageData(imagen, 20, 20)
  return c
}

const DE_MAQUINA = /[A-Z0-9<]{6,}<|MEX[0-9OIB]{4}|<{2,}/

const DEL_FRENTE = /CURP|ELECTOR\b|CLAVE|[A-Z]{4}\d{6}[HM]|[A-Z]{6}\d{8}/

/** Qué tanto se leyó, para quedarse con el mejor giro. */
const puntos = (d: DatosIne | null) =>
  !d
    ? 0
    : (d.seguro ? 10 : 0) +
      (d.cic ? 4 : 0) +
      (d.clave ? 2 : 0) +
      (d.curp ? 2 : 0) +
      (d.vence ? 1 : 0) +
      (d.nombre ? 1 : 0)

export async function leerIne(archivo: Blob): Promise<DatosIne | null> {
  const [w, paginas] = await Promise.all([cargarLector(), hojas(archivo, 2200)])
  let mejor: DatosIne | null = null
  for (const grados of [0, 180, 90, 270]) {
    let texto = ''
    const renglones: string[] = []
    for (const pagina of paginas) {
      const recta = girar(pagina, grados)
      const general = await leer(w, recta, '11')
      texto += `\n${general.texto}`
      // Con la posición de los renglones para máquina se leen otra vez, de cerca y solo con sus letras.
      const zona = general.renglones.filter((r) => DE_MAQUINA.test(r.texto.replace(/\s/g, '')))
      if (zona.length) {
        const alto = Math.max(...zona.map((r) => r.caja.y1 - r.caja.y0))
        const caja = {
          x0: 0,
          x1: recta.width,
          y0: Math.max(0, Math.min(...zona.map((r) => r.caja.y0)) - alto * 2.5),
          y1: Math.min(recta.height, Math.max(...zona.map((r) => r.caja.y1)) + alto * 2.5),
        }
        const cerca = await leer(w, franja(recta, caja), '6', PARA_MAQUINA)
        renglones.push(...cerca.texto.split('\n'))
      }
      // La CURP y la clave de elector van en letra chica: también se leen de cerca.
      const frente = general.renglones.filter((r) => DEL_FRENTE.test(r.texto.toUpperCase()))
      if (frente.length) {
        const alto = Math.max(...frente.map((r) => r.caja.y1 - r.caja.y0))
        const caja = {
          x0: Math.max(0, Math.min(...frente.map((r) => r.caja.x0)) - alto * 2),
          x1: Math.min(recta.width, Math.max(...frente.map((r) => r.caja.x1)) + alto * 8),
          y0: Math.max(0, Math.min(...frente.map((r) => r.caja.y0)) - alto * 2),
          y1: Math.min(recta.height, Math.max(...frente.map((r) => r.caja.y1)) + alto * 4),
        }
        // Va primero: si se leyó bien de cerca, gana.
        texto = `${(await leer(w, franja(recta, caja), '11')).texto}\n${texto}`
      }
    }
    const datos = leerDatos(renglones, texto)
    if (puntos(datos) > puntos(mejor)) mejor = datos
    if (puntos(mejor) >= 5) break
  }
  return mejor
}
