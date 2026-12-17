import { useState } from 'react'

// Pieza 1.11 · Paginación de las listas del panel del equipo: se ven unas cuantas filas y se pasa a
// las siguientes con flechas, sin bajar con scroll (`Paginacion`).

export type Paginas<T> = {
  /** Las filas de la página actual. */
  visibles: T[]
  pagina: number
  paginas: number
  total: number
  desde: number
  hasta: number
  irA: (pagina: number) => void
}

/** `ver`: posición de la fila elegida; cuando cambia, se pasa a la página donde está. */
export function usePaginas<T>(
  lista: readonly T[] | undefined,
  porPagina = 10,
  ver = -1,
): Paginas<T> {
  const [elegida, setElegida] = useState(0)
  const [vista, setVista] = useState(-1)
  if (ver !== vista) {
    setVista(ver)
    if (ver >= 0) setElegida(Math.floor(ver / porPagina))
  }
  const total = lista?.length ?? 0
  const paginas = Math.max(1, Math.ceil(total / porPagina))
  // Si la lista se achica (por un filtro o un cambio), la página no se sale del final.
  const pagina = Math.min(elegida, paginas - 1)
  const inicio = pagina * porPagina
  return {
    visibles: (lista ?? []).slice(inicio, inicio + porPagina),
    pagina,
    paginas,
    total,
    desde: total ? inicio + 1 : 0,
    hasta: Math.min(inicio + porPagina, total),
    irA: (n) => setElegida(Math.max(0, Math.min(n, paginas - 1))),
  }
}
