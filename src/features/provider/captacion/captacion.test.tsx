import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'

// Página para proveedores: "Registrar mi negocio" según quién da clic.

const sesion = (tipo: 'usuario' | 'proveedor') =>
  ({
    user: { id: 'x', user_metadata: { full_name: 'Ana', account_type: tipo } },
  }) as unknown as Session

function abrir(s: Session | null) {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: s } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: ['/proveedores'] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { router, client }
}

const registrar = async () =>
  userEvent.click(
    (await screen.findAllByRole('button', { name: /Registrar mi negocio|Ir a mi negocio/ }))[0],
  )

describe('CaptacionPage', () => {
  it('cumple las reglas: reserva instantánea, anticipo del 20 % y pago por la app', async () => {
    abrir(null)
    expect(await screen.findByText(/la reserva queda confirmada/)).toBeInTheDocument()
    expect(screen.queryByText(/tú confirmas|Acepta o rechaza/)).not.toBeInTheDocument()
    expect(screen.getByText(/el resto lo paga por la app/)).toHaveTextContent('$5,580')
  })

  it('sin sesión lleva a crear la cuenta de negocio', async () => {
    const { router } = abrir(null)
    await registrar()
    await waitFor(() => expect(router.state.location.search).toBe('?tipo=proveedor'))
  })

  it('a un proveedor le dice "Ir a mi negocio" y lo lleva ahí', async () => {
    const { router } = abrir(sesion('proveedor'))
    expect((await screen.findAllByRole('button', { name: 'Ir a mi negocio' })).length).toBe(3)
    await registrar()
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/registro'))
  })

  it('una cuenta de cliente sigue con el registro de su negocio en la misma cuenta', async () => {
    const { router } = abrir(sesion('usuario'))
    await registrar()
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/registro'))
  })

  it('el menú de cuenta termina con "Hazte proveedor", que lleva a esta página', async () => {
    abrir(sesion('usuario'))
    await userEvent.click(await screen.findByRole('button', { name: 'Mi cuenta' }))
    const opciones = screen.getAllByRole('menuitem')
    expect(opciones.at(-1)).toHaveTextContent('Hazte proveedor')
    expect(opciones.at(-1)).toHaveAttribute('href', '/proveedores')
  })

  it('a una cuenta de proveedor el menú le ofrece "Mi negocio"', async () => {
    abrir(sesion('proveedor'))
    await userEvent.click(await screen.findByRole('button', { name: 'Mi cuenta' }))
    expect(screen.getAllByRole('menuitem').at(-1)).toHaveAttribute('href', '/proveedor/registro')
  })
})
