// Imágenes arrastradas desde otra página (Google Imágenes, Pinterest…): el navegador no entrega un
// archivo, solo la dirección de la imagen (y su HTML). Se toma esa dirección y se descarga para
// subirla como cualquier foto. Si la otra página no deja descargarla, se avisa qué hacer.

export const NO_SE_PUDO_TRAER = 'Esa página no deja copiar la imagen'
export const COMO_TRAERLA =
  'Guárdala en tu equipo (clic derecho, "Guardar imagen como…") y luego arrástrala o elígela.'

/** Direcciones de imagen que trae lo que se soltó; vacío si no viene ninguna. */
export function imagenesArrastradas(datos: Pick<DataTransfer, 'getData'>): string[] {
  // Primero el <img> del HTML: en Google, la lista de enlaces apunta a la página, no a la imagen.
  const html = datos.getData('text/html')
  const deHtml = html
    ? [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img')]
        .map((img) => img.getAttribute('src') ?? '')
        .filter(Boolean)
    : []
  if (deHtml.length) return deHtml

  return datos
    .getData('text/uri-list')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .filter((l) => l.startsWith('data:image/') || /\.(jpe?g|png|webp)(\?|#|$)/i.test(l))
}

const EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** Descarga la imagen y la convierte en archivo; falla con NO_SE_PUDO_TRAER. */
export async function traerImagen(direccion: string): Promise<File> {
  let blob: Blob
  try {
    const respuesta = await fetch(direccion)
    if (!respuesta.ok) throw new Error(String(respuesta.status))
    blob = await respuesta.blob()
  } catch {
    throw new Error(NO_SE_PUDO_TRAER)
  }
  // Si el servidor no dice el tipo, se deduce de la extensión.
  const porExtension = /\.(jpe?g|png|webp)(\?|#|$)/i.exec(direccion)?.[1].toLowerCase()
  const tipo =
    blob.type.split(';')[0] ||
    (porExtension ? `image/${porExtension === 'jpg' ? 'jpeg' : porExtension}` : '')
  const nombre = direccion.startsWith('data:')
    ? 'imagen'
    : decodeURIComponent(new URL(direccion).pathname.split('/').pop() ?? '').replace(
        /\.[a-z0-9]+$/i,
        '',
      ) || 'imagen'
  return new File([blob], `${nombre}.${EXTENSION[tipo] ?? 'jpg'}`, { type: tipo })
}
