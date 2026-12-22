import type { SupabaseClient } from '@supabase/supabase-js'
import { MAX_BYTES } from '@/shared/lib/archivos'

// Imágenes arrastradas desde otra página (Google Imágenes, Pinterest…): el navegador no entrega un
// archivo, solo la dirección de la imagen (y su HTML). Se descarga para subirla como cualquier foto:
// primero aquí y, si la página no deja, con la función de servidor `traer-imagen`. Si tampoco se
// puede, se avisa cómo copiarla y pegarla, que funciona en casi todas las páginas.

export const NO_SE_PUDO_TRAER = 'Esa página no deja arrastrar la imagen'
export const COMO_TRAERLA =
  'Cópiala (clic derecho, "Copiar imagen"), pon el mouse sobre este recuadro y pégala con Ctrl + V, o Cmd + V en Mac.'

const ES_IMAGEN = /\.(jpe?g|png|webp|avif|gif)(\?|#|$)/i

/** La foto original que esconde el enlace de un buscador (Google y Bing); la que se ve es chica. */
function original(enlace: string | null | undefined): string[] {
  try {
    const p = new URL(enlace ?? '').searchParams
    const url = p.get('imgurl') ?? p.get('mediaurl')
    return url && /^https?:\/\//i.test(url) ? [url] : []
  } catch {
    return []
  }
}

/**
 * Lo que se soltó: por cada imagen, las direcciones que se pueden probar, de la mejor a la peor.
 * Vacío si no viene ninguna.
 */
export function imagenesArrastradas(datos: Pick<DataTransfer, 'getData'>): string[][] {
  const enlaces = datos
    .getData('text/uri-list')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
  const deImagen = (l: string) => l.startsWith('data:image/') || ES_IMAGEN.test(l)

  // Primero el <img> del HTML: en Google, la lista de enlaces apunta a la página, no a la imagen.
  const html = datos.getData('text/html')
  const imagenes = html
    ? [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img')]
    : []
  const una = imagenes.length === 1
  const deHtml = imagenes
    .map((img) => [
      ...original(img.closest('a')?.getAttribute('href')),
      ...(una ? enlaces.flatMap(original) : []),
      // Con una sola imagen, el enlace directo gana: su `src` puede ser un relleno mientras carga.
      ...(una ? enlaces.filter(deImagen) : []),
      img.getAttribute('src') ?? '',
    ])
    .map((l) => [...new Set(l.filter((d) => /^(https?:|data:image\/)/i.test(d)))])
    .filter((l) => l.length)
  if (deHtml.length) return deHtml

  return enlaces.map((l) => [...original(l), ...(deImagen(l) ? [l] : [])]).filter((l) => l.length)
}

const EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** Lo que no se puede subir tal cual (AVIF, GIF o una muy pesada) se pasa a JPG. */
export async function aFotoQueSirve(archivo: File): Promise<File> {
  if (!archivo.type.startsWith('image/')) return archivo
  if (EXTENSION[archivo.type] && archivo.size <= MAX_BYTES) return archivo
  try {
    const imagen = await createImageBitmap(archivo)
    const escala = Math.min(1, 3000 / Math.max(imagen.width, imagen.height))
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.round(imagen.width * escala)
    lienzo.height = Math.round(imagen.height * escala)
    const pincel = lienzo.getContext('2d')!
    pincel.fillStyle = '#fff'
    pincel.fillRect(0, 0, lienzo.width, lienzo.height)
    pincel.drawImage(imagen, 0, 0, lienzo.width, lienzo.height)
    imagen.close()
    const jpg = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.92))
    if (!jpg) return archivo
    return new File([jpg], archivo.name.replace(/(\.[a-z0-9]+)?$/i, '.jpg'), { type: 'image/jpeg' })
  } catch {
    // La revisión de siempre dirá qué tiene.
    return archivo
  }
}

async function descargar(client: SupabaseClient, direccion: string): Promise<Blob> {
  try {
    const respuesta = await fetch(direccion)
    if (!respuesta.ok) throw new Error(String(respuesta.status))
    const blob = await respuesta.blob()
    // Algunas páginas contestan con un aviso en lugar de la foto.
    if (/^(text\/|application\/(json|xhtml))/.test(blob.type)) throw new Error('no es imagen')
    return blob
  } catch (e) {
    if (direccion.startsWith('data:')) throw e
    const { data, error } = await client.functions.invoke('traer-imagen', { body: { direccion } })
    if (error || !(data instanceof Blob)) throw new Error(NO_SE_PUDO_TRAER, { cause: e })
    return data
  }
}

/** El tipo según el contenido: el servidor de la foto puede no decirlo o decirlo mal. */
async function tipoReal(blob: Blob): Promise<string> {
  const b = new Uint8Array(await blob.slice(0, 32).arrayBuffer())
  const t = String.fromCharCode(...b)
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'
  if (t.slice(1, 4) === 'PNG') return 'image/png'
  if (t.startsWith('RIFF') && t.slice(8, 12) === 'WEBP') return 'image/webp'
  if (t.slice(4, 8) === 'ftyp' && /avi[fs]/.test(t)) return 'image/avif'
  if (t.startsWith('GIF8')) return 'image/gif'
  return blob.type.split(';')[0]
}

function nombreDe(direccion: string): string {
  if (direccion.startsWith('data:')) return 'imagen'
  const ultimo = new URL(direccion).pathname.split('/').pop() ?? ''
  try {
    return decodeURIComponent(ultimo).replace(/\.[a-z0-9]+$/i, '') || 'imagen'
  } catch {
    return 'imagen'
  }
}

/** Prueba las direcciones en orden y entrega la foto como archivo; falla con NO_SE_PUDO_TRAER. */
export async function traerImagen(client: SupabaseClient, direcciones: string[]): Promise<File> {
  for (const direccion of direcciones) {
    try {
      const blob = await descargar(client, direccion)
      const tipo = await tipoReal(blob)
      if (!tipo.startsWith('image/')) continue
      const nombre = `${nombreDe(direccion)}.${EXTENSION[tipo] ?? 'jpg'}`
      return await aFotoQueSirve(new File([blob], nombre, { type: tipo }))
    } catch {
      // Se prueba la siguiente.
    }
  }
  throw new Error(NO_SE_PUDO_TRAER)
}
