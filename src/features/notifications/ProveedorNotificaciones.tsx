import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { CampanaContext, type DatosCampana } from '@/shared/components'
import { AvisarCambio } from './cambio'
import { ListaNotificaciones } from './ListaNotificaciones'
import type { Notificacion } from './textos'
import s from './Notificaciones.module.css'

// RF-048 · Contador y submenú de la campana para toda la app. Se actualiza al entrar, al volver a la
// pestaña, al abrir el submenú y cada minuto; el tiempo real llega con el bloque B4.

const CUANTAS = 50
const CADA_MS = 60_000

type Estado = { cuenta: string; lista: Notificacion[]; sinLeer: number }

export function ProveedorNotificaciones({ children }: { children: ReactNode }) {
  const { client, session } = useAuth()
  const cuenta = session?.user.id
  const [leido, setLeido] = useState<Estado>()
  // Al cambiar de cuenta no se enseña, ni un momento, lo de la anterior.
  const estado = leido && leido.cuenta === cuenta ? leido : undefined

  const cargar = useCallback(async () => {
    if (!cuenta) return
    const [ultimas, pendientes] = await Promise.all([
      client
        .from('notifications')
        .select('id, category, type, data, read_at, created_at')
        .eq('user_id', cuenta)
        .order('created_at', { ascending: false })
        .limit(CUANTAS),
      client
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', cuenta)
        .is('read_at', null),
    ])
    // Si falla, se queda lo último que se leyó.
    if (ultimas.error || pendientes.error) return
    setLeido({ cuenta, lista: ultimas.data as Notificacion[], sinLeer: pendientes.count ?? 0 })
  }, [client, cuenta])

  useEffect(() => {
    if (!cuenta) return
    const siSeVe = () => {
      if (!document.hidden) void cargar()
    }
    const inicio = setTimeout(siSeVe, 0)
    const reloj = setInterval(siSeVe, CADA_MS)
    document.addEventListener('visibilitychange', siSeVe)
    return () => {
      clearTimeout(inicio)
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', siSeVe)
    }
  }, [cuenta, cargar])

  /** Marca una como leída o, sin `id`, todas. */
  const marcar = useCallback(
    async (id?: string) => {
      if (!cuenta) return
      const ahora = new Date().toISOString()
      const cambio = client
        .from('notifications')
        .update({ read_at: ahora })
        .eq('user_id', cuenta)
        .is('read_at', null)
      await (id ? cambio.eq('id', id) : cambio)
      await cargar()
    },
    [client, cuenta, cargar],
  )

  const campana = useMemo<DatosCampana | null>(() => {
    if (!cuenta) return null
    return {
      sinLeer: estado?.sinLeer ?? 0,
      alAbrir: () => void cargar(),
      menu: (cerrar) => (
        <>
          <div className={s.menuCab}>
            <strong>Notificaciones</strong>
            {!!estado?.sinLeer && (
              <button type="button" onClick={() => void marcar()}>
                Marcar todas como leídas
              </button>
            )}
          </div>
          <ListaNotificaciones
            compacta
            lista={estado?.lista}
            alElegir={(n) => {
              if (!n.read_at) void marcar(n.id)
              cerrar()
            }}
          />
          <div className={s.menuPie}>
            <Link to="/notificaciones" onClick={cerrar}>
              Ver todas
            </Link>
            <Link to="/cuenta#avisos" onClick={cerrar}>
              Configurar notificaciones
            </Link>
          </div>
        </>
      ),
    }
  }, [cuenta, estado, cargar, marcar])

  return (
    <AvisarCambio value={cargar}>
      <CampanaContext value={campana}>{children}</CampanaContext>
    </AvisarCambio>
  )
}
