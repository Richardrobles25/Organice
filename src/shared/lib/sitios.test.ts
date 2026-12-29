import { describe, expect, it } from 'vitest'
import { cambioDeSitio, sitioDe } from './sitios'

const lugar = (host: string) => ({ host, hostname: host.split(':')[0]!, protocol: 'https:' })

describe('direcciones de ORGANICE (RF-122)', () => {
  it('reconoce cada dirección', () => {
    expect(sitioDe(lugar('admin.organice.mx'))).toBe('equipo')
    expect(sitioDe(lugar('pruebas.organice.mx'))).toBe('app')
    for (const otra of [
      'organice.organiceadmin.workers.dev',
      'feat-x-organice.organiceadmin.workers.dev',
      'localhost:5173',
    ])
      expect(sitioDe(lugar(otra))).toBe('todo')
  })

  it('en admin. solo abre el panel, la entrada y lo legal', () => {
    const l = lugar('admin.organice.mx')
    for (const r of ['/admin/negocios/1', '/equipo/bienvenida', '/iniciar-sesion', '/recuperar'])
      expect(cambioDeSitio(r, '', l)).toBeNull()
    for (const r of ['/', '/buscar', '/registro', '/proveedor', '/administrar'])
      expect(cambioDeSitio(r, '', l)).toEqual({ ruta: '/admin' })
  })

  it('en pruebas. manda el panel a admin. y conserva el código de la invitación', () => {
    const l = lugar('pruebas.organice.mx')
    expect(cambioDeSitio('/equipo/bienvenida', '?token_hash=abc&type=invite', l)).toEqual({
      fuera: 'https://admin.organice.mx/equipo/bienvenida?token_hash=abc&type=invite',
    })
    expect(cambioDeSitio('/admin', '', l)).toEqual({ fuera: 'https://admin.organice.mx/admin' })
    expect(cambioDeSitio('/reservas', '', l)).toBeNull()
  })

  it('en las demás direcciones todo sigue junto', () => {
    const l = lugar('organice.organiceadmin.workers.dev')
    expect(cambioDeSitio('/admin', '', l)).toBeNull()
    expect(cambioDeSitio('/', '', l)).toBeNull()
  })
})
