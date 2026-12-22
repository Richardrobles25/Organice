// Achicar y comprimir fotos (RF-060). Aparte de `archivos.ts` para poder usarlo en otro hilo.

/** Intentos para que quepa: lado más largo y calidad. */
const ACHICAR = [
  [2000, 0.7],
  [1600, 0.7],
  [1200, 0.6],
] as const
/** Lado más largo de una foto después de achicarla (buena calidad en pantalla, carga rápida). */
export const MAX_LADO = 2000
/** Lado más largo de la versión chica, la que usan tarjetas y miniaturas. */
export const LADO_CHICO = 800
/** Un PNG más pesado que esto se pasa a JPG cuando el navegador no sabe crear WebP (Safari). */
const MAX_PNG = 300 * 1024

/** Medidas de una foto achicada para que su lado más largo no pase de `maximo`. */
export function medidasReducidas(ancho: number, alto: number, maximo = MAX_LADO) {
  const escala = Math.min(1, maximo / Math.max(ancho, alto))
  return { ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) }
}

/** En el ayudante no hay página: ahí el lienzo es un `OffscreenCanvas`. */
function nuevoLienzo(ancho: number, alto: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document === 'undefined') return new OffscreenCanvas(ancho, alto)
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = alto
  return lienzo
}

const aBlob = (lienzo: HTMLCanvasElement | OffscreenCanvas, tipo: string, calidad: number) =>
  'convertToBlob' in lienzo
    ? lienzo.convertToBlob({ type: tipo, quality: calidad })
    : new Promise<Blob | null>((ok) => lienzo.toBlob(ok, tipo, calidad))

/** Dibuja la foto a esa medida y la comprime: WebP o, si el navegador no puede, JPG. */
async function dibujar(imagen: ImageBitmap, maximo: number, esPng: boolean, calidad = 0.82) {
  const { ancho, alto } = medidasReducidas(imagen.width, imagen.height, maximo)
  const lienzo = nuevoLienzo(ancho, alto)
  const pincel = lienzo.getContext('2d') as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  if (!pincel) return null
  pincel.drawImage(imagen, 0, 0, ancho, alto)
  const blob = await aBlob(lienzo, 'image/webp', calidad)
  // Safari no crea WebP: entrega un PNG, que en una foto pesa varios MB.
  if (!blob || blob.type === 'image/webp') return blob
  // Un logo PNG ligero se queda así para no perder su fondo transparente.
  if (esPng && blob.size <= MAX_PNG) return blob
  // El JPG no tiene transparencia: lo transparente queda blanco y no negro.
  pincel.globalCompositeOperation = 'destination-over'
  pincel.fillStyle = '#fff'
  pincel.fillRect(0, 0, ancho, alto)
  return aBlob(lienzo, 'image/jpeg', calidad)
}

export type FotoLista = { grande: Blob; chica: Blob | null }

/** La grande (que quepa en `tope`) y su versión chica. Falla si el navegador no puede leerla. */
export async function achicarFoto(archivo: File, tope = Infinity): Promise<FotoLista> {
  const imagen = await createImageBitmap(archivo)
  const esPng = archivo.type === 'image/png'
  const comprimida = await dibujar(imagen, MAX_LADO, esPng)
  let grande: Blob = comprimida && comprimida.size < archivo.size ? comprimida : archivo
  for (const [lado, calidad] of ACHICAR) {
    if (grande.size <= tope) break
    const otra = await dibujar(imagen, lado, esPng, calidad)
    if (otra && otra.size < grande.size) grande = otra
  }
  const mini =
    Math.max(imagen.width, imagen.height) > LADO_CHICO
      ? await dibujar(imagen, LADO_CHICO, esPng)
      : null
  imagen.close()
  return { grande, chica: mini && mini.size < grande.size ? mini : null }
}
