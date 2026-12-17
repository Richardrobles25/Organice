// Bloque B1 · RF-060 · Acomodo de las fotos de un servicio.
import { porSeccion } from '@/features/media'
import type { Foto } from './api'

export const MAX_SECCION = 30

/** Deja el nombre listo, o dice qué tiene mal. Lo ve el cliente: sin teléfonos, correos ni enlaces. */
export function revisarSeccion(texto: string): { nombre: string } | { error: string } {
  const t = texto.trim().replace(/\s+/g, ' ')
  if (t.length < 2) return { error: 'Escribe el nombre de la sección.' }
  if (t.length > MAX_SECCION) return { error: `Usa un nombre de hasta ${MAX_SECCION} letras.` }
  if (/[@:./]/.test(t) || /(\d\D*){4}/.test(t))
    return { error: 'El nombre no puede llevar teléfonos, correos ni enlaces.' }
  return { nombre: t[0].toLocaleUpperCase('es-MX') + t.slice(1) }
}

/** Las fotos como se ven: por sección y, en cada una, por su lugar. */
export const enOrden = (fotos: Foto[], categoria: string): Foto[] =>
  porSeccion(
    [...fotos].sort((a, b) => a.posicion - b.posicion),
    categoria,
  ).flatMap((g) => g.fotos)

/**
 * Pasa una foto a otra sección o a otro lugar: antes de la foto `antesDe` o, sin ella, al final de la
 * sección. Devuelve todas con su lugar nuevo.
 */
export function mover(
  fotos: Foto[],
  categoria: string,
  id: string,
  seccion: string | null,
  antesDe?: string,
): Foto[] {
  const foto = fotos.find((f) => f.id === id)
  if (!foto || antesDe === id) return fotos
  const resto = enOrden(fotos, categoria).filter((f) => f.id !== id)
  const i = resto.findIndex((f) => f.id === antesDe)
  resto.splice(i < 0 ? resto.length : i, 0, { ...foto, seccion })
  return enOrden(
    resto.map((f, posicion) => ({ ...f, posicion })),
    categoria,
  ).map((f, posicion) => ({ ...f, posicion }))
}
