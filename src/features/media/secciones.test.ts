import { expect, it } from 'vitest'
import { porSeccion } from './secciones'

it('RF-060 · agrupa en el orden sugerido, luego las propias y al final las que no tienen', () => {
  const fotos = [
    { id: 1 },
    { id: 2, seccion: 'Terraza' },
    { id: 3, seccion: 'Cocina' },
    { id: 4, seccion: 'Salón' },
    { id: 5, seccion: 'Cocina' },
  ]
  expect(porSeccion(fotos, 'salones').map((g) => [g.seccion, g.fotos.map((f) => f.id)])).toEqual([
    ['Salón', [4]],
    ['Cocina', [3, 5]],
    ['Terraza', [2]],
    [null, [1]],
  ])
})
