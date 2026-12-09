import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AppHeader } from '@/shared/components'
import { formatDateTime } from '@/shared/lib/formato'
import s from './Notificaciones.module.css'

// Notificaciones de la cuenta. Por ahora llegan los avisos de ORGANICE (pieza 1.11 · avisos
// masivos); los de reservas y mensajes se agregan con sus bloques. Al abrir la página se marcan como
// leídas.

const NAVEGACION = [
  { label: 'Explorar', href: '/' },
  { label: 'Armar mi fiesta', href: '/armar' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]

type Notificacion = {
  id: string
  type: string
  data: { titulo?: string; texto?: string; enlace?: string | null }
  read_at: string | null
  created_at: string
}

export function NotificacionesPage() {
  const { client, session, loading } = useAuth()
  const [lista, setLista] = useState<Notificacion[]>()
  const cuenta = session?.user.id

  useEffect(() => {
    if (!cuenta) return
    let vigente = true
    client
      .from('notifications')
      .select('id, type, data, read_at, created_at')
      .eq('user_id', cuenta)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (!vigente) return
        setLista((data ?? []) as Notificacion[])
        // Las que estaban sin leer se marcan como leídas; en pantalla siguen resaltadas esta vez.
        if ((data ?? []).some((n) => !n.read_at))
          void client
            .from('notifications')
            .update({ read_at: new Date().toISOString() })
            .eq('user_id', cuenta)
            .is('read_at', null)
      })
    return () => {
      vigente = false
    }
  }, [client, cuenta])

  if (!loading && !session)
    return <Navigate to="/iniciar-sesion" replace state={{ desde: '/notificaciones' }} />

  return (
    <div className={s.pagina}>
      <AppHeader links={NAVEGACION} celular={{ titulo: 'Notificaciones' }} />
      <main className={s.cuerpo}>
        <div>
          <h1>Notificaciones</h1>
          <p className={s.atenuado}>Avisos de ORGANICE y de tus reservas.</p>
        </div>
        {!lista ? (
          <p className={s.atenuado} aria-busy="true">
            Cargando…
          </p>
        ) : lista.length === 0 ? (
          <p className={s.atenuado}>No tienes notificaciones.</p>
        ) : (
          <ul className={s.lista}>
            {lista.map((n) => (
              <li key={n.id} className={s.item} data-nueva={!n.read_at}>
                <div className={s.cab}>
                  <strong>
                    {n.type === 'aviso' ? (n.data.titulo ?? 'Aviso de ORGANICE') : 'Notificación'}
                  </strong>
                  <small>
                    {!n.read_at && <span className={s.nueva}>Nueva · </span>}
                    {formatDateTime(n.created_at)}
                  </small>
                </div>
                {n.data.texto && <p>{n.data.texto}</p>}
                {n.data.enlace && <Link to={n.data.enlace}>Ver más</Link>}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
