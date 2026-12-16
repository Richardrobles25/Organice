import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { formatDayMonth } from '@/shared/lib/formato'
import { esperarFecha, misEsperas } from './api'
import s from './ficha.module.css'

/** RF-064 · El día elegido todavía no abre: el cliente puede pedir que le avisemos. */
export function Avisame({ servicio, dia }: { servicio: string; dia: string }) {
  const { client, session } = useAuth()
  const navegar = useNavigate()
  const lugar = useLocation()
  const [esperas, setEsperas] = useState<string[]>()
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string>()
  const yo = session?.user.id

  useEffect(() => {
    if (!yo) return
    let activo = true
    misEsperas(client, servicio).then(
      (dias) => activo && setEsperas(dias),
      () => activo && setEsperas([]),
    )
    return () => {
      activo = false
    }
  }, [client, servicio, yo])

  const esperando = !!yo && !!esperas?.includes(dia)

  async function cambiar() {
    if (!yo) {
      // Al volver de iniciar sesión, la ficha abre con este servicio y esta fecha.
      const p = new URLSearchParams(lugar.search)
      p.set('servicio', servicio)
      p.set('fecha', dia)
      return void navegar('/iniciar-sesion', { state: { desde: `${lugar.pathname}?${p}` } })
    }
    setGuardando(true)
    setError(undefined)
    try {
      const si = await esperarFecha(client, servicio, dia, !esperando)
      setEsperas((x = []) => (si ? [...x, dia] : x.filter((d) => d !== dia)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Revisa tu internet e inténtalo de nuevo.')
    }
    setGuardando(false)
  }

  return (
    <div className={s.avisame}>
      <p key={String(esperando)} role="status">
        {esperando ? (
          <>
            <strong>Te avisaremos cuando abra el {formatDayMonth(dia)}.</strong> Verás el aviso en
            la campana. Esto no aparta la fecha.
          </>
        ) : (
          <>
            <strong>Este proveedor todavía no abre el {formatDayMonth(dia)}.</strong> Elige otra
            fecha o te avisamos cuando la abra.
          </>
        )}
      </p>
      <button
        type="button"
        aria-pressed={esperando}
        disabled={guardando || (!!yo && !esperas)}
        onClick={() => void cambiar()}
      >
        {esperando ? 'Ya no me avises' : 'Avísame cuando abra'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
