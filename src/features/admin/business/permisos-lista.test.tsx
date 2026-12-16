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

const { CLIENTE, revisar } = vi.hoisted(() => ({ CLIENTE: {}, revisar: vi.fn() }))
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))
vi.mock('@/features/media', () => ({
  VerDocumento: () => <button>Ver en grande</button>,
  VistaDocumento: ({ titulo }: { titulo: string }) => <img alt={titulo} />,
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
  await screen.findByRole('heading', { name: 'Permisos · 3' })
}
async function elegirPrimero() {
  await userEvent.click(screen.getByRole('button', { name: /^Negocio a/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Permiso 1' }))
}
const viendo = (nombre: string) => screen.findByRole('img', { name: nombre })

it('RF-085 · empieza en blanco, y vuelve a estarlo al cerrar el negocio', async () => {
  await abrir()
  expect(screen.getByText(/Elige un permiso de la lista/)).toBeInTheDocument()
  expect(screen.queryByRole('img')).toBeNull()
  const b = screen.getByRole('region', { name: 'Negocio b' })
  expect(within(b).queryByRole('button', { name: 'Permiso 3' })).toBeNull()
  await userEvent.click(within(b).getByRole('button', { name: /^Negocio b/ }))
  expect(within(b).getByRole('heading', { name: /Taquiza/ })).toBeInTheDocument()
  await userEvent.click(within(b).getByRole('button', { name: 'Permiso 3' }))
  expect(await viendo('Permiso 3')).toBeInTheDocument()
  await userEvent.click(within(b).getByRole('button', { name: /^Negocio b/ }))
  expect(screen.queryByRole('img')).toBeNull()
})

it('RF-085 · busca sin acentos', async () => {
  await abrir()
  await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar permisos' }), 'jardin')
  expect(screen.getByRole('heading', { name: 'Permisos · 1' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Permiso 1' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Negocio b' })).toBeNull()
})

it('RF-085 · al decidir pasa solo al siguiente, también de otro negocio', async () => {
  await abrir()
  await elegirPrimero()
  await userEvent.click(screen.getByRole('button', { name: 'Aprobar permiso' }))
  expect(revisar).toHaveBeenLastCalledWith(CLIENTE, '1', 'aprobado', '')
  expect(await viendo('Permiso 2')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Aprobaste "Permiso 1" de Negocio a.')

  await userEvent.click(screen.getByRole('radio', { name: /Pedir corrección/ }))
  const enviar = screen.getByRole('button', { name: 'Pedir corrección' })
  expect(enviar).toBeDisabled()
  await userEvent.type(screen.getByRole('textbox'), 'Está vencido')
  await userEvent.click(enviar)
  expect(revisar).toHaveBeenLastCalledWith(CLIENTE, '2', 'correcciones', 'Está vencido')
  expect(await viendo('Permiso 3')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Aprobar permiso' }))
  expect(await screen.findByText('No hay permisos por revisar.')).toBeInTheDocument()
})

it('RF-085 · si falla al aprobar, lo dice y no avanza', async () => {
  revisar.mockRejectedValueOnce(new Error('No se pudo guardar.'))
  await abrir()
  await elegirPrimero()
  await userEvent.click(screen.getByRole('button', { name: 'Aprobar permiso' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar.')
  expect(await viendo('Permiso 1')).toBeInTheDocument()
})
