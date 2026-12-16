import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { leerReservaProveedor, type DetalleReservaProveedor } from './api'

/** Lee el detalle de una reserva del negocio; `recargar` la vuelve a pedir. */
export function useReserva(id: string) {
  const { client } = useAuth()
  const [r, setR] = useState<DetalleReservaProveedor | null>()
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let vigente = true
    leerReservaProveedor(client, id).then(
      (d) => vigente && setR(d),
      () => vigente && setR(null),
    )
    return () => {
      vigente = false
    }
  }, [client, id, version])
  return { r, recargar: () => setVersion((v) => v + 1) }
}
