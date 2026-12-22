// Encabezado y pestañas que comparten las pantallas de búsqueda (RF-013 y RF-014).
import { useCallback, useState } from 'react'
import { useAuth } from '@/features/auth'
import { AvisosFavoritos } from '@/features/favorites'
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
export function Encabezado({
  celular,
}: {
  celular?: { titulo?: string; atras?: string; pestana?: boolean; oculto?: boolean }
} = {}) {
  const { client, session, loading } = useAuth()
  const { menu: menuProveedor, hazte } = useCuentaProveedor()
  // RF-015 · La lupa abre el buscador por nombre debajo del encabezado.
  const [buscando, setBuscando] = useState(false)
  const cerrar = useCallback(() => setBuscando(false), [])
  return (
    <>
      <AppHeader
        celular={celular}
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
                onSignOut: () => void client.auth.signOut({ scope: 'local' }),
                proveedor: menuProveedor,
              }
            : undefined
        }
      />
      {buscando && <PanelBusqueda onCerrar={cerrar} />}
      <AvisosFavoritos />
    </>
  )
}

const PESTANAS = [
  { label: 'Explorar', href: '/', icon: 'search' },
  { label: 'Favoritos', href: '/favoritos', icon: 'heart' },
  { label: 'Reservas', href: '/reservas', icon: 'calendar' },
  { label: 'Mensajes', href: '/mensajes', icon: 'chat' },
] as const

/** Pestañas de abajo en celular; `activa` es la dirección de la que está marcada. */
export function Pestanas({ activa = '/' }: { activa?: (typeof PESTANAS)[number]['href'] }) {
  return <BottomNav tabs={PESTANAS.map((p) => ({ ...p, active: p.href === activa }))} />
}
