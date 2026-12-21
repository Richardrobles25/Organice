// Las filas del inicio: la categoría elegida primero y luego otras que sí tengan algo libre ese día.
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useAuth } from '@/features/auth'
import { libresDeCategoria, type Resultado, type ResumenCategoria } from '../api'
import { CATEGORIAS, type Categoria } from '../busqueda'
import { useDiaDeInicio } from '../dia'

/** Como en Figma: 4 filas. Las demás categorías se abren con los iconos de arriba. */
export const MAX_FILAS = 4

export type FilaInicio = {
  categoria: Categoria
  /** `undefined` mientras carga. */
  proveedores?: Resultado[]
  error: boolean
}

export function categoriasDeFilas(elegida: Categoria, resumen?: ResumenCategoria[]): Categoria[] {
  const otras = CATEGORIAS.map((c) => c.slug).filter(
    (slug) =>
      slug !== elegida &&
      // Sin resumen todavía se aparta el lugar de las 4, para que la página no brinque al llegar.
      (!resumen || resumen.some((r) => r.slug === slug && r.free_count)),
  )
  return [elegida, ...otras].slice(0, MAX_FILAS)
}

/** Cambia las filas con un fundido, sin dejar la página en blanco. */
function conFundido(cambiar: () => void) {
  const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!document.startViewTransition || quieto) cambiar()
  else document.startViewTransition(() => flushSync(cambiar))
}

export function useFilas(inicial: Categoria) {
  const { client } = useAuth()
  const { fecha, resumen, error } = useDiaDeInicio()
  const [elegida, setElegida] = useState(inicial)
  /** La que encabeza las filas: cambia cuando ya llegaron sus datos. */
  const [primera, setPrimera] = useState(inicial)
  const [datos, setDatos] = useState<Record<string, Resultado[] | null>>({})
  const pedidas = useRef(new Map<string, Promise<void>>())
  const ultima = useRef(inicial)

  const cargar = useCallback(
    (categoria: Categoria, dia: string) => {
      const clave = `${dia}|${categoria}`
      const previa = pedidas.current.get(clave)
      if (previa) return previa
      const nueva = libresDeCategoria(client, categoria, dia).then(
        (lista) => setDatos((d) => ({ ...d, [clave]: lista })),
        () => {
          pedidas.current.delete(clave)
          setDatos((d) => ({ ...d, [clave]: null }))
        },
      )
      pedidas.current.set(clave, nueva)
      return nueva
    },
    [client],
  )

  const listo = Boolean(resumen) || error
  const categorias = error ? [primera] : categoriasDeFilas(primera, resumen)
  const claves = categorias.join(',')
  useEffect(() => {
    if (listo) for (const c of claves.split(',')) void cargar(c as Categoria, fecha)
  }, [listo, claves, fecha, cargar])

  const elegir = (categoria: Categoria) => {
    ultima.current = categoria
    setElegida(categoria)
    void cargar(categoria, fecha).then(() => {
      if (ultima.current === categoria) conFundido(() => setPrimera(categoria))
    })
  }

  const filas = categorias.map((categoria): FilaInicio => {
    const lista = datos[`${fecha}|${categoria}`]
    return { categoria, proveedores: lista ?? undefined, error: lista === null }
  })
  return { fecha, resumen, elegida, elegir, filas }
}
