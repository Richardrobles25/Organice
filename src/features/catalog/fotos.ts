// RF-022, RF-060 · Las fotos en la ficha del negocio.
import { porSeccion } from '@/features/media'
import type { Foto } from './api'

/**
 * `todas`: las del servicio elegido, por sección, y al final las de otros servicios. `mosaico`: las
 * cinco de arriba, con la portada y luego una de cada sección, para que se vea de todo.
 */
export function acomodarFotos(fotos: Foto[], servicio: string | undefined, categoria: string) {
  const suyas = fotos.filter((f) => f.serviceId === servicio)
  // Las secciones de otro servicio no se mezclan con las de este.
  const otras = fotos.filter((f) => f.serviceId !== servicio).map((f) => ({ ...f, seccion: null }))
  const grupos = porSeccion([...suyas, ...otras], categoria)
  const todas = grupos.flatMap((g) => g.fotos)
  const primeras = grupos.filter((g) => g.seccion).map((g) => g.fotos[0])
  const portada = suyas.find((f) => f.principal) ?? todas[0]
  const mosaico = [...new Set([portada, ...primeras, ...suyas, ...todas])].filter(Boolean)
  return {
    todas,
    mosaico: mosaico.slice(0, 5),
    secciones: grupos.some((g) => g.seccion) ? grupos : [],
  }
}
