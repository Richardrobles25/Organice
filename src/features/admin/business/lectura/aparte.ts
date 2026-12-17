// Bloque B1 · RF-085 · Trabajo pesado en un proceso aparte: la página sigue respondiendo.

/** El error de los trabajos que se quedaron a medias porque ya no hacían falta. */
export const DETENIDO = 'Se detuvo'

/** Manda trabajos a un proceso que se enciende con el primero y se apaga con `apagar`. */
export function aparte<Pide, Da>(encender: () => Worker) {
  let w: Worker | undefined
  let n = 0
  const espera = new Map<number, { listo: (r: Da) => void; falla: (e: Error) => void }>()

  function apagar(motivo = DETENIDO) {
    w?.terminate()
    w = undefined
    for (const x of espera.values()) x.falla(new Error(motivo))
    espera.clear()
  }

  function pedir(pide: Pide, pasa: Transferable[] = []): Promise<Da> {
    if (!w) {
      w = encender()
      w.onmessage = ({ data }: MessageEvent<{ id: number; r: Da; error?: string }>) => {
        const x = espera.get(data.id)
        espera.delete(data.id)
        if (!data.error) return x?.listo(data.r)
        x?.falla(new Error(data.error))
        // Se enciende otro la próxima vez: pudo quedar a medias, por ejemplo sin internet.
        apagar('Falló otro trabajo')
      }
      w.onerror = () => apagar('No se pudo encender')
    }
    const id = ++n
    return new Promise<Da>((listo, falla) => {
      espera.set(id, { listo, falla })
      w!.postMessage({ id, ...pide }, pasa)
    })
  }

  return { pedir, apagar: () => apagar() }
}
