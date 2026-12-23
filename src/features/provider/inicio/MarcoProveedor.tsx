import { useEffect, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AppHeader, BottomNav } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import type { MiNegocio } from '../registro/api'
import { useLogo } from '../modo/logo'
import { guardarModoProveedor, marcarAprobadoVisto } from '../modo/modo'
import { useCuentaProveedor } from '../modo/useCuentaProveedor'
import styles from './InicioProveedor.module.css'

// Marco del modo proveedor (Figma · Inicio del proveedor y Menú de cuenta · modo proveedor):
// encabezado con la etiqueta "Proveedor", sus secciones, el menú de cuenta del negocio y, en
// celular, la navegación inferior. Solo para cuentas con el negocio aprobado.

export type SeccionProveedor =
  'inicio' | 'calendario' | 'reservas' | 'mensajes' | 'finanzas' | 'servicios' | 'negocio'

const SECCIONES: { id: SeccionProveedor; label: string; href: string }[] = [
  { id: 'inicio', label: 'Inicio', href: '/proveedor' },
  { id: 'calendario', label: 'Calendario', href: '/proveedor/calendario' },
  { id: 'reservas', label: 'Reservas', href: '/proveedor/reservas' },
  { id: 'mensajes', label: 'Mensajes', href: '/proveedor/mensajes' },
  { id: 'finanzas', label: 'Finanzas', href: '/proveedor/finanzas' },
  { id: 'servicios', label: 'Servicios', href: '/proveedor/servicios' },
  { id: 'negocio', label: 'Mi negocio', href: '/proveedor/negocio' },
]

/** Menú de cuenta en modo proveedor (Figma · Menú de cuenta · modo proveedor). */
const MENU_PROVEEDOR = [
  { label: 'Inicio', href: '/proveedor' },
  { label: 'Calendario', href: '/proveedor/calendario' },
  { label: 'Reservas', href: '/proveedor/reservas' },
  { label: 'Mensajes', href: '/proveedor/mensajes' },
  { label: 'Finanzas', href: '/proveedor/finanzas' },
  { label: 'Reseñas', href: '/proveedor/resenas' },
  { label: 'Estadísticas', href: '/proveedor/estadisticas' },
  { label: 'Servicios', href: '/proveedor/servicios' },
  { label: 'Mi negocio', href: '/proveedor/negocio' },
  { label: 'Comisión y contrato', href: '/proveedor/plan' },
]

export function MarcoProveedor({
  seccion,
  sinBarra = false,
  children,
}: {
  seccion?: SeccionProveedor
  /** Pantallas internas en celular: la barra inferior cede su lugar a la barra de acción fija. */
  sinBarra?: boolean
  children: (negocio: MiNegocio) => ReactNode
}) {
  const { client, session, loading } = useAuth()
  const { cargando, negocio, estado, menu } = useCuentaProveedor()
  const cuenta = session?.user.id
  const logo = useLogo(estado === 'aprobado' ? negocio?.id : undefined)

  // Entrar a una pantalla del proveedor deja la cuenta en modo proveedor (y ya conoce su negocio
  // aprobado: "Hazte proveedor" deja de salir en el modo cliente).
  useEffect(() => {
    if (cuenta && estado === 'aprobado') {
      guardarModoProveedor(cuenta, true)
      marcarAprobadoVisto(cuenta)
    }
  }, [cuenta, estado])

  if (!loading && !session) return <Navigate to="/iniciar-sesion" replace />
  if (loading || cargando) return <div className={styles.pagina} />
  // Sin negocio aprobado, el modo proveedor no existe: se sigue con el registro.
  if (estado !== 'aprobado' || !negocio) return <Navigate to="/proveedor/registro" replace />

  return (
    <div className={styles.pagina}>
      <AppHeader
        etiqueta="Proveedor"
        logoHref="/proveedor"
        links={SECCIONES.map((s) => ({ label: s.label, href: s.href, active: s.id === seccion }))}
        account={{
          name: negocio.nombre,
          foto: logo && fotoChica(logo),
          subtitle: 'Cuenta de proveedor',
          onSignOut: () => void client.auth.signOut({ scope: 'local' }),
          // En cualquier pantalla del proveedor el modo está encendido.
          proveedor: menu ? { ...menu, activo: true } : menu,
          items: MENU_PROVEEDOR,
        }}
      />
      <main className={styles.contenido}>{children(negocio)}</main>
      {!sinBarra && (
        <BottomNav
          tabs={[
            { label: 'Inicio', href: '/proveedor', icon: 'home', active: seccion === 'inicio' },
            {
              label: 'Calendario',
              href: '/proveedor/calendario',
              icon: 'agenda',
              active: seccion === 'calendario',
            },
            {
              label: 'Reservas',
              href: '/proveedor/reservas',
              icon: 'calendar',
              active: seccion === 'reservas',
            },
            // En celular, "Mi negocio" va en el menú de cuenta (Figma · barra inferior del proveedor).
            {
              label: 'Servicios',
              href: '/proveedor/servicios',
              icon: 'store',
              active: seccion === 'servicios',
            },
            {
              label: 'Mensajes',
              href: '/proveedor/mensajes',
              icon: 'chat',
              active: seccion === 'mensajes',
            },
          ]}
        />
      )}
    </div>
  )
}
