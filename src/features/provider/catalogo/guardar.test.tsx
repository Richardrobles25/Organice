import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'

// Bloque B1 · RF-063 · Al guardar un servicio siempre se sabe en qué va: qué falta, si está guardando
// y si ya quedó.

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
  categorias: ['espectaculos'],
  whatsapp: '+523115550198',
  person_type: 'fisica',
}
const servicio = {
  id: 's1',
  name: 'DJ',
  description: '',
  kind: 'principal',
  categoria: 'espectaculos',
  active: true,
  capacity_max: null,
  duration_min: null,
  included_items: [],
  deposit_pct: 30,
  requires_deposit: true,
  deposit_pct_efectivo: 30,
  requires_deposit_efectivo: true,
  price_from: 5000,
  price_unit: 'fijo',
  foto: null,
  tarifas: [
    {
      temporada: null,
      desde: null,
      hasta: null,
      cada_anio: false,
      dias: null,
      unidad: 'fijo',
      monto: 5000,
    },
  ],
  estado: 'publicado',
  place: null,
  permit_answers: {},
  created_at: '2026-12-01T00:00:00Z',
}
const FOTOS = Array.from({ length: 6 }, (_, i) => ({
  id: `f${i}`,
  url: `https://fotos.test/${i}.jpg`,
  is_main: i === 0,
  position: i,
  moderation_status: 'aprobado',
}))

function abrir({ releer = true } = {}) {
  let terminar = () => {}
  let guardado = false
  const rpc = vi.fn((nombre: string) => {
    if (nombre === 'guardar_servicio')
      return new Promise((listo) => {
        terminar = () => {
          guardado = true
          listo({ data: 's1', error: null })
        }
      })
    if (nombre === 'mi_catalogo' && guardado && !releer)
      return Promise.resolve({ data: null, error: { message: 'sin red' } })
    return Promise.resolve({
      data: nombre === 'mi_negocio' ? [negocio] : nombre === 'mi_catalogo' ? [servicio] : [],
      error: null,
    })
  })
  const from = (tabla: string) => {
    const consulta: Record<string, unknown> = {
      then: (listo: (r: unknown) => unknown) =>
        listo({ data: tabla === 'media' ? FOTOS : [], error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
    }
    for (const m of ['select', 'eq', 'in', 'is', 'order', 'limit']) consulta[m] = () => consulta
    return consulta
  }
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    rpc,
    from,
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/proveedor/servicios/s1'] })}
      />
    </AuthProvider>,
  )
  return { rpc, terminar: () => terminar() }
}

afterEach(() => localStorage.clear())

describe('guardar un servicio', () => {
  it('avisa del cargo extra mal escrito, el error se va al quitarlo y luego confirma', async () => {
    const { rpc, terminar } = abrir()
    await userEvent.click(await screen.findByRole('button', { name: '+ Agregar cargo extra' }))
    await userEvent.type(screen.getByLabelText('Nombre del cargo 1'), 'Pista')
    expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument()

    const guardar = screen.getByRole('button', { name: 'Guardar cambios' })
    await userEvent.click(guardar)
    expect(await screen.findByText('Pista: Escribe su precio.')).toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalledWith('guardar_servicio', expect.anything())

    await userEvent.click(screen.getByRole('button', { name: 'Quitar Pista' }))
    await waitFor(() =>
      expect(screen.queryByText('Pista: Escribe su precio.')).not.toBeInTheDocument(),
    )

    await userEvent.click(guardar)
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
    terminar()
    expect(
      await screen.findByText('Cambios guardados. Tu servicio está publicado.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/^Todo guardado a las /)).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledWith('fijar_extras', { p_servicio: 's1', p_extras: [] })
  })

  it('si ya se guardó y solo falla la lectura de después, no dice que hubo error', async () => {
    const { terminar } = abrir({ releer: false })
    const guardar = await screen.findByRole('button', { name: 'Guardar cambios' })
    await userEvent.click(guardar)
    terminar()
    expect(
      await screen.findByText('Cambios guardados. Tu servicio está publicado.'),
    ).toBeInTheDocument()
  })
})
