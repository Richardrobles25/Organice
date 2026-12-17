// Bloque B1 · RF-085 · Los cuadros de un video del rostro y su arreglo para verlo, con Mediabunny: lee
// el archivo directo, sin reproducirlo. Se baja hasta que se necesita.
import type { Cuadros } from './comparar-rostro'
import { lienzo } from './hojas'

async function abrir(archivo: Blob) {
  const m = await import('mediabunny')
  const entrada = new m.Input({ formats: [m.MP4, m.WEBM], source: new m.BlobSource(archivo) })
  return { m, entrada }
}

/** Los cuadros directo del archivo. Falla si el navegador no sabe abrir ese video. */
export async function cuadrosDelArchivo(archivo: Blob): Promise<Cuadros> {
  const { m, entrada } = await abrir(archivo)
  const pista = await entrada.getPrimaryVideoTrack()
  if (!pista || !(await pista.canDecode())) throw new Error('No se puede abrir este video')
  const inicio = await pista.getFirstTimestamp()
  const sacador = new m.CanvasSink(pista, { poolSize: 2 })
  return {
    total: (await pista.computeDuration()) - inicio,
    async *en(segundos) {
      let n = 0
      for await (const cuadro of sacador.canvasesAtTimestamps(segundos.map((t) => t + inicio))) {
        const t = segundos[n++]
        if (cuadro) yield { t, c: cuadro.canvas as HTMLCanvasElement }
      }
    },
  }
}

const evento = (v: HTMLVideoElement, nombre: string) =>
  new Promise<void>((listo, falla) => {
    v.addEventListener(nombre, () => listo(), { once: true })
    v.addEventListener('error', () => falla(new Error('video')), { once: true })
  })

/** Los cuadros con un reproductor escondido: más lento, para navegadores que no pueden lo de arriba. */
export async function cuadrosDelReproductor(
  archivo: Blob,
): Promise<{ video: Cuadros; cerrar(): void }> {
  const url = URL.createObjectURL(archivo)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  const cerrar = () => {
    v.removeAttribute('src')
    v.load()
    URL.revokeObjectURL(url)
  }
  try {
    const abierto = evento(v, 'loadeddata')
    v.src = url
    await abierto
    // Los videos recién grabados no traen su duración hasta que se recorren una vez.
    if (!Number.isFinite(v.duration)) {
      const final = evento(v, 'seeked')
      v.currentTime = 1e7
      await final
    }
  } catch (e) {
    cerrar()
    throw e
  }
  const { c, ctx } = lienzo(v.videoWidth, v.videoHeight)
  return {
    cerrar,
    video: {
      total: Number.isFinite(v.duration) ? v.duration : v.currentTime,
      async *en(segundos) {
        for (const t of segundos) {
          const listo = evento(v, 'seeked')
          v.currentTime = t
          await listo
          ctx.drawImage(v, 0, 0)
          yield { t, c }
        }
      },
    },
  }
}

/**
 * Lo que graba un teléfono no dice cuánto dura: el reproductor se traba o no deja adelantar. Se vuelve
 * a empacar con su duración, sin tocar la imagen. Si no se puede, se queda como estaba.
 */
export async function arreglarVideo(archivo: Blob): Promise<Blob> {
  try {
    const { m, entrada } = await abrir(archivo)
    const esMp4 = archivo.type === 'video/mp4'
    const target = new m.BufferTarget()
    const output = new m.Output({
      format: esMp4 ? new m.Mp4OutputFormat({ fastStart: 'in-memory' }) : new m.WebMOutputFormat(),
      target,
    })
    const cambio = await m.Conversion.init({ input: entrada, output, showWarnings: false })
    if (!cambio.isValid) return archivo
    await cambio.execute()
    return target.buffer ? new Blob([target.buffer], { type: archivo.type }) : archivo
  } catch {
    return archivo
  }
}
