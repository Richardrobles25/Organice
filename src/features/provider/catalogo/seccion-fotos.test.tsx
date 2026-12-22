import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Foto } from './api'
import { SeccionFotos } from './SeccionFotos'

// Bloque B1 · RF-060 · Fotos por sección, portada y límites.

const nube = vi.hoisted(() => ({ fotos: [] as unknown[], acomodar: vi.fn(), quitar: vi.fn() }))
const leer = () => nube.fotos as Foto[]
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: {} }) }))
vi.mock('./api', () => ({
  fotosDelServicio: async () => nube.fotos,
  agregarFoto: vi.fn(),
  hacerPrincipal: async (_c: unknown, _s: string, id: string) => {
    nube.fotos = leer().map((x) => ({ ...x, principal: x.id === id }))
  },
  acomodarFotos: async (_c: unknown, _a: Foto[], ahora: Foto[]) => {
    nube.acomodar()
    nube.fotos = ahora
  },
  quitarFoto: async (_c: unknown, foto: Foto) => {
    nube.quitar()
    nube.fotos = leer().filter((x) => x.id !== foto.id)
  },
}))

const alError = vi.fn()
function Prueba({ publicado = false }) {
  const [fotos, setFotos] = useState(leer())
  return (
    <SeccionFotos
      negocio="n"
      servicio="s"
      categoria="salones"
      publicado={publicado}
      fotos={fotos}
      alCambiar={setFotos}
      alError={alError}
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  nube.fotos = ['a', 'b', 'c'].map((id, i) => ({
    id,
    url: `https://fotos.test/${id}.webp`,
    principal: i === 0,
    seccion: null,
    posicion: i,
    estado: i === 0 ? 'aprobado' : i === 1 ? 'pendiente' : 'rechazado',
    nota: i === 2 ? 'Sale borrosa' : null,
  }))
})

describe('RF-060 · fotos por sección', () => {
  it('pone una foto en una sección sugerida y en una propia', async () => {
    render(<Prueba />)
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Sección de la foto 2' }),
      'Cocina',
    )
    const cocina = await screen.findByRole('region', { name: 'Cocina' })
    expect(within(cocina).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('region', { name: 'Más fotos' })).toBeInTheDocument()

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Sección de la foto 3' }),
      'Otra…',
    )
    // La lista no desaparece: con elegir otra opción se regresa.
    const lista = screen.getByRole('combobox', { name: 'Sección de la foto 3' })
    await userEvent.selectOptions(lista, 'Sin sección')
    expect(screen.queryByRole('textbox')).toBeNull()
    await userEvent.selectOptions(lista, 'Otra…')
    const nombre = screen.getByRole('textbox', { name: 'Nombre de la sección' })
    await userEvent.type(nombre, '311 555 0199{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent(/no puede llevar teléfonos/)
    await userEvent.clear(nombre)
    await userEvent.type(nombre, 'terraza{Enter}')
    expect(await screen.findByRole('region', { name: 'Terraza' })).toBeInTheDocument()
    await waitFor(() => expect(leer().map((x) => x.seccion)).toContain('Terraza'))
  })

  it('RF-094 · dice cuáles están en revisión y por qué no se aprobó una', () => {
    render(<Prueba />)
    expect(screen.getAllByText('Por aprobar')).toHaveLength(1)
    expect(screen.getByText('Tienes 1 foto por aprobar')).toBeInTheDocument()
    expect(screen.getByText('No aprobada')).toBeInTheDocument()
    expect(screen.getByText('Sale borrosa')).toBeInTheDocument()
  })

  it('cambia la portada', async () => {
    render(<Prueba />)
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar portada' }))
    await userEvent.click(screen.getByRole('button', { name: 'Usar la foto 3 como portada' }))
    expect(screen.getByAltText('Portada del servicio')).toHaveAttribute(
      'src',
      'https://fotos.test/c.webp',
    )
    await waitFor(() => expect(leer().find((x) => x.principal)?.id).toBe('c'))
  })

  it('cambia el orden sin arrastrar, desde la foto en grande', async () => {
    render(<Prueba />)
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto 3 en grande' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mover antes' }))
    // El visor sigue en la misma foto, ahora en su lugar nuevo.
    expect(screen.getByRole('dialog', { name: 'Foto 2 de 3' })).toBeInTheDocument()
    await waitFor(() => expect(leer().map((x) => x.id)).toEqual(['a', 'c', 'b']))
  })

  it('una foto quitada sin querer regresa igual con "Deshacer"', async () => {
    const { unmount } = render(<Prueba />)
    const antes = leer()
    await userEvent.click(screen.getByRole('button', { name: 'Quitar foto 1' }))
    await userEvent.click(screen.getByRole('button', { name: 'Quitar foto 1' }))
    expect(screen.getByText('Quitaste 2 fotos')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer todas' }))
    expect(await screen.findByRole('button', { name: 'Ver foto 3 en grande' })).toBeInTheDocument()
    unmount()
    expect(nube.quitar).not.toHaveBeenCalled()
    expect(leer()).toEqual(antes)
  })

  it('si se sale de la pantalla, la foto quitada sí se borra', async () => {
    const { unmount } = render(<Prueba />)
    await userEvent.click(screen.getByRole('button', { name: 'Quitar foto 2' }))
    unmount()
    await waitFor(() => expect(leer().map((x) => x.id)).toEqual(['a', 'c']))
  })

  it('un servicio publicado no se queda con menos de 3; en borrador sí se puede quitar', async () => {
    const { unmount } = render(<Prueba publicado />)
    await userEvent.click(screen.getByRole('button', { name: 'Quitar foto 1' }))
    expect(alError).toHaveBeenCalledWith(expect.stringMatching(/al menos 3 fotos/))
    expect(nube.quitar).not.toHaveBeenCalled()
    unmount()

    render(<Prueba />)
    await userEvent.click(screen.getByRole('button', { name: 'Quitar foto 1' }))
    // Mientras se puede deshacer no se borra nada.
    expect(screen.queryByRole('button', { name: 'Ver foto 3 en grande' })).toBeNull()
    expect(nube.quitar).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    // Era la portada: la siguiente toma su lugar.
    await waitFor(() =>
      expect(leer().map((x) => [x.id, x.principal])).toEqual([
        ['b', true],
        ['c', false],
      ]),
    )
  })
})
