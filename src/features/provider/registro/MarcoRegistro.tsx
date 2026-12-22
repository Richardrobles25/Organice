import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AppHeader, BottomNav } from '@/shared/components'
import { useCuentaProveedor } from '../modo/useCuentaProveedor'
import styles from './RegistroNegocio.module.css'

// Marco de los pasos del registro de proveedor (Figma · D04): el encabezado de la app (con
// "Hazte proveedor" mientras el negocio no esté aprobado), barra de pasos y, en celular, la
// navegación inferior. Igual en el paso 1 y el 2.

const PASOS = ['Tu negocio', 'Documentos', 'Revisión']

export function MarcoRegistro({ paso, children }: { paso: 1 | 2 | 3; children: ReactNode }) {
  const { client, session, loading } = useAuth()
  const { menu, hazte } = useCuentaProveedor()
  // Al cerrar sesión (o entrar sin ella) se sale del registro: sus pasos muestran datos del negocio.
  if (!loading && !session) return <Navigate to="/iniciar-sesion" replace />

  const nombre = String(
    session?.user.user_metadata?.full_name ?? session?.user.email ?? 'Mi cuenta',
  )

  return (
    <div className={styles.pagina}>
      <AppHeader
        links={[
          { label: 'Explorar', href: '/' },
          { label: 'Armar mi fiesta', href: '/armar' },
          { label: 'Mis reservas', href: '/reservas' },
          { label: 'Mensajes', href: '/mensajes' },
        ]}
        hazteProveedor={hazte}
        account={
          session
            ? {
                name: nombre,
                onSignOut: () => void client.auth.signOut({ scope: 'local' }),
                proveedor: menu,
              }
            : undefined
        }
      />

      <main className={styles.contenido}>
        <ol className={styles.pasos} aria-label="Pasos del registro">
          {PASOS.map((titulo, i) => {
            const n = i + 1
            const estado = n < paso ? 'listo' : n === paso ? 'actual' : 'siguiente'
            return (
              <li
                key={titulo}
                data-estado={estado}
                aria-current={estado === 'actual' ? 'step' : undefined}
              >
                <span>{n}</span> <em>{titulo}</em>
              </li>
            )
          })}
        </ol>
        {children}
      </main>

      <BottomNav
        tabs={[
          { label: 'Explorar', href: '/', icon: 'search' },
          { label: 'Favoritos', href: '/favoritos', icon: 'heart' },
          { label: 'Reservas', href: '/reservas', icon: 'calendar' },
          { label: 'Perfil', href: '/cuenta', icon: 'user', active: true },
        ]}
      />
    </div>
  )
}
