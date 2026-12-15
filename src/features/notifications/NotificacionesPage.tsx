import { useContext, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AppHeader } from '@/shared/components'
import { formatDateTime } from '@/shared/lib/formato'
import { AvisarCambio } from './cambio'
import { presentar, type Notificacion } from './textos'
import s from './Notificaciones.module.css'

// Notificaciones de la cuenta: avisos de ORGANICE, del negocio y de las reservas. Al abrir la página se marcan como
// leídas.

const NAVEGACION = [
  { label: 'Explorar', href: '/' },
  { label: 'Armar mi fiesta', href: '/armar' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]

export function NotificacionesPage() {
  const { client, session, loading } = useAuth()
  const [lista, setLista] = useState<Notificacion[]>()
  const avisarCambio = useContext(AvisarCambio)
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
            .then(() => avisarCambio())
      })
    return () => {
      vigente = false
    }
  }, [client, cuenta, avisarCambio])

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
            {lista.map((n) => {
              const { titulo, texto, enlace } = presentar(n)
              return (
                <li key={n.id} className={s.item} data-nueva={!n.read_at}>
                  <div className={s.cab}>
                    <strong>{titulo}</strong>
                    <small>
                      {!n.read_at && <span className={s.nueva}>Nueva · </span>}
                      {formatDateTime(n.created_at)}
                    </small>
                  </div>
                  {texto && <p>{texto}</p>}
                  {enlace && <Link to={enlace}>Ver más</Link>}
                </li>
              )
            })}
          </ul>
        )}
      </main>
    </div>
  )
}
