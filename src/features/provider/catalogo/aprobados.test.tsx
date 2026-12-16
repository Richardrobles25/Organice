import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Servicio } from './api'
import { hayServiciosAprobados } from './aprobados'
import { ServiciosAprobados } from './ServiciosAprobados'

const { estado, CLIENTE } = vi.hoisted(() => {
  const estado = { avisos: [] as unknown[], marcados: [] as string[], negocio: 'aprobado' }
  const from = () => {
    const q: Record<string, unknown> = {
      then: (listo: (r: unknown) => void) => listo({ data: estado.avisos, error: null }),
    }
    for (const m of ['select', 'eq', 'is', 'update']) q[m] = () => q
    q.in = (_: string, ids: string[]) => {
      estado.marcados.push(...ids)
      return q
    }
    return q
  }
  const rpc = () => Promise.resolve({ data: [{ id: 'n1', status: estado.negocio }], error: null })
  return { estado, CLIENTE: { from, rpc } }
})
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))
vi.mock('@/features/notifications', async () => {
  const { createContext } = await import('react')
  return { AvisarCambio: createContext(() => undefined) }
})

const servicio = (id: string, nombre: string, e = 'publicado') =>
  ({ id, nombre, estado: e, foto: null }) as Servicio
const SERVICIOS = [
  servicio('s1', 'Terraza'),
  servicio('s2', 'Banquete'),
  servicio('s3', 'Sillas'),
  servicio('s4', 'Jardín', 'borrador'),
]
const aviso = (id: string, de: string) => ({ id, data: { servicio_id: de } })

function abrir(ruta = '/s') {
  const router = createMemoryRouter(
    [{ path: '/s', element: <ServiciosAprobados servicios={SERVICIOS} /> }],
    { initialEntries: [ruta] },
  )
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  estado.avisos = []
  estado.marcados = []
  estado.negocio = 'aprobado'
})

describe('RF-085 · servicios aprobados', () => {
  it('felicita por uno y deja el aviso como leído', async () => {
    estado.avisos = [aviso('a1', 's1')]
    abrir()
    expect(
      await screen.findByRole('heading', { name: '¡Tu servicio fue aprobado!' }),
    ).toBeInTheDocument()
    await waitFor(() => expect(estado.marcados).toEqual(['a1']))
    await userEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  it('junta varios en una sola felicitación, sin los que ya no están publicados', async () => {
    estado.avisos = [aviso('a1', 's1'), aviso('a2', 's2'), aviso('a3', 's4')]
    abrir()
    expect(
      await screen.findByRole('heading', { name: '¡Aprobamos 2 servicios!' }),
    ).toBeInTheDocument()
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(2)
    await waitFor(() => expect(estado.marcados).toEqual(['a1', 'a2', 'a3']))
  })

  it('desde la campana felicita aunque el aviso ya esté leído, y limpia el enlace', async () => {
    const router = abrir('/s?aprobado=s3')
    expect(await screen.findByText('Sillas')).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(screen.getByText('Sillas')).toBeInTheDocument()
  })

  it('al iniciar sesión solo cuenta si hay avisos y el negocio sigue aprobado', async () => {
    expect(await hayServiciosAprobados(CLIENTE as never)).toBe(false)
    estado.avisos = [aviso('a1', 's1')]
    expect(await hayServiciosAprobados(CLIENTE as never)).toBe(true)
    estado.negocio = 'suspendido'
    expect(await hayServiciosAprobados(CLIENTE as never)).toBe(false)
    expect(await hayServiciosAprobados({} as never)).toBe(false)
  })
})
