// Encabezado y pestañas que comparten las pantallas de búsqueda (RF-013 y RF-014).
import { useCallback, useState } from 'react'
import { useAuth } from '@/features/auth'
import { useCuentaProveedor } from '@/features/provider'
import { AppHeader, BottomNav } from '@/shared/components'
import { PanelBusqueda } from './PanelBusqueda'

const ENLACES_SIN_SESION = [
  { label: 'Explorar', href: '/', active: true },
  { label: 'Armar mi fiesta', href: '/armar' },
]
const ENLACES_CON_SESION = [
  ...ENLACES_SIN_SESION,
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]

/** Encabezado según haya o no sesión iniciada. */
export function Encabezado() {
  const { client, session, loading } = useAuth()
  const { menu: menuProveedor, hazte } = useCuentaProveedor()
  // RF-015 · La lupa abre el buscador por nombre debajo del encabezado.
  const [buscando, setBuscando] = useState(false)
  const cerrar = useCallback(() => setBuscando(false), [])
  return (
    <>
      <AppHeader
        onSearch={() => setBuscando((abierto) => !abierto)}
        links={session ? ENLACES_CON_SESION : ENLACES_SIN_SESION}
        guest={!loading && !session}
        hazteProveedor={hazte}
        account={
          session
            ? {
                name:
                  (session.user.user_metadata as { full_name?: string }).full_name ||
                  session.user.email ||
                  'Mi cuenta',
                onSignOut: () => void client.auth.signOut(),
                proveedor: menuProveedor,
              }
            : undefined
        }
      />
      {buscando && <PanelBusqueda onCerrar={cerrar} />}
    </>
  )
}

export function Pestanas() {
  return (
    <BottomNav
      tabs={[
        { label: 'Explorar', href: '/', icon: 'search', active: true },
        { label: 'Favoritos', href: '/favoritos', icon: 'heart' },
        { label: 'Reservas', href: '/reservas', icon: 'calendar' },
        { label: 'Perfil', href: '/cuenta', icon: 'user' },
      ]}
    />
  )
}
