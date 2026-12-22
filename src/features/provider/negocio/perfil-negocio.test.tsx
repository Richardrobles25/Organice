import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from './api'
import { PerfilNegocioPage } from './PerfilNegocioPage'

// RF-059 · Logo y portada: cómo se suben, quitar y deshacer.

vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))
vi.mock('../inicio/MarcoProveedor', () => ({
  MarcoProveedor: ({ children }: { children: (n: { id: string }) => unknown }) =>
    children({ id: 'p1' }),
}))
vi.mock('../catalogo/api', () => ({ leerCatalogo: () => Promise.resolve([]) }))
vi.mock('./api')

const CLIENTE = vi.hoisted(() => ({}))
const PORTADA = { id: 'm1', url: 'https://ejemplo.test/portada.webp' }

const perfil = {
  nombre: 'Eventos Ricardo',
  descripcion: '',
  historia: '',
  anio: '',
  estado: 'Nayarit',
  municipio: 'Tepic',
  colonia: '',
  cobertura: '',
  whatsapp: '',
  telefono: '',
  correo: '',
  redes: {},
}

function abrir(portada: api.ImagenNegocio | null) {
  vi.mocked(api.leerPerfil).mockResolvedValue({
    perfil,
    slug: 'eventos-ricardo',
    logo: null,
    portada,
  })
  render(
    <MemoryRouter>
      <PerfilNegocioPage />
    </MemoryRouter>,
  )
}

describe('Perfil del negocio · logo y portada', () => {
  beforeEach(() => vi.resetAllMocks())

  it('sin imágenes, invita a arrastrarlas y no ofrece quitarlas', async () => {
    abrir(null)
    expect(await screen.findByText(/Arrastra aquí tu foto de portada/)).toBeVisible()
    expect(screen.getByText(/Arrastra tu logo al círculo/)).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Quitar/ })).not.toBeInTheDocument()
  })

  it('quita la portada y se puede deshacer', async () => {
    abrir(PORTADA)
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar portada' }))
    expect(api.quitarImagen).toHaveBeenCalledWith(CLIENTE, 'p1', 'portada')
    expect(await screen.findByText('Quitamos tu portada.')).toBeInTheDocument()
    expect(screen.queryByAltText('Portada')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(api.ponerImagen).toHaveBeenCalledWith(CLIENTE, 'p1', 'portada', PORTADA.url)
    expect(await screen.findByAltText('Portada')).toBeInTheDocument()
  })

  it('si no se pudo quitar, la deja y lo avisa', async () => {
    vi.mocked(api.quitarImagen).mockRejectedValue(new Error('red'))
    abrir(PORTADA)
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar portada' }))
    expect(await screen.findByText('No pudimos quitar la imagen.')).toBeInTheDocument()
    expect(screen.getByAltText('Portada')).toBeInTheDocument()
  })

  it('abre su perfil como lo ve un cliente y dice qué pasa mientras falta algo (RF-127)', async () => {
    abrir(null)
    expect(await screen.findByRole('link', { name: 'Ver mi perfil como cliente' })).toHaveAttribute(
      'href',
      '/negocio/eventos-ricardo',
    )
    expect(screen.getByText('Mientras tanto salen tus iniciales.')).toBeVisible()
    expect(screen.getByText('Mientras tanto sale una foto de tus servicios.')).toBeVisible()
  })

  it('si un texto lleva un dato de contacto, dice cuál', async () => {
    vi.mocked(api.guardarPerfil).mockRejectedValue({
      code: '22023',
      message: 'La descripción no puede llevar teléfonos',
    })
    abrir(null)
    await userEvent.click(await screen.findByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('La descripción no puede llevar teléfonos.')).toBeInTheDocument()
  })
})
