// Bloque B1 · RF-085 · El video del rostro y su comparación se preparan al abrir el negocio, para que
// estén listos al seleccionarlos. Viven solo en la memoria de esta página y se sueltan al cambiar de
// negocio o salir: cuando el video se borra, deja de verse también aquí.
import { useEffect } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/features/auth'
import type { Movimiento } from '@/features/provider/rostro/guia'
import { leerVideoRostro, type DocumentoAdmin } from './api'
import { compararRostro, type Comparacion } from './comparar-rostro'
import { hojas } from './hojas'
import { aparte, DETENIDO } from './lectura/aparte'
import type { PideComparar } from './rostro.worker'

export type Comparado =
  | { falta: 'video' }
  | { falta: 'identificacion' }
  | { falta?: undefined; movimientos: Movimiento[]; r: Comparacion }

const comparador = aparte<PideComparar, Comparacion>(
  () => new Worker(new URL('./rostro.worker.ts', import.meta.url), { type: 'module' }),
)

const guardado = new Map<string, Promise<unknown>>()

/** Lo hace una sola vez; si falla, la próxima vez lo intenta de nuevo. */
function unaVez<T>(clave: string, hacer: () => Promise<T>): Promise<T> {
  const ya = guardado.get(clave) as Promise<T> | undefined
  if (ya) return ya
  const nueva = hacer()
  guardado.set(clave, nueva)
  nueva.catch(() => guardado.get(clave) === nueva && guardado.delete(clave))
  return nueva
}

function olvidar() {
  guardado.clear()
  comparador.apagar()
}

/** El video listo para verse. Se baja con la sesión del equipo, sin crear un enlace que se comparta. */
export const traerVideo = (client: SupabaseClient, ruta: string): Promise<Blob> =>
  unaVez(`video ${ruta}`, async () => {
    const { data, error } = await client.storage
      .from('identidad')
      .download(ruta, {}, { cache: 'no-store' })
    const tipo = data?.type.split(';')[0] ?? ''
    // Lo sube gente de fuera: solo se abre si de verdad es uno de estos videos.
    if (error || !data || !['video/mp4', 'video/webm'].includes(tipo)) throw new Error('video')
    const video = new Blob([data], { type: tipo })
    // Si no se puede bajar lo que lo arregla, se ve tal como se grabó.
    return import('./cuadros-video').then((m) => m.arreglarVideo(video)).catch(() => video)
  })

async function comparar(identificacion: Blob, video: Blob, movimientos: Movimiento[]) {
  const paginas = await hojas(identificacion)
  try {
    const imagenes = await Promise.all(paginas.map((x) => createImageBitmap(x)))
    return await comparador.pedir({ identificacion: imagenes, video, movimientos }, imagenes)
  } catch (e) {
    // Se apagó porque ya se abrió otro negocio: no hay nada que rescatar.
    if ((e as Error).message === DETENIDO) throw e
    const { cuadrosDelReproductor } = await import('./cuadros-video')
    const { video: cuadros, cerrar } = await cuadrosDelReproductor(video)
    return compararRostro(paginas, cuadros, movimientos).finally(cerrar)
  }
}

export const traerComparacion = (
  client: SupabaseClient,
  documento: string,
  ruta: string,
  identificacion?: string,
): Promise<Comparado> =>
  unaVez(`comparar ${ruta} ${identificacion}`, async () => {
    const pedido = await leerVideoRostro(client, documento)
    if (pedido.borrado) return { falta: 'video' }
    if (!identificacion) return { falta: 'identificacion' }
    const [video, id] = await Promise.all([
      traerVideo(client, ruta),
      client.storage.from('privado').download(identificacion),
    ])
    if (!id.data) throw new Error('sin archivo')
    return {
      movimientos: pedido.movimientos,
      r: await comparar(id.data, video, pedido.movimientos),
    }
  })

/** Al abrir un negocio, baja su video y empieza a comparar mientras se revisa lo demás. */
export function usePrepararVideo(documentos: DocumentoAdmin[] | undefined) {
  const { client } = useAuth()
  const video = documentos?.find((d) => d.tipo === 'video_rostro')
  const identificacion = documentos?.find((d) => d.tipo === 'identificacion')?.ruta
  const [id, ruta] = [video?.id, video?.ruta]
  useEffect(() => {
    if (!id || !ruta) return
    traerVideo(client, ruta).catch(() => {})
    traerComparacion(client, id, ruta, identificacion).catch(() => {})
    return olvidar
  }, [client, id, ruta, identificacion])
}
