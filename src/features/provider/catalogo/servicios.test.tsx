import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'

// Bloque B1 · RF-062 · Tus servicios: agrupados por categoría, buscador y filtros de estado.

const SESION = {
  user: { id: 'p1', email: 'jardin@ejemplo.test', user_metadata: { full_name: 'Carmen' } },
} as unknown as Session

const negocio = {
  id: 'n1',
  name: 'Jardín Los Almendros',
  description: null,
  state: 'Nayarit',
  municipality: 'Tepic',
  colonia: null,
  time_zone: 'America/Mazatlan',
  status: 'aprobado',
  submitted_at: '2026-12-01T00:00:00Z',
  categorias: ['salones', 'mobiliario'],
  whatsapp: '+523115550198',
  person_type: 'fisica',
}

const servicio = (
  id: string,
  nombre: string,
  categoria: string,
  estado: string,
  monto: number,
) => ({
  id,
  name: nombre,
  description: '',
  kind: 'principal',
  categoria,
  active: estado === 'publicado',
  capacity_max: null,
  duration_min: null,
  included_items: [],
  deposit_pct: null,
  requires_deposit: null,
  deposit_pct_efectivo: 30,
  requires_deposit_efectivo: true,
  price_from: monto,
  price_unit: 'fijo',
  foto: null,
  tarifas: [],
  estado,
  place: null,
  permit_answers: {},
  created_at: `2026-12-0${id}T00:00:00Z`,
})

function abrir() {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    rpc: vi.fn((nombre: string) =>
      Promise.resolve(
        nombre === 'mi_negocio'
          ? { data: [negocio], error: null }
          : nombre === 'mi_catalogo'
            ? {
                data: [
                  servicio('1', 'Salón · turno noche', 'salones', 'en_revision', 18000),
                  servicio('2', 'Renta de sillas', 'mobiliario', 'publicado', 35),
                  servicio('3', 'Salón · turno día', 'salones', 'borrador', 14000),
                ],
                error: null,
              }
            : { data: [], error: null },
      ),
    ),
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: ['/proveedor/servicios'] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('Tus servicios', () => {
  it('agrupa por categoría y muestra el estado como palabra', async () => {
    abrir()
    expect(await screen.findByRole('heading', { name: 'Salones' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Mobiliario' })).toBeInTheDocument()
    const noche = screen.getByRole('heading', { name: 'Salón · turno noche' }).closest('article')!
    expect(within(noche).getByText('En revisión')).toBeInTheDocument()
    const dia = screen.getByRole('heading', { name: 'Salón · turno día' }).closest('article')!
    expect(within(dia).getByRole('link', { name: 'Continuar' })).toHaveAttribute(
      'href',
      '/proveedor/servicios/nuevo?paso=2&id=3',
    )
  })

  it('busca sin importar acentos y filtra por estado', async () => {
    abrir()
    const buscar = await screen.findByRole('searchbox', { name: 'Buscar en tus servicios' })
    await userEvent.type(buscar, 'salon')
    await waitFor(() => expect(screen.getByText('2 servicios')).toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Renta de sillas' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /En revisión/ }))
    expect(screen.getByText('1 servicio')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(screen.getByText('3 servicios')).toBeInTheDocument()
  })
})
