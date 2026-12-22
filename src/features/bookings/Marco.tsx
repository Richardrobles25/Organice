import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '@/features/auth'
import { Pestanas } from '@/features/search'
import { AppHeader } from '@/shared/components'
import s from './Reservas.module.css'

// Bloque A2 · Marco de las pantallas de reservas y eventos: encabezado de la app y sesión obligatoria.

export function Marco({
  activo,
  titulo,
  pestana,
  movil,
  plano,
  children,
}: {
  activo?: string
  /** Título de la barra de celular (con "atrás"; o grande, si es pestaña). */
  titulo?: string
  /** Pestaña principal en celular: título grande, avatar y barra inferior. */
  pestana?: boolean
  /** La pantalla trae su propio diseño de celular: fondo blanco y sin márgenes de escritorio. */
  movil?: boolean
  /** En celular, sin tarjetas: fondo blanco y bloques uno tras otro, como el diseño de celular. */
  plano?: boolean
  children: ReactNode
}) {
  const { client, session, loading } = useAuth()
  const location = useLocation()
  if (!loading && !session)
    return (
      <Navigate
        to="/iniciar-sesion"
        replace
        state={{ desde: location.pathname + location.search }}
      />
    )
  const enlaces = [
    { label: 'Explorar', href: '/' },
    { label: 'Armar mi fiesta', href: '/armar' },
    { label: 'Mis reservas', href: '/reservas' },
    { label: 'Mensajes', href: '/mensajes' },
  ].map((l) => ({ ...l, active: l.href === activo }))
  return (
    <div className={s.pagina} data-movil={movil || undefined} data-plano={plano || undefined}>
      <AppHeader
        celular={{ titulo, pestana }}
        links={enlaces}
        account={
          session
            ? {
                name:
                  (session.user.user_metadata as { full_name?: string }).full_name ||
                  session.user.email ||
                  'Mi cuenta',
                onSignOut: () => void client.auth.signOut({ scope: 'local' }),
              }
            : undefined
        }
      />
      <main className={s.cuerpo}>
        {loading ? <div className={s.cargando} aria-busy="true" /> : children}
      </main>
      {pestana && <Pestanas activa="/reservas" />}
    </div>
  )
}

/** Flecha de desplegar (la misma del calendario). */
export function Flecha() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M2 5l5 5 5-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
