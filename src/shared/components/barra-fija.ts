import { createContext, useContext, useId, useLayoutEffect } from 'react'
import type { EncabezadoProps } from './AppHeader'
import type { Tab } from './BottomNav'

/** Donde una pantalla deja lo que quiere ver en una barra que vive fuera de ella. */
export type Tablero<T> = {
  publicar: (quien: string, valor: T) => void
  quitar: (quien: string) => void
  leer: () => T | null
  escuchar: (alCambiar: () => void) => () => void
}

export function crearTablero<T>(): Tablero<T> {
  let actual: { quien: string; valor: T } | null = null
  const oyentes = new Set<() => void>()
  const avisar = () => oyentes.forEach((f) => f())
  return {
    publicar(quien, valor) {
      actual = { quien, valor }
      avisar()
    },
    // La pantalla que se va no borra lo que ya puso la que llega.
    quitar(quien) {
      if (actual?.quien !== quien) return
      actual = null
      avisar()
    },
    leer: () => actual?.valor ?? null,
    escuchar(alCambiar) {
      oyentes.add(alCambiar)
      alCambiar() // La pantalla pudo publicar antes de que la barra escuchara.
      return () => void oyentes.delete(alCambiar)
    },
  }
}

export const BarraContext = createContext<Tablero<EncabezadoProps> | null>(null)
export const PestanasContext = createContext<Tablero<Tab[]> | null>(null)

/**
 * Publica `valor` mientras la pantalla esté puesta. Devuelve `false` si no hay barra fija (pruebas y
 * pantallas sueltas): ahí el componente se dibuja en su lugar.
 */
export function usePublicar<T>(contexto: React.Context<Tablero<T> | null>, valor: T): boolean {
  const tablero = useContext(contexto)
  const quien = useId()
  useLayoutEffect(() => tablero?.publicar(quien, valor))
  useLayoutEffect(() => () => tablero?.quitar(quien), [tablero, quien])
  return tablero !== null
}
