import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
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

const { CLIENTE, revisar } = vi.hoisted(() => ({ CLIENTE: {}, revisar: vi.fn() }))
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))
vi.mock('@/features/media', () => ({
  VerDocumento: () => <button>Ver documento</button>,
  VisorDocumento: ({ titulo, pie }: { titulo: string; pie: ReactNode }) => (
    <div role="dialog" aria-label={titulo}>
      {pie}
    </div>
  ),
}))
vi.mock('./MarcoAdmin', () => ({ MarcoAdmin: ({ children }: { children: unknown }) => children }))
vi.mock('./api', () => ({
  revisarPermiso: revisar,
  leerPermisosPorRevisar: () =>
    Promise.resolve([
      permiso('1', 'a', 'Jardín'),
      permiso('2', 'a', 'Salón'),
      permiso('3', 'b', 'Taquiza'),
    ]),
}))

async function abrir() {
  render(
    <MemoryRouter>
      <PermisosPage />
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: '3 permisos por revisar de 2 negocios' })
}

it('RF-085 · los negocios empiezan cerrados y se abren con sus servicios', async () => {
  await abrir()
  const a = screen.getByRole('region', { name: 'Negocio a' })
  expect(within(a).getByText(/2 servicios · 2 permisos/)).toBeInTheDocument()
  expect(screen.queryByText('Permiso 1')).toBeNull()
  await userEvent.click(within(a).getByRole('button', { name: /^Negocio a/ }))
  expect(within(a).getByRole('heading', { name: 'Jardín' })).toBeInTheDocument()
  expect(within(a).getByText('Permiso 1')).toBeInTheDocument()
})

it('RF-085 · busca sin acentos y abre el negocio si es el único', async () => {
  await abrir()
  await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar permisos' }), 'jardin')
  expect(
    screen.getByRole('heading', { name: '1 permiso por revisar de 1 negocio' }),
  ).toBeInTheDocument()
  expect(screen.getByText('Permiso 1')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Negocio b' })).toBeNull()
})

it('RF-085 · revisa en orden: decide y pasa solo al siguiente', async () => {
  await abrir()
  await userEvent.click(screen.getByRole('button', { name: 'Revisar en orden' }))
  const uno = screen.getByRole('dialog', { name: 'Documento 1 de 3' })
  expect(within(uno).getByText('Permiso 1')).toBeInTheDocument()
  await userEvent.click(within(uno).getByRole('button', { name: 'Aprobar' }))
  expect(revisar).toHaveBeenLastCalledWith(CLIENTE, '1', 'aprobado', '')

  const dos = await screen.findByRole('dialog', { name: 'Documento 2 de 3' })
  await userEvent.click(within(dos).getByRole('button', { name: 'Pedir corrección' }))
  await userEvent.type(within(dos).getByRole('textbox'), 'Está vencido')
  await userEvent.click(within(dos).getByRole('button', { name: 'Enviar al proveedor' }))
  expect(revisar).toHaveBeenLastCalledWith(CLIENTE, '2', 'correcciones', 'Está vencido')

  const tres = await screen.findByRole('dialog', { name: 'Documento 3 de 3' })
  await userEvent.click(within(tres).getByRole('button', { name: 'Terminar' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('Revisaste 2 permisos.')).toBeInTheDocument()
})

it('RF-085 · si falla al aprobar, lo dice y no avanza', async () => {
  revisar.mockRejectedValueOnce(new Error('Ya no está por revisar.'))
  await abrir()
  await userEvent.click(screen.getByRole('button', { name: 'Revisar en orden' }))
  await userEvent.click(screen.getByRole('button', { name: 'Aprobar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Ya no está por revisar.')
  expect(screen.getByRole('dialog', { name: 'Documento 1 de 3' })).toBeInTheDocument()
})
