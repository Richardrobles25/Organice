import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import type { FotoPorRevisar } from './api'
import { FotosPage } from './FotosPage'

const foto = (id: string, negocio: string, servicio: string | null) =>
  ({
    id,
    url: `https://fotos.test/${id}.webp`,
    seccion: 'Cocina',
    principal: false,
    subida: '2026-12-12T18:00:00Z',
    negocio,
    nombre_negocio: `Negocio ${negocio}`,
    servicio,
    nombre_servicio: servicio && `Salón ${servicio}`,
  }) as FotoPorRevisar

const { rpc, cliente } = vi.hoisted(() => {
  const rpc = vi.fn()
  return { rpc, cliente: { rpc } }
})
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: cliente }) }))
vi.mock('../business/MarcoAdmin', () => ({
  MarcoAdmin: ({ children }: { children: unknown }) => children,
}))

let error: { message: string } | null
beforeEach(() => {
  error = null
  rpc.mockReset().mockImplementation((nombre: string) =>
    Promise.resolve(
      nombre === 'admin_fotos'
        ? {
            data: [
              foto('1', 'a', 's1'),
              foto('2', 'a', 's1'),
              foto('3', 'b', null),
              // De un servicio nuevo: se revisa en Permisos, no aquí.
              { ...foto('4', 'a', 's4'), primera: true },
            ],
            error: null,
          }
        : { data: null, error },
    ),
  )
})

async function abrir() {
  render(
    <MemoryRouter>
      <FotosPage />
    </MemoryRouter>,
  )
  await userEvent.click(await screen.findByRole('button', { name: /^Negocio a/ }))
  await userEvent.click(screen.getByRole('button', { name: /^Salón s1/ }))
}

it('RF-094 · aprueba todas las de un servicio y pasa al siguiente', async () => {
  await abrir()
  await userEvent.click(screen.getByRole('button', { name: 'Aprobar 2 fotos' }))
  expect(rpc).toHaveBeenLastCalledWith('admin_revisar_fotos', {
    p_fotos: ['1', '2'],
    p_decision: 'aprobado',
    p_nota: null,
  })
  expect(
    await screen.findByRole('heading', { name: 'Logo y portada del negocio' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Fotos · 1' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Aprobaste 2 fotos de Salón s1.')
})

it('RF-094 · rechaza solo las marcadas, con motivo', async () => {
  await abrir()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Foto 1' }))
  await userEvent.click(screen.getByRole('radio', { name: /No aprobar/ }))
  const enviar = screen.getByRole('button', { name: 'No aprobar 1 foto' })
  expect(enviar).toBeDisabled()
  await userEvent.type(screen.getByRole('textbox', { name: /Por qué/ }), 'Trae un teléfono')
  await userEvent.click(enviar)
  expect(rpc).toHaveBeenLastCalledWith('admin_revisar_fotos', {
    p_fotos: ['2'],
    p_decision: 'rechazado',
    p_nota: 'Trae un teléfono',
  })
  // La otra sigue por revisar.
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Aprobar 1 foto' })).toBeInTheDocument(),
  )
})

it('RF-094 · si la base no deja, lo dice y conserva lo escrito', async () => {
  error = { message: 'Tu rol no permite esto' }
  await abrir()
  await userEvent.click(screen.getByRole('button', { name: 'Aprobar 2 fotos' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Tu rol no permite esto')
  expect(screen.getByRole('button', { name: 'Aprobar 2 fotos' })).toBeInTheDocument()
})
