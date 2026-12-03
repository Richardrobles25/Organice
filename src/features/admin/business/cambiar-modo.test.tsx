import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarMiNegocio } from '@/features/provider/modo/useCuentaProveedor'

// Bloque B1 · RF-056 y RF-085 · Una cuenta, varios modos: el proveedor vuelve al modo cliente y la
// cuenta de administración pasa a cliente o a proveedor, y regresa a su panel.

const SESION = {
  user: { id: 'x', email: 'equipo@ejemplo.test', user_metadata: { full_name: 'Ricardo' } },
} as unknown as Session

const negocio = {
  id: 'n1',
  name: 'Salón Jardín',
  description: null,
  state: 'Nayarit',
  municipality: 'Tepic',
  colonia: null,
  time_zone: 'America/Mazatlan',
  status: 'aprobado',
  submitted_at: '2026-12-01T00:00:00Z',
  categorias: ['salones'],
  whatsapp: '+523115550198',
}

/** Consulta encadenable de mentira: `.from(...).select(...).eq(...)` responde una lista vacía. */
function consulta(): unknown {
  const q: unknown = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'then' ? (listo: (r: unknown) => void) => listo({ data: [], error: null }) : () => q,
    },
  )
  return q
}

function abrir(ruta: string, admin: boolean) {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    rpc: vi.fn((nombre: string) =>
      Promise.resolve({
        data: nombre === 'mi_negocio' ? [negocio] : nombre === 'soy_admin' ? admin : [],
        error: null,
      }),
    ),
    from: consulta,
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

const abrirMenu = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Mi cuenta' }))

describe('Cambiar de modo', () => {
  beforeEach(() => {
    olvidarMiNegocio()
    localStorage.clear()
    localStorage.setItem('organice:recorrido-visto:x', '1')
  })

  it('el proveedor vuelve al modo cliente aunque no haya pasado por la bienvenida', async () => {
    const router = abrir('/proveedor', false)
    await abrirMenu()
    const modo = await screen.findByRole('menuitemcheckbox', { name: /Modo proveedor/ })
    expect(modo).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(modo)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    // El menú de cuenta sigue abierto en la página nueva, con el interruptor ya apagado.
    await waitFor(() =>
      expect(screen.getByRole('menuitemcheckbox', { name: /Modo proveedor/ })).toHaveAttribute(
        'aria-checked',
        'false',
      ),
    )
    expect(screen.getByRole('menu', { name: 'Mi cuenta' })).toBeInTheDocument()
  })

  it('administración pasa al modo cliente, se queda ahí y regresa a su panel', async () => {
    const router = abrir('/admin/solicitudes', true)
    await abrirMenu()
    // Con su negocio aprobado, también tiene el interruptor del modo proveedor.
    expect(await screen.findByRole('menuitemcheckbox', { name: /Modo proveedor/ })).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await userEvent.click(screen.getByRole('menuitem', { name: /Modo cliente/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    // El Inicio ya no la manda a su panel.
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname).toBe('/')

    // El menú sigue abierto: desde ahí regresa a su panel.
    await userEvent.click(await screen.findByRole('menuitem', { name: /Administración/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/solicitudes'))
  })

  it('administración pasa al modo proveedor', async () => {
    const router = abrir('/admin/solicitudes', true)
    await abrirMenu()
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: /Modo proveedor/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor'))
    await waitFor(() =>
      expect(screen.getByRole('menuitemcheckbox', { name: /Modo proveedor/ })).toHaveAttribute(
        'aria-checked',
        'true',
      ),
    )
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname).toBe('/proveedor')
  })

  it('sin elegir otro modo, la cuenta de administración entra a su panel', async () => {
    const router = abrir('/', true)
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/solicitudes'))
  })
})
