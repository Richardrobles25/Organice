import { expect, it } from 'vitest'
import type { Foto } from './api'
import { acomodarFotos } from './fotos'

const foto = (id: string, seccion: string | null, serviceId = 's', principal = false): Foto => ({
  id,
  url: id,
  serviceId,
  principal,
  pendiente: false,
  seccion,
})

it('RF-060 · arriba va la portada y una de cada sección; las de otro servicio, al final', () => {
  const r = acomodarFotos(
    [
      foto('x', 'Cocina', 'otro', true),
      foto('a', 'Salón'),
      foto('b', 'Salón', 's', true),
      foto('c', 'Cocina'),
      foto('d', 'Baños'),
      foto('e', null),
    ],
    's',
    'salones',
  )
  expect(r.mosaico.map((f) => f.id)).toEqual(['b', 'a', 'c', 'd', 'e'])
  expect(r.carrusel.map((f) => f.id)).toEqual(['b', 'a', 'c', 'd', 'e', 'x'])
  expect(r.todas.map((f) => f.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'x'])
  expect(r.secciones.map((g) => [g.seccion, g.fotos.length])).toEqual([
    ['Salón', 2],
    ['Cocina', 1],
    ['Baños', 1],
    [null, 2],
  ])
})

it('sin secciones no salen los botones', () => {
  expect(acomodarFotos([foto('a', null)], 's', 'salones').secciones).toEqual([])
})
