import { describe, expect, it } from 'vitest'
import { agruparPermisos } from './agrupar'
import type { PermisoAdmin } from './api'

const permiso = (id: string, negocio: string, servicios: string | null) =>
  ({ id, negocio, nombreNegocio: `Negocio ${negocio}`, servicios }) as PermisoAdmin

describe('RF-085 · permisos por negocio y servicio', () => {
  it('junta los de cada negocio y ordena sus servicios', () => {
    const grupos = agruparPermisos([
      permiso('1', 'b', 'Terraza'),
      permiso('2', 'a', 'Banquete'),
      permiso('3', 'b', null),
      permiso('4', 'b', 'Jardín'),
      permiso('5', 'b', 'Terraza'),
    ])
    // "b" espera desde antes; "Sin servicio" va al final.
    expect(grupos.map((g) => [g.nombre, g.permisos])).toEqual([
      ['Negocio b', 4],
      ['Negocio a', 1],
    ])
    expect(grupos[0].servicios.map((s) => [s.nombre, s.permisos.map((p) => p.id)])).toEqual([
      ['Jardín', ['4']],
      ['Terraza', ['1', '5']],
      ['Sin servicio todavía', ['3']],
    ])
  })
})
