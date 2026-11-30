// "Recordarme" (inicio de sesión). Supabase guarda la sesión en el navegador. Si la persona NO marca
// "Recordarme", se anota en localStorage que la sesión es temporal y en sessionStorage que esta
// pestaña la abrió. sessionStorage se borra al cerrar el navegador: al volver, se cierra la sesión.

const MARCA = 'organice:sesion-temporal'

function guardar(accion: () => void) {
  try {
    accion()
  } catch {
    // Navegación privada o almacenamiento bloqueado: se queda la sesión normal.
  }
}

export function recordarSesion(recordar: boolean) {
  guardar(() => {
    if (recordar) {
      localStorage.removeItem(MARCA)
      sessionStorage.removeItem(MARCA)
    } else {
      localStorage.setItem(MARCA, '1')
      sessionStorage.setItem(MARCA, '1')
    }
  })
}

/** `true` si la sesión era temporal y el navegador se cerró desde que se abrió. */
export function debeCerrarSesionTemporal(): boolean {
  try {
    return localStorage.getItem(MARCA) === '1' && sessionStorage.getItem(MARCA) !== '1'
  } catch {
    return false
  }
}

export function olvidarSesionTemporal() {
  guardar(() => localStorage.removeItem(MARCA))
}
