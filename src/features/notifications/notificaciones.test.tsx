import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/features/auth'
import { AppHeader } from '@/shared/components'
import { ProveedorNotificaciones } from './ProveedorNotificaciones'
import { hace, presentar, type Notificacion } from './textos'

// RF-048 · Contador y submenú de la campana, con un Supabase falso que recuerda lo leído.

const SESION = { user: { id: 'u1', user_metadata: {} } } as unknown as Session

const aprobado = (): Notificacion => ({
  id: 'n1',
  category: 'sistema',
  type: 'negocio_aprobado',
  data: { negocio: 'Eventos Ricardo', enlace: '/proveedor/bienvenida' },
  read_at: null,
  created_at: '2026-12-15T22:45:00Z',
})

function abrir(filas: Notificacion[], sesion: Session | null = SESION) {
  function consulta() {
    let cambio: Partial<Notificacion> | undefined
    let id: string | undefined
    const q = {
      select: () => q,
      update: (c: Partial<Notificacion>) => {
        cambio = c
        return q
      },
      eq: (columna: string, valor: string) => {
        if (columna === 'id') id = valor
        return q
      },
      is: () => q,
      order: () => q,
      limit: () => q,
      then: (listo: (r: unknown) => unknown) => {
        if (cambio)
          for (const f of filas) if (!f.read_at && (!id || f.id === id)) Object.assign(f, cambio)
        return Promise.resolve({
          data: filas.map((f) => ({ ...f })),
          count: filas.filter((f) => !f.read_at).length,
          error: null,
        }).then(listo)
      },
    }
    return q
  }
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: sesion } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    from: vi.fn(consulta),
  } as unknown as SupabaseClient
  const router = createMemoryRouter([
    { path: '/', element: <AppHeader links={[]} /> },
    { path: '*', element: <p>Otra página</p> },
  ])
  render(
    <AuthProvider client={client}>
      <ProveedorNotificaciones>
        <RouterProvider router={router} />
      </ProveedorNotificaciones>
    </AuthProvider>,
  )
  return router
}

describe('Campana de notificaciones', () => {
  it('enseña cuántas hay sin leer y el submenú; al elegir una, lleva a ella y queda leída', async () => {
    const filas = [aprobado()]
    const router = abrir(filas)
    await userEvent.click(await screen.findByRole('button', { name: 'Notificaciones: 1 sin leer' }))
    const menu = screen.getByRole('region', { name: 'Notificaciones' })
    expect(within(menu).getByText('Tu negocio fue aprobado')).toBeInTheDocument()

    await userEvent.click(within(menu).getByText('Tu negocio fue aprobado'))
    expect(router.state.location.pathname).toBe('/proveedor/bienvenida')
    await waitFor(() => expect(filas[0].read_at).not.toBeNull())
  })

  it('"Marcar todas como leídas" quita el contador', async () => {
    abrir([aprobado(), { ...aprobado(), id: 'n2' }])
    await userEvent.click(await screen.findByRole('button', { name: 'Notificaciones: 2 sin leer' }))
    await userEvent.click(screen.getByRole('button', { name: 'Marcar todas como leídas' }))
    expect(await screen.findByRole('button', { name: 'Notificaciones' })).toBeInTheDocument()
  })

  it('las pestañas filtran por categoría', async () => {
    abrir([
      aprobado(),
      { ...aprobado(), id: 'n2', category: 'reservas', type: 'reserva_nueva', data: {} },
    ])
    await userEvent.click(await screen.findByRole('button', { name: 'Notificaciones: 2 sin leer' }))
    await userEvent.click(screen.getByRole('button', { name: 'Reservas' }))
    expect(screen.getByText('Tienes una reserva nueva')).toBeInTheDocument()
    expect(screen.queryByText('Tu negocio fue aprobado')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mensajes' }))
    expect(screen.getByText('No tienes notificaciones de mensajes.')).toBeInTheDocument()
  })

  it('se cierra con Escape y, sin notificaciones, lo dice', async () => {
    abrir([])
    await userEvent.click(await screen.findByRole('button', { name: 'Notificaciones' }))
    expect(await screen.findByText('No tienes notificaciones.')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).not.toBeInTheDocument()
  })
})

describe('presentar', () => {
  it('una cancelación lleva a la reserva según quién la recibe', () => {
    const data = { folio: 'R-1', reserva: 'r1' }
    const tipo = 'reserva_cancelada'
    expect(presentar({ type: tipo, data: { ...data, quien: 'usuario' } }).enlace).toBe(
      '/proveedor/reservas/r1',
    )
    expect(presentar({ type: tipo, data: { ...data, quien: 'proveedor' } }).enlace).toBe(
      '/reservas/r1',
    )
  })

  it('un tipo desconocido usa el título que trae', () => {
    expect(presentar({ type: 'otro', data: { titulo: 'Hola' } }).titulo).toBe('Hola')
    expect(presentar({ type: 'otro', data: {} }).titulo).toBe('Aviso de ORGANICE')
  })
})

describe('hace', () => {
  it('cuenta los días del calendario de Tepic y después de una semana da la fecha', () => {
    const ahora = new Date('2026-12-15T22:00:00Z') // 15:00 en Tepic
    expect(hace('2026-12-15T21:59:40Z', ahora)).toBe('ahora')
    expect(hace('2026-12-15T21:15:00Z', ahora)).toBe('hace 45 min')
    expect(hace('2026-12-15T20:00:00Z', ahora)).toBe('hace 2 h')
    expect(hace('2026-12-15T05:00:00Z', ahora)).toBe('ayer')
    expect(hace('2026-12-13T20:00:00Z', ahora)).toBe('hace 2 días')
    expect(hace('2026-12-01T20:00:00Z', ahora)).toBe('01/12/2026')
  })
})
