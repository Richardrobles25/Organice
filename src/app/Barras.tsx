import type { ReactNode } from 'react'
import { useAuth } from '@/features/auth'
import { useCuentaProveedor } from '@/features/provider'
import { BarrasFijas, type EncabezadoProps } from '@/shared/components'

const CON_SESION = [
  { label: 'Explorar', href: '/' },
  { label: 'Armar mi fiesta', href: '/armar' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]
const SIN_SESION = CON_SESION.slice(0, 2)

/**
 * Las barras de toda la app. En las pantallas de cliente, la cuenta, los enlaces y "Hazte
 * proveedor" salen de aquí para que la barra sea la misma en todas; la pantalla solo dice cuál
 * enlace va marcado. El modo proveedor (con `etiqueta`) trae los suyos.
 */
export function Barras({ children }: { children: ReactNode }) {
  const { client, session, loading } = useAuth()
  const { menu, hazte } = useCuentaProveedor()

  function completar(props: EncabezadoProps): EncabezadoProps {
    if (props.etiqueta || loading) return props
    const activo = props.links.find((l) => l.active)?.href
    return {
      ...props,
      links: (session ? CON_SESION : SIN_SESION).map((l) => ({ ...l, active: l.href === activo })),
      guest: !session,
      hazteProveedor: hazte,
      account: session
        ? {
            name:
              (session.user.user_metadata as { full_name?: string }).full_name ||
              session.user.email ||
              'Mi cuenta',
            onSignOut: () => void client.auth.signOut({ scope: 'local' }),
            proveedor: menu,
          }
        : undefined,
    }
  }

  return <BarrasFijas completar={completar}>{children}</BarrasFijas>
}
