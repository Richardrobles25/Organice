import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import type { PermisoAdmin } from './api'
import { PermisosPage } from './PermisosPage'

const permiso = (id: string, negocio: string, servicios: string) =>
  ({
    id,
    negocio,
    nombreNegocio: `Negocio ${negocio}`,
    servicios,
    requisito: `Permiso ${id}`,
    obligatorio: true,
    emisor: 'Ayuntamiento',
    lugar: null,
    ruta: 'x.pdf',
    archivo: 'x.pdf',
    status: 'en_revision',
    nota: null,
    subido: '2026-12-12T18:00:00Z',
  }) as unknown as PermisoAdmin

const { CLIENTE, REVISADOS } = vi.hoisted(() => ({ CLIENTE: {}, REVISADOS: [] as string[] }))
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))
vi.mock('@/features/media', () => ({ VerDocumento: () => <button>Ver documento</button> }))
vi.mock('./MarcoAdmin', () => ({ MarcoAdmin: ({ children }: { children: unknown }) => children }))
vi.mock('./api', () => ({
  revisarPermiso: (_: unknown, id: string) => Promise.resolve(void REVISADOS.push(id)),
  leerPermisosPorRevisar: () =>
    Promise.resolve(
      [
        permiso('1', 'a', 'Jardín'),
        permiso('2', 'a', 'Salón'),
        permiso('3', 'b', 'Taquiza'),
      ].filter((p) => !REVISADOS.includes(p.id)),
    ),
}))

const abrir = () =>
  render(
    <MemoryRouter>
      <PermisosPage />
    </MemoryRouter>,
  )

it('RF-085 · muestra solo los permisos del servicio elegido', async () => {
  abrir()
  expect(await screen.findByRole('heading', { name: '3 permisos por revisar' })).toBeInTheDocument()
  const a = screen.getByRole('region', { name: 'Negocio a' })
  const b = screen.getByRole('region', { name: 'Negocio b' })
  expect(screen.getByRole('heading', { name: 'Jardín' })).toBeInTheDocument()
  expect(screen.getByText('Permiso 1')).toBeInTheDocument()
  expect(screen.queryByText('Permiso 2')).toBeNull()

  // El segundo negocio empieza cerrado.
  expect(within(b).queryByRole('button', { name: /Taquiza/ })).toBeNull()
  await userEvent.click(within(b).getByRole('button', { name: /Negocio b/ }))
  await userEvent.click(within(b).getByRole('button', { name: /Taquiza/ }))
  expect(screen.getByText('Permiso 3')).toBeInTheDocument()
  expect(screen.queryByText('Permiso 1')).toBeNull()

  await userEvent.click(within(a).getByRole('button', { name: /Negocio a/ }))
  expect(within(a).queryByRole('button', { name: /Jardín/ })).toBeNull()
})

it('RF-085 · al terminar un servicio pasa al que sigue del mismo negocio', async () => {
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: 'Aprobar' }))
  expect(await screen.findByRole('heading', { name: 'Salón' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: '2 permisos por revisar' })).toBeInTheDocument()
})
