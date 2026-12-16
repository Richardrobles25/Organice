import type { PDFDocumentProxy } from 'pdfjs-dist'

/** Abre un PDF en la misma computadora, lo pasa a `usar` y lo suelta al terminar. */
export async function conPdf<T>(
  archivo: Blob,
  usar: (pdf: PDFDocumentProxy) => Promise<T>,
): Promise<T> {
  const [pdfjs, { default: trabajador }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = trabajador
  const tarea = pdfjs.getDocument({ data: await archivo.arrayBuffer() })
  try {
    return await usar(await tarea.promise)
  } finally {
    await tarea.destroy()
  }
}
