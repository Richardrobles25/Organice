// La app se guarda en el navegador (PWA) y se actualiza sola, pero nunca a media tarea: antes se
// recargaba en cuanto había una versión nueva y se perdía lo que la persona estaba haciendo. Ahora se
// anota y se recarga al pasar a otra pantalla, cuando ya no hay nada que perder.
import { registerSW } from 'virtual:pwa-register'

let pendiente = false

export function mantenerActualizada() {
  registerSW({
    immediate: true,
    onNeedReload: () => {
      pendiente = true
    },
  })
  // Un archivo que no cargó puede ser de una versión que ya se quitó. Quien lo pidió avisa en su
  // pantalla; aquí no se recarga.
  window.addEventListener('vite:preloadError', () => {
    pendiente = true
  })
}

/** El archivo principal que nombra una página: cambia con cada versión. */
const principal = (pagina: string) => /\/assets\/index-[\w-]+\.js/.exec(pagina)?.[0]

/** Se llama al cambiar de pantalla. Recarga solo si esta pestaña de verdad trae una versión vieja. */
export async function actualizarSiHaceFalta(recargar = () => window.location.reload()) {
  if (!pendiente) return
  try {
    const r = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(1500) })
    const nueva = principal(await r.text())
    if (!r.ok || !nueva) return
    pendiente = false
    if (nueva !== principal(document.documentElement.outerHTML)) recargar()
  } catch {
    // Sin conexión o muy lenta: se intenta en el siguiente cambio de pantalla.
  }
}
