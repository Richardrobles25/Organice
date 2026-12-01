import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { todayIn } from '@/shared/lib/formato'
import { aDireccion, leerBusqueda, sumarDias, ultimaBusqueda } from './busqueda'

const DIA = '2031-03-10'
const salon = {
  provider_id: '1',
  slug: 'salon-uno',
  name: 'Salón Uno',
  colonia: 'Centro',
  rating_avg: '4.80',
  premium: true,
  capacity_max: 250,
  price_from: '18000.00',
  price_unit: 'fijo',
}

let rpc: ReturnType<typeof vi.fn>

function responder(proveedores: unknown[]) {
  rpc.mockImplementation((nombre: string) =>
    Promise.resolve({
      data:
        nombre === 'search_providers'
          ? proveedores
          : [-2, -1, 0, 1, 2].map((n) => ({
              day: sumarDias(DIA, n),
              free_count: n === 0 ? proveedores.length : 3,
            })),
      error: null,
    }),
  )
}

function abrir(ruta: string) {
  const client = {
    rpc,
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

beforeEach(() => {
  rpc = vi.fn()
  sessionStorage.clear()
})

describe('la búsqueda en la dirección', () => {
  it('descarta fechas pasadas o inexistentes e invitados fuera de rango', () => {
    for (const fecha of ['2020-01-01', '2031-02-30', 'mañana']) {
      expect(leerBusqueda(new URLSearchParams({ fecha })).fecha).toBe('')
    }
    for (const invitados of ['0', '-3', '2.5', '999999']) {
      expect(leerBusqueda(new URLSearchParams({ invitados })).invitados).toBeNull()
    }
    expect(leerBusqueda(new URLSearchParams({ categoria: 'otra' })).categoria).toBe('salones')
    expect(leerBusqueda(new URLSearchParams({ fecha: todayIn() })).fecha).toBe(todayIn())
  })

  it('ida y vuelta', () => {
    const b = { categoria: 'catering' as const, fecha: DIA, invitados: 120 }
    expect(leerBusqueda(new URLSearchParams(aDireccion(b).split('?')[1]))).toEqual(b)
  })
})

describe('RF-013 · resultados', () => {
  it('pide a la base solo lo libre ese día y muestra las tarjetas', async () => {
    responder([salon])
    abrir(`/buscar?categoria=salones&fecha=${DIA}&invitados=150`)

    expect(await screen.findByRole('link', { name: 'Salón Uno' })).toHaveAttribute(
      'href',
      '/proveedor/salon-uno',
    )
    expect(rpc).toHaveBeenCalledWith('search_providers', {
      p_date: DIA,
      p_guests: 150,
      p_category: 'salones',
    })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Salones libres el 10 de marzo',
    )
    expect(screen.getByText('1 resultado')).toBeInTheDocument()
    expect(screen.getByText('Hasta 250 invitados · Centro')).toBeInTheDocument()
    expect(screen.getByText('$18,000')).toBeInTheDocument()
    // La búsqueda queda guardada para volver a ella.
    expect(ultimaBusqueda()).toEqual({ categoria: 'salones', fecha: DIA, invitados: 150 })
  })

  it('sin disponibilidad ofrece las fechas cercanas', async () => {
    responder([])
    const router = abrir(`/buscar?categoria=salones&fecha=${DIA}&invitados=150`)

    expect(await screen.findByText(/hay opciones cerca/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: '11/03/2031, 3 libres' }))
    expect(router.state.location.search).toContain('fecha=2031-03-11')
  })

  it('avisa si falla y deja reintentar', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'sin red' } })
    abrir(`/buscar?categoria=salones&fecha=${DIA}&invitados=150`)
    expect(await screen.findByText('No pudimos buscar')).toBeInTheDocument()
    responder([salon])
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('link', { name: 'Salón Uno' })).toBeInTheDocument()
  })

  it('sin fecha no consulta nada', () => {
    abrir('/buscar')
    expect(screen.getByText(/Elige la fecha y el número de invitados/)).toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('RF-013 · buscador del inicio', () => {
  it('pide la fecha y los invitados, y lleva a los resultados', async () => {
    responder([salon])
    const router = abrir('/')
    const buscar = screen.getByRole('button', { name: 'Buscar' })

    await userEvent.click(buscar)
    expect(screen.getByRole('alert')).toHaveTextContent('Elige la fecha')

    await userEvent.click(screen.getByRole('button', { name: /¿Cuándo/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    const dia = screen
      .getAllByRole('button', { name: /^15 de / })
      .find((b) => !b.hasAttribute('disabled'))!
    await userEvent.click(dia)
    // Se muestra como DD/MM/AAAA.
    expect(screen.getByRole('button', { name: /¿Cuándo/ })).toHaveTextContent(/^15\/\d{2}\/\d{4}$/)

    await userEvent.click(buscar)
    expect(screen.getByRole('alert')).toHaveTextContent('cuántos invitados')

    await userEvent.type(screen.getByRole('spinbutton'), '80')
    await userEvent.click(buscar)
    expect(router.state.location.pathname).toBe('/buscar')
    expect(router.state.location.search).toMatch(
      /categoria=salones&fecha=\d{4}-\d{2}-15&invitados=80/,
    )
  })
})
