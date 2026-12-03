import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { guardarModoProveedor } from '@/features/provider/modo/modo'
import { useCuentaProveedor } from '@/features/provider/modo/useCuentaProveedor'
import { AppHeader } from '@/shared/components'
import { leerPermisosPorRevisar, leerSolicitudes, soyAdmin } from './api'
import { guardarModoAdmin } from './modoAdmin'
import s from './Admin.module.css'

// Bloque B1 · RF-085 y RF-095 · Marco del panel de administración: encabezado con
// Solicitudes · Permisos · Negocios (con cuántos esperan revisión) y la revisión de que la cuenta sea
// de administración. Cada función de la base vuelve a revisar el permiso.

export type SeccionAdmin = 'solicitudes' | 'permisos' | 'negocios'

export function MarcoAdmin({
  seccion,
  version = 0,
  children,
}: {
  seccion: SeccionAdmin
  /** Cambia después de una decisión para volver a contar lo que falta revisar. */
  version?: number
  children: ReactNode
}) {
  const { client, session, loading } = useAuth()
  const [admin, setAdmin] = useState<boolean>()
  const [conteos, setConteos] = useState({ solicitudes: 0, permisos: 0 })
  const navigate = useNavigate()
  const { estado, cambiarModo } = useCuentaProveedor()
  const cuenta = session?.user.id

  useEffect(() => {
    if (!session) return
    soyAdmin(client).then(setAdmin)
  }, [client, session])

  // Entrar al panel deja la cuenta en modo administración (el Inicio vuelve a traerla aquí).
  useEffect(() => {
    if (admin && cuenta) guardarModoAdmin(cuenta, true)
  }, [admin, cuenta])

  useEffect(() => {
    if (!admin) return
    Promise.all([leerSolicitudes(client), leerPermisosPorRevisar(client)]).then(
      ([sol, per]) =>
        setConteos({
          solicitudes: sol.filter((x) => x.status === 'pendiente').length,
          permisos: per.length,
        }),
      () => undefined,
    )
  }, [client, admin, version])

  if (!loading && !session) return <Navigate to="/iniciar-sesion" replace />
  if (admin === false) return <Navigate to="/" replace />

  const nombre = String(session?.user.user_metadata?.full_name ?? session?.user.email ?? '')
  return (
    <div className={s.pagina}>
      <AppHeader
        etiqueta="Administración"
        logoHref="/admin/solicitudes"
        links={[
          {
            label: 'Solicitudes',
            href: '/admin/solicitudes',
            active: seccion === 'solicitudes',
            badge: conteos.solicitudes || undefined,
          },
          {
            label: 'Permisos',
            href: '/admin/permisos',
            active: seccion === 'permisos',
            badge: conteos.permisos || undefined,
          },
          { label: 'Negocios', href: '/admin/negocios', active: seccion === 'negocios' },
        ]}
        account={{
          name: nombre,
          subtitle: 'Cuenta de administración',
          onSignOut: () => void client.auth.signOut(),
          // La misma cuenta puede organizar fiestas y, con su negocio aprobado, ser proveedor.
          proveedor: {
            activo: false,
            onCambiar: estado === 'aprobado' ? cambiarModo : undefined,
            otros: [
              {
                label: 'Modo cliente',
                detalle: 'Organiza fiestas y aparta servicios',
                onElegir: () => {
                  if (cuenta) {
                    guardarModoAdmin(cuenta, false)
                    guardarModoProveedor(cuenta, false)
                  }
                  navigate('/', { viewTransition: true })
                },
              },
            ],
          },
        }}
      />
      <main className={s.contenido}>{admin ? children : <div className={s.cargando} />}</main>
    </div>
  )
}
