import { useEffect } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { sitioActual } from '@/shared/lib/sitios'
import { AVISO_SIN_PANEL } from './avisoSinPanel'

// Pieza 1.11 · RF-122 · Una cuenta que no es del equipo abrió el panel. En la app va al Inicio; en
// `admin.` no hay Inicio, así que se cierra su sesión ahí y vuelve a la entrada con la razón.

export function SinPanel() {
  return sitioActual() === 'equipo' ? <Salir /> : <Navigate to="/" replace />
}

function Salir() {
  const { client } = useAuth()
  const navigate = useNavigate()
  useEffect(() => {
    navigate('/iniciar-sesion', { replace: true, state: { aviso: AVISO_SIN_PANEL } })
    void client.auth.signOut({ scope: 'local' })
  }, [client, navigate])
  return null
}
