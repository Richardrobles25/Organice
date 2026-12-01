// La app se guarda en el navegador (PWA). Sin esto, después de publicar una versión nueva se sigue
// viendo la anterior, o la página queda en blanco, hasta que la persona recarga a mano.
import { registerSW } from 'virtual:pwa-register'

const MARCA = 'organice:recarga-por-archivo'
/** No volver a recargar por el mismo motivo antes de este tiempo, para no hacer un ciclo. */
const ESPERA_MS = 30_000

export function mantenerActualizada() {
  // Con `registerType: 'autoUpdate'`, esto recarga la página en cuanto la versión nueva toma el control.
  registerSW({ immediate: true })

  // Una pantalla que se carga aparte puede pedir un archivo que ya no existe tras publicar.
  window.addEventListener('vite:preloadError', (evento) => {
    try {
      if (Date.now() - Number(sessionStorage.getItem(MARCA)) < ESPERA_MS) return
      sessionStorage.setItem(MARCA, String(Date.now()))
    } catch {
      return // Sin almacenamiento no se puede evitar un ciclo: se deja el error.
    }
    evento.preventDefault()
    window.location.reload()
  })
}
