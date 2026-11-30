// "Recordarme" (RF-006). Supabase guarda la sesión en el navegador y la mantiene sin vencer.
// Si la persona NO marca "Recordarme", la sesión debe cerrarse al cerrar el navegador, pero NO al
// abrir otra pestaña.
//
// Cómo: en localStorage se anota que la sesión es temporal; en sessionStorage, que esta pestaña
// está dentro de esa sesión. Una pestaña nueva no tiene la marca en sessionStorage, así que pregunta
// a las demás pestañas abiertas (BroadcastChannel). Si alguna contesta, el navegador sigue abierto y
// la pestaña se une a la sesión; si nadie contesta, el navegador se cerró y la sesión se cierra.

const MARCA = 'organice:sesion-temporal'
const CANAL = 'organice:sesion'
/** Cuánto esperar la respuesta de otra pestaña. */
const ESPERA_MS = 250

function intentar<T>(accion: () => T, porDefecto: T): T {
  try {
    return accion()
  } catch {
    // Navegación privada o almacenamiento bloqueado.
    return porDefecto
  }
}

const esTemporal = () => intentar(() => localStorage.getItem(MARCA) === '1', false)
const estaPestanaEsta = () => intentar(() => sessionStorage.getItem(MARCA) === '1', false)
const unirPestana = () => intentar(() => sessionStorage.setItem(MARCA, '1'), undefined)

let canal: BroadcastChannel | null = null

/** Responde a las pestañas nuevas que preguntan si el navegador sigue abierto. */
export function escucharPestanas() {
  if (canal || typeof BroadcastChannel === 'undefined') return
  canal = new BroadcastChannel(CANAL)
  canal.onmessage = (e) => {
    if (e.data === 'hay-alguien' && estaPestanaEsta()) canal?.postMessage('aqui-estoy')
  }
}

export function recordarSesion(recordar: boolean) {
  intentar(() => {
    if (recordar) {
      localStorage.removeItem(MARCA)
      sessionStorage.removeItem(MARCA)
    } else {
      localStorage.setItem(MARCA, '1')
      sessionStorage.setItem(MARCA, '1')
    }
  }, undefined)
}

/** `true` si la sesión era temporal y ya no queda ninguna pestaña abierta de ella. */
export async function debeCerrarSesionTemporal(): Promise<boolean> {
  if (!esTemporal() || estaPestanaEsta()) return false
  if (typeof BroadcastChannel === 'undefined') return true

  const otraPestana = await new Promise<boolean>((resolver) => {
    const pregunta = new BroadcastChannel(CANAL)
    const fin = setTimeout(() => {
      pregunta.close()
      resolver(false)
    }, ESPERA_MS)
    pregunta.onmessage = (e) => {
      if (e.data !== 'aqui-estoy') return
      clearTimeout(fin)
      pregunta.close()
      resolver(true)
    }
    pregunta.postMessage('hay-alguien')
  })

  if (otraPestana) unirPestana()
  return !otraPestana
}

export function olvidarSesionTemporal() {
  intentar(() => localStorage.removeItem(MARCA), undefined)
}
