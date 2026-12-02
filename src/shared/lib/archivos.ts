// Carga de archivos a Supabase Storage (compartida, acordada con Nicolás el 02/12/2026).
// Cubetas y carpetas: supabase/migrations/20261202000002_almacenamiento.sql y docs/permisos.md.
import type { SupabaseClient } from '@supabase/supabase-js'

export type Cubeta = 'publico' | 'privado'
export type TipoArchivo = 'foto' | 'documento'

export const MAX_BYTES = 10 * 1024 * 1024
/** Lado más largo de una foto después de achicarla (buena calidad en pantalla, carga rápida). */
export const MAX_LADO = 2000

const TIPOS: Record<TipoArchivo, string[]> = {
  foto: ['image/jpeg', 'image/png', 'image/webp'],
  documento: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
}

/** Texto para el campo `accept` del `<input type="file">`. */
export const ACEPTA: Record<TipoArchivo, string> = {
  foto: '.jpg,.jpeg,.png,.webp',
  documento: '.pdf,.jpg,.jpeg,.png,.webp',
}

/** Error que se le muestra a la persona, o `null` si el archivo sirve. */
export function errorDeArchivo(archivo: File, tipo: TipoArchivo): string | null {
  if (!TIPOS[tipo].includes(archivo.type)) {
    return tipo === 'foto'
      ? 'Ese archivo no es una foto. Usa JPG, PNG o WebP.'
      : 'Usa un PDF o una foto (JPG, PNG o WebP).'
  }
  if (archivo.size > MAX_BYTES) {
    const mb = (archivo.size / 1024 / 1024).toFixed(1)
    return `El archivo pesa ${mb} MB y el máximo es 10 MB. Comprímelo o súbelo en otro formato.`
  }
  return null
}

/** Medidas de una foto achicada para que su lado más largo no pase de `maximo`. */
export function medidasReducidas(ancho: number, alto: number, maximo = MAX_LADO) {
  const escala = Math.min(1, maximo / Math.max(ancho, alto))
  return { ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) }
}

/**
 * Achica una foto y la pasa a WebP antes de subirla (RF-060: compresión automática). Si el
 * navegador no puede, se sube la original.
 */
export async function comprimirFoto(archivo: File): Promise<Blob> {
  try {
    const imagen = await createImageBitmap(archivo)
    const { ancho, alto } = medidasReducidas(imagen.width, imagen.height)
    const lienzo = document.createElement('canvas')
    lienzo.width = ancho
    lienzo.height = alto
    lienzo.getContext('2d')?.drawImage(imagen, 0, 0, ancho, alto)
    imagen.close()
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/webp', 0.82))
    return blob && blob.size < archivo.size ? blob : archivo
  } catch {
    return archivo
  }
}

/** Ruta nueva dentro de una carpeta: `proveedores/<id>/<uuid>.webp`. El uuid no se adivina. */
export function rutaNueva(carpeta: string, archivo: Blob): string {
  const extension =
    archivo.type === 'application/pdf' ? 'pdf' : (archivo.type.split('/')[1] ?? 'bin')
  return `${carpeta.replace(/\/+$/, '')}/${crypto.randomUUID()}.${extension}`
}

/** Enlace público de un archivo de la cubeta `publico`. */
export function urlPublica(client: SupabaseClient, ruta: string): string {
  return client.storage.from('publico').getPublicUrl(ruta).data.publicUrl
}

type Subida = {
  client: SupabaseClient
  cubeta: Cubeta
  /** Carpeta donde se guarda; la base revisa que sea de quien sube. */
  carpeta: string
  archivo: File
  tipo: TipoArchivo
  /** 0 a 100 mientras sube. */
  onProgreso?: (porcentaje: number) => void
  /** Para el botón "Cancelar". */
  senal?: AbortSignal
}

/**
 * Sube un archivo: lo revisa, achica las fotos y lo manda con avance. Devuelve la ruta guardada.
 * Usa una URL firmada (la base revisa el permiso al crearla) y la envía con XMLHttpRequest para
 * poder mostrar el porcentaje.
 */
export async function subirArchivo({
  client,
  cubeta,
  carpeta,
  archivo,
  tipo,
  onProgreso,
  senal,
}: Subida): Promise<string> {
  const error = errorDeArchivo(archivo, tipo)
  if (error) throw new Error(error)
  const cuerpo = archivo.type.startsWith('image/') ? await comprimirFoto(archivo) : archivo
  const ruta = rutaNueva(carpeta, cuerpo)

  const { data, error: firma } = await client.storage.from(cubeta).createSignedUploadUrl(ruta)
  if (firma || !data) throw new Error('No tienes permiso para subir aquí o la sesión venció.')

  await new Promise<void>((resolver, rechazar) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', data.signedUrl)
    xhr.setRequestHeader('Content-Type', cuerpo.type || 'application/octet-stream')
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgreso?.(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolver()
        : rechazar(new Error('No pudimos subir el archivo. Inténtalo de nuevo.'))
    xhr.onerror = () => rechazar(new Error('Se cortó la conexión. Inténtalo de nuevo.'))
    xhr.onabort = () => rechazar(new DOMException('Cancelado', 'AbortError'))
    senal?.addEventListener('abort', () => xhr.abort())
    xhr.send(cuerpo)
  })
  onProgreso?.(100)
  return ruta
}
