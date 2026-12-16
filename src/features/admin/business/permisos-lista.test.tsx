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

const { CLIENTE } = vi.hoisted(() => ({ CLIENTE: {} }))
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))
vi.mock('@/features/media', () => ({ VerDocumento: () => <button>Ver documento</button> }))
vi.mock('./MarcoAdmin', () => ({ MarcoAdmin: ({ children }: { children: unknown }) => children }))
vi.mock('./api', () => ({
  revisarPermiso: vi.fn(),
  leerPermisosPorRevisar: () =>
    Promise.resolve([
      permiso('1', 'a', 'Jardín'),
      permiso('2', 'a', 'Salón'),
      permiso('3', 'b', 'Taquiza'),
    ]),
}))

it('RF-085 · abre el primer negocio y deja cerrados los demás', async () => {
  render(
    <MemoryRouter>
      <PermisosPage />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: '3 permisos por revisar' })).toBeInTheDocument()
  const a = screen.getByRole('region', { name: 'Negocio a' })
  const b = screen.getByRole('region', { name: 'Negocio b' })
  expect(within(a).getByRole('heading', { name: 'Jardín' })).toBeInTheDocument()
  expect(within(a).getByText(/2 servicios · 2 permisos/)).toBeInTheDocument()
  expect(within(b).queryByText('Permiso 3')).toBeNull()
  await userEvent.click(within(b).getByRole('button', { name: /Negocio b/ }))
  expect(within(b).getByText('Permiso 3')).toBeInTheDocument()
  await userEvent.click(within(a).getByRole('button', { name: /Negocio a/ }))
  expect(within(a).queryByText('Permiso 1')).toBeNull()
})
