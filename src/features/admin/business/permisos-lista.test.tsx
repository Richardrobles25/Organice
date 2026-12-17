import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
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

const { CLIENTE, revisar, comprobar, guardarDatos, leerFotos, decidirFotos } = vi.hoisted(() => ({
  CLIENTE: {},
  leerFotos: vi.fn(),
  decidirFotos: vi.fn(),
  revisar: vi.fn(),
  comprobar: vi.fn(),
  guardarDatos: vi.fn(),
}))
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))
vi.mock('@/features/media', () => ({
  VisorFotos: () => null,
  VerDocumento: () => <button>Ver en grande</button>,
  VistaDocumento: ({ titulo }: { titulo: string }) => <img alt={titulo} />,
}))
vi.mock('../fotos/api', async (original) => ({
  ...(await original<typeof import('../fotos/api')>()),
  leerFotosPorRevisar: leerFotos,
  revisarFotos: decidirFotos,
}))
vi.mock('./MarcoAdmin', () => ({ MarcoAdmin: ({ children }: { children: unknown }) => children }))
vi.mock('./EnlaceQr', () => ({ EnlaceQr: () => <span>QR</span> }))
vi.mock('./api', () => ({
  revisarPermiso: revisar,
  comprobarPermiso: comprobar,
  guardarDatosPermiso: guardarDatos,
  leerPermisosPorRevisar: () =>
    Promise.resolve([
      permiso('1', 'a', 'Jardín'),
      permiso('2', 'a', 'Salón'),
      permiso('3', 'b', 'Taquiza'),
    ]),
}))

const BIEN = {
  folio: 'LF-12',
  titular: 'Negocio Uno',
  vence: '2027-12-31',
  vencido: false,
  negocio: 'Negocio Uno',
  dueno: 'Carmen López',
  repetido: [] as string[],
}
beforeEach(() => {
  leerFotos.mockReset().mockResolvedValue([])
  decidirFotos.mockReset()
  comprobar.mockReset().mockResolvedValue(BIEN)
  guardarDatos.mockReset()
})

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

it('RF-085 · compara nombre, folio y vigencia', async () => {
  await abrir()
  await elegirPrimero()
  expect(await screen.findByText('Vigente hasta el 31/12/2027')).toBeInTheDocument()
  expect(screen.getByText('Coincide con el negocio')).toBeInTheDocument()
  expect(screen.getByText('Ningún otro negocio lo usó')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Aprobar permiso' })).toBeEnabled()
})

it('RF-085 · dice lo que no cuadra y no deja aprobar lo vencido', async () => {
  comprobar.mockResolvedValue({
    ...BIEN,
    titular: 'Otra Persona',
    vence: '2026-01-31',
    vencido: true,
    repetido: ['Salón Dos'],
  })
  await abrir()
  await elegirPrimero()
  expect(await screen.findByText('Venció el 31/01/2026')).toBeInTheDocument()
  expect(screen.getByText('No coincide con Negocio Uno ni con Carmen López')).toBeInTheDocument()
  expect(screen.getByText('También lo usó Salón Dos')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Aprobar permiso' })).toBeDisabled()
  await userEvent.click(screen.getByRole('radio', { name: /Pedir corrección/ }))
  await userEvent.type(screen.getByRole('textbox', { name: /corregir/ }), 'Está vencido')
  expect(screen.getByRole('button', { name: 'Pedir corrección' })).toBeEnabled()
})

it('RF-085 · si el proveedor no escribió los datos, se capturan ahí mismo', async () => {
  comprobar.mockResolvedValue({ ...BIEN, folio: null, titular: null, vence: null })
  guardarDatos.mockResolvedValue({ ...BIEN, vence: null })
  await abrir()
  await elegirPrimero()
  await userEvent.type(await screen.findByRole('textbox', { name: 'Folio o número' }), 'LF-12')
  await userEvent.type(screen.getByRole('textbox', { name: 'A nombre de' }), 'Negocio Uno')
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Pon cuándo vence o marca que no vence.')
  await userEvent.click(screen.getByRole('checkbox'))
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar' }))
  expect(await screen.findByText('Sin fecha de vencimiento')).toBeInTheDocument()
  expect(guardarDatos).toHaveBeenCalledWith(CLIENTE, '1', {
    folio: 'LF-12',
    titular: 'Negocio Uno',
    vence: null,
  })
})

const foto = (id: string, servicio: string, nombre: string, primera: boolean) => ({
  id,
  url: `https://fotos.test/${id}.webp`,
  seccion: null,
  principal: false,
  subida: '2026-12-13T18:00:00Z',
  negocio: 'a',
  nombre_negocio: 'Negocio a',
  servicio,
  nombre_servicio: nombre,
  primera,
})

it('RF-094 · las fotos de un servicio nuevo se aprueban junto con sus permisos', async () => {
  leerFotos.mockResolvedValue([
    foto('f1', 's1', 'Jardín', true),
    foto('f2', 's1', 'Jardín', true),
    // Ya publicado: va en la cola de Fotos.
    foto('f3', 's9', 'Terraza', false),
    // Sin permisos pendientes, pero todavía sin publicar.
    foto('f4', 's2', 'Alberca', true),
  ])
  render(
    <MemoryRouter>
      <PermisosPage />
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Permisos · 5' })
  await userEvent.click(screen.getByRole('button', { name: /^Negocio a.*2 permisos y 3 fotos/ }))
  expect(screen.queryByText('Terraza')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^Fotos\s*1 foto/ })).toBeInTheDocument()

  // Al aprobar el permiso sigue con las fotos del mismo servicio.
  await userEvent.click(screen.getByRole('button', { name: 'Permiso 1' }))
  await userEvent.click(screen.getByRole('button', { name: 'Aprobar permiso' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Aprobar 2 fotos' }))
  expect(decidirFotos).toHaveBeenCalledWith(CLIENTE, ['f1', 'f2'], 'aprobado', '')
  expect(await viendo('Permiso 2')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Aprobaste 2 fotos de Jardín.')
})
