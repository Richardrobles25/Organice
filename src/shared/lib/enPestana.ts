import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

function leer<T>(clave: string): T | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(clave) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

/**
 * Como `useState`, pero si la página se recarga se retoma donde iba. Vive solo en esta pestaña y se
 * borra al cerrarla. `primero`: si llega, gana sobre lo guardado (por ejemplo, lo que pide el enlace).
 */
export function useEnPestana<T>(
  clave: string,
  inicial: T,
  primero?: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [valor, setValor] = useState<T>(() => primero ?? leer<T>(clave) ?? inicial)
  useEffect(() => {
    try {
      if (valor === undefined) sessionStorage.removeItem(clave)
      else sessionStorage.setItem(clave, JSON.stringify(valor))
    } catch {
      // Sin almacenamiento: funciona igual, solo que no se retoma.
    }
  }, [clave, valor])
  return [valor, setValor]
}
