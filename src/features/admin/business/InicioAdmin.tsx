import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { leerMisPermisos, permisosRecordados } from '../team/api'

// Bloque B1 · RF-085 y pieza 1.11 · Las cuentas del equipo son solo para trabajar: si una abre el
// Inicio (por ejemplo con la sesión guardada), va a su panel. Envuelve la página de inicio sin
// cambiarla; sin sesión o con otra cuenta, la muestra tal cual.

export function InicioAdmin({ children }: { children: ReactNode }) {
  const { client, session } = useAuth()
  const cuenta = session?.user.id
  const [revisada, setRevisada] = useState<{ cuenta: string; equipo: boolean }>()

  useEffect(() => {
    if (!cuenta) return
    let vigente = true
    leerMisPermisos(client, cuenta)
      .then((p) => p !== null)
      .catch(() => false)
      .then((equipo) => vigente && setRevisada({ cuenta, equipo }))
    return () => {
      vigente = false
    }
  }, [client, cuenta])

  // El Inicio se muestra de inmediato; si la cuenta resulta ser del equipo, se va a su panel.
  const equipo =
    !!cuenta && (revisada?.cuenta === cuenta ? revisada.equipo : !!permisosRecordados(cuenta))
  return equipo ? <Navigate to="/admin" replace /> : <>{children}</>
}
