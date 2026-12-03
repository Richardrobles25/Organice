import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { soyAdmin } from './api'
import { leerModoAdmin } from './modoAdmin'

// Bloque B1 · RF-085 · La página de inicio de administración es su panel: si una cuenta de
// administración abre el Inicio (por ejemplo con la sesión guardada), va a Solicitudes. Envuelve la
// página de inicio sin cambiarla; sin sesión, con otra cuenta o si la cuenta eligió el modo cliente
// o el de proveedor en su menú, la muestra tal cual.

export function InicioAdmin({ children }: { children: ReactNode }) {
  const { client, session } = useAuth()
  const cuenta = session?.user.id
  const [revisada, setRevisada] = useState<{ cuenta: string; admin: boolean } | null>(null)

  useEffect(() => {
    if (!cuenta) return
    let vigente = true
    soyAdmin(client)
      .catch(() => false)
      .then((admin) => vigente && setRevisada({ cuenta, admin }))
    return () => {
      vigente = false
    }
  }, [client, cuenta])

  // El Inicio se muestra de inmediato; si la cuenta resulta ser de administración, se va a su panel.
  return cuenta && revisada?.cuenta === cuenta && revisada.admin && leerModoAdmin(cuenta) ? (
    <Navigate to="/admin/solicitudes" replace />
  ) : (
    <>{children}</>
  )
}
