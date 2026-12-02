import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeAll, describe, expect, it, vi } from 'vitest'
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
  userEvent.click((await screen.findAllByRole('button', { name: 'Registrar mi negocio' }))[0])

describe('CaptacionPage', () => {
  beforeAll(() => {
    // jsdom no trae <dialog> completo.
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open')
    }
  })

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

  it('un proveedor sigue con el registro de su negocio', async () => {
    const { router } = abrir(sesion('proveedor'))
    await registrar()
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/registro'))
  })

  it('a una cuenta de cliente le explica que el negocio necesita su propia cuenta', async () => {
    const { router, client } = abrir(sesion('usuario'))
    await registrar()
    expect(screen.getByText('Tu negocio necesita su propia cuenta')).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: 'Cerrar sesión y registrar mi negocio' }),
    )
    await waitFor(() => expect(router.state.location.search).toBe('?tipo=proveedor'))
    expect(client.auth.signOut).toHaveBeenCalled()
  })
})
