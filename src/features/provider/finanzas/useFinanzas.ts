import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { leerFinanzas, type Finanzas } from './api'

/** `undefined` mientras carga, `null` si falló. `recargar` las vuelve a pedir. */
export function useFinanzas() {
  const { client } = useAuth()
  const [datos, setDatos] = useState<Finanzas | null>()
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let vigente = true
    leerFinanzas(client).then(
      (d) => vigente && setDatos(d),
      () => vigente && setDatos(null),
    )
    return () => {
      vigente = false
    }
  }, [client, version])
  return { datos, recargar: () => setVersion((n) => n + 1) }
}
