import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { Session, SupabaseClient } from '@supabase/supabase-js'

// Pieza 1.11 · RF-122 · La sesión del equipo se cierra sola tras 1 hora sin uso (la de los clientes
// no vence). La última actividad se guarda en el navegador para que todas las pestañas del panel la
// compartan: si en cualquiera se mueve el mouse o se teclea, ninguna se cierra. Al volver a abrir el
// panel después de más de una hora, la sesión se cierra en cuanto carga.

export const LIMITE_INACTIVIDAD_MS = 60 * 60 * 1000
const CLAVE = 'organice.equipo.actividad'
const REVISAR_CADA_MS = 30 * 1000
const ESCRIBIR_CADA_MS = 15 * 1000

function leer(): number {
  try {
    return Number(localStorage.getItem(CLAVE)) || 0
  } catch {
    return 0
  }
}

function escribir(momento: number) {
  try {
    localStorage.setItem(CLAVE, String(momento))
  } catch {
    // Sin almacenamiento (ventana privada): cada pestaña cuenta por su lado.
  }
}

/**
 * Última actividad conocida. Iniciar sesión cuenta como actividad, así que una marca vieja de otra
 * sesión no cierra la nueva.
 */
export function ultimaActividad(session: Session, guardada = leer()): number {
  const entro = Date.parse(session.user.last_sign_in_at ?? '') || 0
  // Sin ningún dato, se cuenta desde ahora (nunca se cierra por no saber).
  return Math.max(guardada, entro) || Date.now()
}

export function useCierrePorInactividad(
  client: SupabaseClient,
  session: Session | null,
  activo: boolean,
) {
  const navigate = useNavigate()
  const cuenta = session?.user.id
  const { pathname } = useLocation()
  const ruta = useRef(pathname)
  useEffect(() => {
    ruta.current = pathname
  }, [pathname])

  useEffect(() => {
    if (!activo || !session) return
    let ultima = ultimaActividad(session)
    let cerrando = false

    async function cerrar() {
      if (cerrando) return
      cerrando = true
      try {
        localStorage.removeItem(CLAVE)
      } catch {
        // nada que borrar
      }
      navigate('/iniciar-sesion', {
        replace: true,
        state: {
          desde: ruta.current,
          aviso: {
            tipo: 'info',
            titulo: 'Cerramos tu sesión del equipo',
            texto: 'Pasó una hora sin actividad. Entra de nuevo para seguir.',
          },
        },
      })
      // Después de llevarlo a la pantalla de entrada, para que el aviso llegue con ella.
      await client.auth.signOut({ scope: 'local' })
    }

    function revisar() {
      ultima = Math.max(ultima, leer())
      if (Date.now() - ultima >= LIMITE_INACTIVIDAD_MS) void cerrar()
    }

    function actividad() {
      const ahora = Date.now()
      if (ahora - ultima < ESCRIBIR_CADA_MS) return
      revisar()
      if (cerrando) return
      ultima = ahora
      escribir(ahora)
    }

    // Abrir el panel cuenta como actividad, siempre que no haya pasado ya la hora.
    revisar()
    if (!cerrando) {
      ultima = Date.now()
      escribir(ultima)
    }
    const eventos = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'mousemove'] as const
    eventos.forEach((e) => window.addEventListener(e, actividad, { passive: true }))
    document.addEventListener('visibilitychange', revisar)
    const reloj = window.setInterval(revisar, REVISAR_CADA_MS)
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, actividad))
      document.removeEventListener('visibilitychange', revisar)
      window.clearInterval(reloj)
    }
    // La sesión se renueva cada hora con otro token; solo importa la cuenta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, cuenta, activo, navigate])
}
