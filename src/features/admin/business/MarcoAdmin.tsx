import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AppHeader, type NavLink } from '@/shared/components'
import { inicioDelPanel, nombreRoles, puede, type Permisos } from '../team/api'
import { DosPasos } from '../team/DosPasos'
import { PermisosEquipo, usePanel } from '../team/usePanel'
import { leerPermisosPorRevisar, leerSolicitudes } from './api'
import s from './Admin.module.css'

// Bloque B1 · RF-085 y RF-095, pieza 1.11 (RF-122) · Marco del panel del equipo interno: revisa que la
// cuenta sea del equipo y haya escrito su código de dos pasos, y muestra solo las secciones que su
// rol puede abrir. Cada función de la base vuelve a revisar el permiso.
//
// Las cuentas del equipo son solo para trabajar: no tienen modo cliente ni modo proveedor.

export type SeccionAdmin = 'solicitudes' | 'permisos' | 'negocios' | 'equipo' | 'bitacora'

const PERMISO_DE: Record<SeccionAdmin, (p: Permisos) => boolean> = {
  solicitudes: (p) => puede(p, 'aprobar_negocios'),
  permisos: (p) => puede(p, 'aprobar_negocios'),
  negocios: (p) => puede(p, 'aprobar_negocios') || puede(p, 'ver_dinero'),
  equipo: (p) => puede(p, 'gestionar_equipo'),
  bitacora: (p) => puede(p, 'ver_bitacora') || puede(p, 'ver_bitacora_dinero'),
}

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
  const { client } = useAuth()
  const { cargandoSesion, session, permisos, conDosPasos } = usePanel()
  const [conteos, setConteos] = useState({ solicitudes: 0, permisos: 0 })
  const revisa = !!permisos && conDosPasos === true && puede(permisos, 'aprobar_negocios')

  useEffect(() => {
    if (!revisa) return
    Promise.all([leerSolicitudes(client), leerPermisosPorRevisar(client)]).then(
      ([sol, per]) =>
        setConteos({
          solicitudes: sol.filter((x) => x.status === 'pendiente').length,
          permisos: per.length,
        }),
      () => undefined,
    )
  }, [client, revisa, version])

  if (!cargandoSesion && !session) return <Navigate to="/iniciar-sesion" replace />
  if (permisos === null) return <Navigate to="/" replace />
  if (permisos && permisos.estado === 'activo' && !PERMISO_DE[seccion](permisos)) {
    return <Navigate to={inicioDelPanel(permisos)} replace />
  }

  const links: NavLink[] = !permisos
    ? []
    : (
        [
          {
            id: 'solicitudes',
            label: 'Solicitudes',
            href: '/admin/solicitudes',
            badge: conteos.solicitudes || undefined,
          },
          {
            id: 'permisos',
            label: 'Permisos',
            href: '/admin/permisos',
            badge: conteos.permisos || undefined,
          },
          { id: 'negocios', label: 'Negocios', href: '/admin/negocios' },
          { id: 'equipo', label: 'Equipo', href: '/admin/equipo' },
          { id: 'bitacora', label: 'Bitácora', href: '/admin/bitacora' },
        ] as (NavLink & { id: SeccionAdmin })[]
      )
        .filter((l) => PERMISO_DE[l.id](permisos))
        .map(({ id, ...l }) => ({ ...l, active: id === seccion }))

  const nombre = String(session?.user.user_metadata?.full_name ?? session?.user.email ?? '')
  let contenido: ReactNode
  if (!permisos || conDosPasos === undefined) contenido = <div className={s.cargando} />
  else if (permisos.estado === 'suspendido')
    contenido = (
      <p className={s.vacio}>
        Tu cuenta del equipo está suspendida. Si crees que es un error, habla con Ricardo o Nicolás.
      </p>
    )
  else if (!conDosPasos) contenido = <DosPasos />
  else contenido = <PermisosEquipo value={permisos}>{children}</PermisosEquipo>

  return (
    <div className={s.pagina}>
      <AppHeader
        etiqueta="Equipo"
        logoHref="/admin"
        accountHref="/admin"
        links={conDosPasos ? links : []}
        account={{
          name: nombre,
          subtitle: permisos?.roles.length ? nombreRoles(permisos.roles) : 'Cuenta del equipo',
          onSignOut: () => void client.auth.signOut(),
          items: [],
        }}
      />
      <main className={s.contenido}>{contenido}</main>
    </div>
  )
}
