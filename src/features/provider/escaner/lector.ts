// Bloque B1 · RF-056 y RF-085 · Lector de texto (Tesseract, unos 5 MB). Trabaja en el mismo aparato: la
// imagen no se manda a ningún servicio. Se baja de la propia app la primera vez que se usa. Lo usan la
// cámara del escáner, para saber que sí es el documento, y la revisión del equipo.
import type { Worker } from 'tesseract.js'

let lector: Promise<Worker> | undefined

export function cargarLector(): Promise<Worker> {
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

/** Suelta la memoria del lector al terminar. */
export async function soltarLector() {
  const viejo = lector
  lector = undefined
  await (await viejo?.catch(() => undefined))?.terminate()
}

export type Caja = { x0: number; y0: number; x1: number; y1: number }
type Renglon = { texto: string; caja: Caja }

export const PARA_MAQUINA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<'

export async function leer(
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
