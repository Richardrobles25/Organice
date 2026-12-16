import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import type { TurnoDia } from './api'
import { estadoPorDia } from './estados'

const DIA = '2031-03-10'
const turno = (day: string, id: string, state: TurnoDia['state']): TurnoDia => ({
  day,
  shift_id: id,
  shift_name: id === 'm' ? 'Matutino' : 'Vespertino',
  start_time: id === 'm' ? '10:00:00' : '18:00:00',
  end_time: id === 'm' ? '15:00:00' : '01:00:00',
  state,
})

const negocio = {
  id: 'p1',
  name: 'Salón Uno',
  description: 'Un salón con jardín.',
  colonia: 'Centro',
  time_zone: 'America/Mazatlan',
  rating_avg: '4.80',
  premium_badge: false,
  deposit_pct: 30,
  requires_deposit_to_book: true,
  cancellation_policy: null,
}
const servicio = {
  id: 's1',
  name: 'Renta del salón',
  description: null,
  kind: 'principal',
  capacity_max: 250,
  duration_min: 360,
  included_items: ['Mesas y sillas'],
  deposit_pct: null,
  requires_deposit: null,
  categories: { slug: 'salones' },
  prices: [
    { amount: '18000', unit: 'fijo' },
    { amount: '14000', unit: 'fijo' },
  ],
  service_addons: [],
}

function abrir(ruta: string, datos: { providers: unknown }) {
  const filas: Record<string, unknown> = {
    providers: datos.providers,
    services: [servicio],
    media: [{ id: 'f1', url: 'https://fotos.test/1.jpg', service_id: 's1' }],
  }
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve({
      data:
        nombre === 'service_calendar' ? [turno(DIA, 'm', 'ocupado'), turno(DIA, 'v', 'libre')] : [],
      error: null,
    }),
  )
  const from = vi.fn((tabla: string) => {
    const consulta: Record<string, unknown> = {
      then: (listo: (r: unknown) => unknown) => listo({ data: filas[tabla], error: null }),
      maybeSingle: () => Promise.resolve({ data: filas[tabla], error: null }),
    }
    for (const m of ['select', 'eq', 'order']) consulta[m] = () => consulta
    return consulta
  })
  const client = {
    rpc,
    from,
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [ruta] })} />
    </AuthProvider>,
  )
  return rpc
}

describe('RF-021 · color de cada día', () => {
  it('distingue libre, un turno, apartado y no disponible', () => {
    expect(
      estadoPorDia([
        turno('a', 'm', 'libre'),
        turno('a', 'v', 'libre'),
        turno('b', 'm', 'libre'),
        turno('b', 'v', 'ocupado'),
        turno('c', 'm', 'ocupado'),
        turno('c', 'v', 'cerrado'),
        turno('d', 'm', 'pasado'),
      ]),
    ).toEqual({ a: 'available', b: 'partial', c: 'busy', d: 'unavailable' })
  })
})

describe('RF-020 · ficha', () => {
  it('enseña el negocio y deja elegir un turno libre de la fecha buscada', async () => {
    const rpc = abrir(`/negocio/salon-uno?categoria=salones&fecha=${DIA}`, { providers: negocio })

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Salón Uno')
    expect(screen.getByText('Mesas y sillas')).toBeInTheDocument()
    expect(screen.getAllByText('$14,000', { selector: 'strong' }).length).toBeGreaterThan(0)
    expect(screen.getByText('El precio cambia según la fecha.')).toBeInTheDocument()
    expect(screen.getByText(/anticipo del 30%/)).toBeInTheDocument()
    // Anticipo y saldo salen del precio real.
    expect(screen.getByText('$4,200')).toBeInTheDocument()
    expect(screen.getByText('$9,800')).toBeInTheDocument()
    // Lo que todavía no es real va marcado.
    expect(screen.getByRole('heading', { name: 'Reseñas Ejemplo' })).toBeInTheDocument()
    // El calendario se pide un instante después de pintar la ficha.
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('service_calendar', {
        p_service: 's1',
        p_from: '2031-03-01',
        p_to: '2031-04-30',
      }),
    )

    expect(await screen.findByRole('button', { name: /Matutino.*Apartado/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /Vespertino.*Libre/ }))
    expect(screen.getByRole('link', { name: /10\/03\/2031 · vespertino/ })).toBeInTheDocument()
  })

  it('RF-031 · "Apartar fecha" lleva a apartar con el servicio, turno, fecha e invitados', async () => {
    abrir(`/negocio/salon-uno?categoria=salones&fecha=${DIA}&invitados=120`, { providers: negocio })
    const enlace = () => screen.getByRole('link', { name: 'Apartar fecha' })

    // Sin turno todavía: avisa qué falta y no sale de la ficha.
    await userEvent.click(await screen.findByRole('button', { name: 'Apartar fecha' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Elige un turno en el calendario')
    expect(enlace()).toHaveAttribute('href', '#disponibilidad')

    await userEvent.click(await screen.findByRole('button', { name: /Vespertino.*Libre/ }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(enlace()).toHaveAttribute(
      'href',
      `/reservar?servicio=s1&turno=v&fecha=${DIA}&invitados=120`,
    )

    // El botón va a la misma dirección; sin sesión, reservas manda a iniciar sesión.
    await userEvent.click(screen.getByRole('button', { name: 'Apartar fecha' }))
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
  })

  it('en la app publicada no enseña datos inventados', async () => {
    vi.stubEnv('DEV', false)
    try {
      abrir('/negocio/salon-uno', { providers: negocio })
      expect(await screen.findByText('Todavía no hay reseñas.')).toBeInTheDocument()
      expect(screen.queryByText('Ejemplo')).not.toBeInTheDocument()
      expect(screen.queryByText(/58 eventos/)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Tour virtual 360°' })).not.toBeInTheDocument()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('abre las fotos en grande', async () => {
    abrir('/negocio/salon-uno', { providers: negocio })
    await userEvent.click(await screen.findByRole('button', { name: 'Ver foto 1 de 1' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('avisa si el negocio no está publicado', async () => {
    abrir('/negocio/nadie', { providers: null })
    expect(
      await screen.findByRole('heading', { name: 'Este negocio no está disponible' }),
    ).toBeInTheDocument()
  })
})
