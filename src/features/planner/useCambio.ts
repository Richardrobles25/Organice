import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { CambioFiesta } from './armador'

/**
 * Lo que se acaba de agregar o quitar en la ficha. Se borra del historial para que el aviso no
 * vuelva a salir al recargar o al regresar.
 */
export function useCambio() {
  const lugar = useLocation()
  const navigate = useNavigate()
  const recibido = (lugar.state as { cambio?: CambioFiesta } | null)?.cambio
  const [cambio, setCambio] = useState(recibido)
  useEffect(() => {
    if (recibido) void navigate(lugar, { replace: true, state: null })
  }, [recibido, lugar, navigate])
  return [cambio, setCambio] as const
}
