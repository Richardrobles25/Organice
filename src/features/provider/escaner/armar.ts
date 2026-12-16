// Bloque B1 · RF-056 y RF-062 · Junta las fotos del escáner en un solo archivo, en el mismo aparato:
// frente y vuelta de la INE en una imagen; varias hojas en un PDF.

const aJpg = (lienzo: HTMLCanvasElement, calidad: number) =>
  new Promise<Blob>((listo, falla) =>
    lienzo.toBlob((b) => (b ? listo(b) : falla(new Error('imagen'))), 'image/jpeg', calidad),
  )

/** Una debajo de la otra, al mismo ancho. */
function apilar(fotos: HTMLCanvasElement[]): HTMLCanvasElement {
  const ancho = Math.min(1500, Math.max(...fotos.map((f) => f.width)))
  const SEPARA = 24
  const altos = fotos.map((f) => Math.round((f.height * ancho) / f.width))
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = altos.reduce((a, b) => a + b, 0) + SEPARA * (fotos.length - 1)
  const ctx = lienzo.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, lienzo.width, lienzo.height)
  let y = 0
  fotos.forEach((f, i) => {
    ctx.drawImage(f, 0, y, ancho, altos[i])
    y += altos[i] + SEPARA
  })
  return lienzo
}

export type Hoja = { jpg: Uint8Array; ancho: number; alto: number }

/** Un PDF con una foto JPG por hoja, al ancho de una hoja carta. */
export function pdfDeFotos(hojas: Hoja[]): Uint8Array<ArrayBuffer> {
  const texto = new TextEncoder()
  const partes: Uint8Array[] = []
  const inicio: number[] = []
  let largo = 0
  const poner = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? texto.encode(x) : x
    partes.push(b)
    largo += b.length
  }
  const objeto = (n: number, cuerpo: string, datos?: Uint8Array) => {
    inicio[n] = largo
    poner(`${n} 0 obj\n${cuerpo}\n`)
    if (datos) {
      poner('stream\n')
      poner(datos)
      poner('\nendstream\n')
    }
    poner('endobj\n')
  }
  poner('%PDF-1.4\n')
  objeto(1, '<</Type/Catalog/Pages 2 0 R>>')
  objeto(
    2,
    `<</Type/Pages/Count ${hojas.length}/Kids[${hojas.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`,
  )
  hojas.forEach(({ jpg, ancho, alto }, i) => {
    const n = 3 + i * 3
    const escala = (alto > ancho ? 612 : 792) / ancho
    const [w, h] = [ancho * escala, alto * escala].map((x) => x.toFixed(2))
    const dibujo = texto.encode(`q ${w} 0 0 ${h} 0 0 cm /F Do Q`)
    objeto(
      n,
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Contents ${n + 1} 0 R/Resources<</XObject<</F ${n + 2} 0 R>>>>>>`,
    )
    objeto(n + 1, `<</Length ${dibujo.length}>>`, dibujo)
    objeto(
      n + 2,
      `<</Type/XObject/Subtype/Image/Width ${ancho}/Height ${alto}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>`,
      jpg,
    )
  })
  const tabla = largo
  const total = 3 + hojas.length * 3
  poner(`xref\n0 ${total}\n0000000000 65535 f \n`)
  for (let n = 1; n < total; n++) poner(`${String(inicio[n]).padStart(10, '0')} 00000 n \n`)
  poner(`trailer\n<</Size ${total}/Root 1 0 R>>\nstartxref\n${tabla}\n%%EOF`)
  const todo = new Uint8Array(largo)
  let donde = 0
  for (const p of partes) {
    todo.set(p, donde)
    donde += p.length
  }
  return todo
}

/** El archivo que se sube: una imagen (tarjeta, o una sola hoja) o un PDF con todas las hojas. */
export async function armarArchivo(
  fotos: HTMLCanvasElement[],
  { nombre, juntas }: { nombre: string; juntas: boolean },
): Promise<File> {
  if (juntas || fotos.length === 1) {
    const jpg = await aJpg(fotos.length === 1 ? fotos[0] : apilar(fotos), 0.9)
    return new File([jpg], `${nombre}.jpg`, { type: 'image/jpeg' })
  }
  const hojas: Hoja[] = []
  for (const f of fotos) {
    const jpg = new Uint8Array(await (await aJpg(f, 0.75)).arrayBuffer())
    hojas.push({ jpg, ancho: f.width, alto: f.height })
  }
  return new File([pdfDeFotos(hojas)], `${nombre}.pdf`, { type: 'application/pdf' })
}
