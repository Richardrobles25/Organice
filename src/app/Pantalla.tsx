import { useEffect, useLayoutEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'
import { Barras } from './Barras'
import { actualizarSiHaceFalta } from '@/shared/lib/actualizaciones'
import { useEnlacesInternos } from './enlaces'

// Transición entre pantallas: el encabezado, las pestañas de abajo y el fondo se quedan quietos
// (`Barras`) y solo entra lo de `main`, un bloque tras otro (estilos en base.css, `.org-modulo`).

/** Las pantallas de acceso ya tienen su propia transición (AuthLayout). */
const CON_TRANSICION_PROPIA = ['/iniciar-sesion', '/registro', '/recuperar', '/verificar-correo']

export function Pantalla() {
  const { pathname, hash } = useLocation()
  const tipo = useNavigationType()
  useEnlacesInternos()

  // Una pantalla nueva empieza desde arriba (sin recorrido: ya entra con el fundido). Al volver
  // atrás el navegador deja la página donde estaba. Si solo cambia lo que va después de "?" (un
  // filtro, una ventana encima) es la misma pantalla y no se mueve.
  const anterior = useRef<string>(undefined)
  useLayoutEffect(() => {
    const nueva = anterior.current !== pathname
    anterior.current = pathname
    if (nueva && tipo !== 'POP' && !hash) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, tipo, hash])

  // Si se publicó una versión nueva, se toma ahora y no a media tarea.
  useEffect(() => void actualizarSiHaceFalta(), [pathname])

  const propia = CON_TRANSICION_PROPIA.some((ruta) => pathname.startsWith(ruta))
  // La clave es la ruta sin lo que va después de "?": cambiar un filtro no repite la entrada.
  return (
    <Barras>
      <div key={pathname} className={propia ? undefined : 'org-modulo'}>
        <Outlet />
      </div>
    </Barras>
  )
}
