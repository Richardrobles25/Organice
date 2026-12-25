import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarMiNegocio } from '@/features/provider/modo/useCuentaProveedor'
import { olvidarPermisos } from '../team/api'
import { mfaCon, PERMISOS_DUENO } from '../team/datos-de-prueba'

// Bloque B1 · RF-056 y pieza 1.11 · Una cuenta, dos modos: el proveedor vuelve al modo cliente. Las
// cuentas del equipo son solo para trabajar: no tienen modo cliente ni proveedor.

const SESION = {
  access_token: 't',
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
      mfa: mfaCon('aal2'),
    },
    rpc: vi.fn((nombre: string) =>
      Promise.resolve({
        data:
          nombre === 'mi_negocio'
            ? [negocio]
            : nombre === 'mis_permisos'
              ? admin
                ? PERMISOS_DUENO
                : null
              : [],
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
    olvidarPermisos()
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

  it('el interruptor no regresa mientras se abre el modo proveedor', async () => {
    const router = abrir('/', false)
    await abrirMenu()
    const modo = await screen.findByRole('menuitemcheckbox', { name: /Modo proveedor/ })
    const visto: (string | null)[] = []
    const vigia = new MutationObserver(() => visto.push(modo.getAttribute('aria-checked')))
    vigia.observe(modo, { attributes: true, attributeFilter: ['aria-checked'] })
    await userEvent.click(modo)
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor'))
    // La página del proveedor se carga aparte: con la computadora ocupada tarda más de un segundo.
    await waitFor(
      () =>
        expect(screen.getByRole('menuitemcheckbox', { name: /Modo proveedor/ })).toHaveAttribute(
          'aria-checked',
          'true',
        ),
      { timeout: 4000 },
    )
    vigia.disconnect()
    expect(visto).toEqual(['true'])
  })

  it('una cuenta del equipo no cambia a modo cliente ni a modo proveedor', async () => {
    abrir('/admin/solicitudes', true)
    await abrirMenu()
    await screen.findByRole('menu', { name: 'Mi cuenta' })
    expect(screen.queryByRole('menuitemcheckbox', { name: /Modo proveedor/ })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /Modo cliente/ })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Mis eventos' })).toBeNull()
  })

  it('una cuenta del equipo que abre el Inicio entra a su panel', async () => {
    const router = abrir('/', true)
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/inicio'))
  })
})
