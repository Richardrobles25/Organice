// Bloque B1 · RF-085 · Lee el primer QR de un documento (imagen o PDF) en la misma computadora: el
// archivo no se manda a ningún servicio. Las dos librerías se bajan hasta que se necesitan.

/** Hojas de un PDF en las que se busca. */
const HOJAS = 4
/** Lado mayor con el que se lee; un QR muy grande o muy chico a veces solo sale en una medida. */
const MEDIDAS = [1800, 1000]

export async function leerQr(archivo: Blob): Promise<string | null> {
  const { default: jsQR } = await import('jsqr')
  const lienzo = document.createElement('canvas')
  const ctx = lienzo.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null

  const buscar = () => {
    const { data, width, height } = ctx.getImageData(0, 0, lienzo.width, lienzo.height)
    return jsQR(data, width, height)?.data || null
  }
  const preparar = (ancho: number, alto: number, medida: number) => {
    const escala = medida / Math.max(ancho, alto)
    lienzo.width = Math.max(1, Math.round(ancho * escala))
    lienzo.height = Math.max(1, Math.round(alto * escala))
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, lienzo.width, lienzo.height)
    return escala
  }

  if (!archivo.type.startsWith('application/pdf')) {
    const imagen = await createImageBitmap(archivo)
    try {
      for (const medida of MEDIDAS) {
        preparar(imagen.width, imagen.height, medida)
        ctx.drawImage(imagen, 0, 0, lienzo.width, lienzo.height)
        const texto = buscar()
        if (texto) return texto
      }
      return null
    } finally {
      imagen.close()
    }
  }

  const [pdfjs, { default: trabajador }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = trabajador
  const tarea = pdfjs.getDocument({ data: await archivo.arrayBuffer() })
  try {
    const pdf = await tarea.promise
    for (let n = 1; n <= Math.min(pdf.numPages, HOJAS); n++) {
      const hoja = await pdf.getPage(n)
      const base = hoja.getViewport({ scale: 1 })
      for (const medida of MEDIDAS) {
        const escala = preparar(base.width, base.height, medida)
        await hoja.render({ canvas: lienzo, viewport: hoja.getViewport({ scale: escala }) }).promise
        const texto = buscar()
        if (texto) return texto
      }
    }
    return null
  } finally {
    await tarea.destroy()
  }
}
