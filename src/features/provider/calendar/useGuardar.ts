import { useState } from 'react'

/** Guardar desde una ventana: si falla, se queda abierta y dice por qué. */
export function useGuardar(cerrar: () => void) {
  const [error, setError] = useState<{ texto: string; intento: number }>()
  const [guardando, setGuardando] = useState(false)
  const falla = (texto: string) => setError((e) => ({ texto, intento: (e?.intento ?? 0) + 1 }))
  async function intentar(accion: () => Promise<void>) {
    setError(undefined)
    setGuardando(true)
    try {
      await accion()
      cerrar()
    } catch (e) {
      falla(e instanceof Error ? e.message : 'No pudimos guardar. Inténtalo de nuevo.')
      setGuardando(false)
    }
  }
  return { error, guardando, falla, intentar }
}
