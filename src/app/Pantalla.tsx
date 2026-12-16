import { useLayoutEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'

// Transición entre pantallas: cada pantalla nueva aparece con un fundido corto en vez de cambiar
// de golpe (estilos en base.css, `.org-pantalla` y `.org-modulo`). Solo cambia la opacidad: mover o escalar el
// contenedor descolocaría lo que va fijo a la ventana (pestañas de abajo, avisos, ventanas).

/** Las pantallas de acceso ya tienen su propia transición (AuthLayout). */
const CON_TRANSICION_PROPIA = ['/iniciar-sesion', '/registro', '/recuperar', '/verificar-correo']

export function Pantalla() {
  const { pathname, hash } = useLocation()
  const tipo = useNavigationType()

  // Una pantalla nueva empieza desde arriba (sin recorrido: ya entra con el fundido). Al volver
  // atrás el navegador deja la página donde estaba. Si solo cambia lo que va después de "?" (un
  // filtro, una ventana encima) es la misma pantalla y no se mueve.
  const anterior = useRef<string>(undefined)
  useLayoutEffect(() => {
    const nueva = anterior.current !== pathname
    anterior.current = pathname
    if (nueva && tipo !== 'POP' && !hash) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, tipo, hash])

  const propia = CON_TRANSICION_PROPIA.some((ruta) => pathname.startsWith(ruta))
  // En el panel del equipo el menú y la barra se quedan quietos: solo entra el módulo.
  const entrada = pathname.startsWith('/admin') ? 'org-modulo' : 'org-pantalla'
  // La clave es la ruta sin lo que va después de "?": cambiar un filtro no repite la entrada.
  return (
    <div key={pathname} className={propia ? undefined : entrada}>
      <Outlet />
    </div>
  )
}
