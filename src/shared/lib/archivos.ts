// Carga de archivos a Supabase Storage (compartida, acordada con Nicolás el 02/12/2026).
// Cubetas y carpetas: supabase/migrations/20261202000002_almacenamiento.sql y docs/permisos.md.
import type { SupabaseClient } from '@supabase/supabase-js'
import { achicarFoto, type FotoLista } from './achicar'

export { LADO_CHICO, MAX_LADO, medidasReducidas } from './achicar'

export type Cubeta = 'publico' | 'privado'
export type TipoArchivo = 'foto' | 'documento'

export const MAX_BYTES = 10 * 1024 * 1024
/** Lo más que pesa una foto pública ya guardada (galerías, logos); la cubeta rechaza lo que pase. */
export const MAX_FOTO_PUBLICA = 1024 * 1024
/** Cada foto lleva un nombre único que nunca se reutiliza: el navegador la puede guardar un año. */
const UN_ANIO = '31536000'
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

/** Un solo ayudante para todas las fotos; `null` si el navegador no puede y se hace aquí mismo. */
let ayudante: Worker | null | undefined
let pedidos = 0

function conAyudante(archivo: File, tope: number): Promise<FotoLista> | null {
  if (ayudante === undefined)
    ayudante =
      typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
        ? new Worker(new URL('./achicar.worker.ts', import.meta.url), { type: 'module' })
        : null
  const w = ayudante
  if (!w) return null
  const id = ++pedidos
  return new Promise((listo, fallo) => {
    const terminar = () => {
      w.removeEventListener('message', alRecibir)
      w.removeEventListener('error', alFallar)
    }
    const alRecibir = (e: MessageEvent<{ id: number; lista?: FotoLista }>) => {
      if (e.data.id !== id) return
      terminar()
      if (e.data.lista) listo(e.data.lista)
      else fallo(new Error('No se pudo achicar'))
    }
    const alFallar = () => {
      terminar()
      ayudante = null
      fallo(new Error('Sin ayudante'))
    }
    w.addEventListener('message', alRecibir)
    w.addEventListener('error', alFallar)
    w.postMessage({ id, archivo, tope })
  })
}

/**
 * Achica y comprime una foto antes de subirla (RF-060: compresión automática). Devuelve la grande
 * y, si la foto mide más que `LADO_CHICO`, también la versión chica. Si el navegador no puede
 * leerla, se sube la original. Con `tope`, baja la calidad y el tamaño hasta que pese menos. Se
 * hace en otro hilo, para que la página no se trabe mientras tanto.
 */
export async function prepararFoto(archivo: File, tope = Infinity): Promise<FotoLista> {
  try {
    const lista = await conAyudante(archivo, tope)
    if (lista) return lista
  } catch {
    // Se intenta aquí mismo.
  }
  try {
    return await achicarFoto(archivo, tope)
  } catch {
    return { grande: archivo, chica: null }
  }
}

/** Ruta nueva dentro de una carpeta: `proveedores/<id>/<uuid>.webp`. El uuid no se adivina. */
export function rutaNueva(carpeta: string, archivo: Blob): string {
  const extension =
    archivo.type === 'application/pdf' ? 'pdf' : (archivo.type.split('/')[1] ?? 'bin')
  return `${carpeta.replace(/\/+$/, '')}/${crypto.randomUUID()}.${extension}`
}

/**
 * Una foto con versión chica se llama `<uuid>_g.webp`, y la chica `<uuid>_c.webp`. Las que no la
 * tienen (las subidas antes o las que ya eran chicas) no llevan la marca y se usan tal cual.
 */
const MARCA = /_g(\.[a-z0-9]+)$/

/** Enlace o ruta de la versión chica, para tarjetas y miniaturas. Sin versión chica, la misma. */
export const fotoChica = (url: string): string => url.replace(MARCA, '_c$1')

/** Todo lo que hay que borrar de la cubeta al quitar una foto: la grande y su versión chica. */
export const rutasDeFoto = (ruta: string): string[] => [...new Set([ruta, fotoChica(ruta)])]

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
  const esFoto = archivo.type.startsWith('image/')
  const { grande: cuerpo, chica } = esFoto
    ? await prepararFoto(archivo, cubeta === 'publico' ? MAX_FOTO_PUBLICA : undefined)
    : { grande: archivo, chica: null }
  if (cubeta === 'publico' && cuerpo.size > MAX_FOTO_PUBLICA)
    throw new Error('No pudimos achicar esta foto a menos de 1 MB. Prueba con otra o en JPG.')
  let ruta = rutaNueva(carpeta, cuerpo)
  if (senal?.aborted) throw new DOMException('Cancelado', 'AbortError')

  // La chica va primero: si no se puede subir, la grande se guarda sin la marca.
  let rutaChica: string | null = null
  if (cubeta === 'publico' && chica) {
    const marcada = ruta.replace(/(\.[a-z0-9]+)$/, '_g$1')
    const { error: fallo } = await client.storage
      .from(cubeta)
      .upload(fotoChica(marcada), chica, { contentType: chica.type, cacheControl: UN_ANIO })
    if (!fallo) {
      ruta = marcada
      rutaChica = fotoChica(marcada)
    }
  }

  try {
    await subirConAvance({ client, cubeta, ruta, cuerpo, onProgreso, senal })
  } catch (e) {
    if (rutaChica) await client.storage.from(cubeta).remove([rutaChica])
    throw e
  }
  onProgreso?.(100)
  return ruta
}

async function subirConAvance({
  client,
  cubeta,
  ruta,
  cuerpo,
  onProgreso,
  senal,
}: Pick<Subida, 'client' | 'cubeta' | 'onProgreso' | 'senal'> & { ruta: string; cuerpo: Blob }) {
  const { data, error: firma } = await client.storage.from(cubeta).createSignedUploadUrl(ruta)
  if (firma || !data) throw new Error('No tienes permiso para subir aquí o la sesión venció.')

  await new Promise<void>((resolver, rechazar) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', data.signedUrl)
    xhr.setRequestHeader('Content-Type', cuerpo.type || 'application/octet-stream')
    xhr.setRequestHeader('x-upsert', 'false')
    // Los documentos privados no se quedan guardados en el navegador.
    if (cubeta === 'publico') xhr.setRequestHeader('cache-control', `max-age=${UN_ANIO}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgreso?.(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolver()
        : rechazar(new Error('No pudimos subir el archivo. Inténtalo de nuevo.'))
    xhr.onerror = () => rechazar(new Error('Se cortó la conexión. Inténtalo de nuevo.'))
    xhr.onabort = () => rechazar(new DOMException('Cancelado', 'AbortError'))
    if (senal?.aborted) return rechazar(new DOMException('Cancelado', 'AbortError'))
    senal?.addEventListener('abort', () => xhr.abort())
    xhr.send(cuerpo)
  })
}
