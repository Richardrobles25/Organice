import { describe, expect, it } from 'vitest'
import type { Foto } from './api'
import { mover, revisarSeccion } from './fotos'

const foto = (id: string, seccion: string | null, posicion: number): Foto => ({
  id,
  url: id,
  principal: false,
  seccion,
  posicion,
  estado: 'aprobado',
  nota: null,
})
const ver = (f: Foto[]) => f.map((x) => `${x.id}:${x.seccion ?? ''}:${x.posicion}`)

describe('RF-060 · acomodo de las fotos', () => {
  const fotos = [foto('a', null, 0), foto('b', 'Cocina', 1), foto('c', 'Cocina', 2)]

  it('pasa una foto al final de otra sección', () => {
    expect(ver(mover(fotos, 'salones', 'a', 'Cocina'))).toEqual([
      'b:Cocina:0',
      'c:Cocina:1',
      'a:Cocina:2',
    ])
  })

  it('la pone antes de otra', () => {
    expect(ver(mover(fotos, 'salones', 'c', 'Cocina', 'b'))).toEqual([
      'c:Cocina:0',
      'b:Cocina:1',
      'a::2',
    ])
  })

  it('el nombre de una sección no lleva datos de contacto', () => {
    expect(revisarSeccion('  terraza   alta ')).toEqual({ nombre: 'Terraza alta' })
    expect(revisarSeccion('XV años')).toEqual({ nombre: 'XV años' })
    for (const malo of ['a', '311 555 0199', 'salon.com', 'yo@correo', 'x'.repeat(31)])
      expect(revisarSeccion(malo)).toHaveProperty('error')
  })
})
