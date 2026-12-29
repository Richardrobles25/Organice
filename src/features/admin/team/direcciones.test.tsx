import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Pantalla } from '@/app/Pantalla'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarPermisos } from './api'
import { mfaCon, PERMISOS_DUENO } from './datos-de-prueba'

// RF-122 · El panel del equipo en `admin.` y la app en `pruebas.` (src/shared/lib/sitios.ts).

const { lugar, irA } = vi.hoisted(() => ({
  lugar: { host: '', hostname: '', protocol: 'https:' },
  irA: vi.fn(),
}))
vi.mock('@/shared/lib/sitios', async (original) => {
  const real = await original<typeof import('@/shared/lib/sitios')>()
  return {
    ...real,
    irA,
    sitioActual: () => real.sitioDe(lugar),
    direccionPanel: (ruta: string) => real.direccionPanel(ruta, lugar as Location),
    cambioDeSitio: (ruta: string, resto?: string) =>
      real.cambioDeSitio(ruta, resto, lugar as Location),
  }
})
vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }))

const SESION = {
  access_token: 't',
  user: { id: 'x', email: 'a@ejemplo.test', user_metadata: { full_name: 'Ana' } },
} as unknown as Session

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

function abrir(host: string, ruta: string, { sesion = false, equipo = false } = {}) {
  lugar.host = lugar.hostname = host
  const signOut = vi.fn().mockResolvedValue({ error: null })
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: sesion ? SESION : null } }),
      getUser: vi.fn().mockResolvedValue({ data: { user: SESION.user } }),
      setSession: vi.fn().mockResolvedValue({ data: { session: SESION }, error: null }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut,
      mfa: mfaCon('aal2'),
    },
    functions: {
      invoke: vi.fn().mockResolvedValue({
        data: { access_token: 't', refresh_token: 'r', session: SESION },
        error: null,
      }),
    },
    rpc: vi.fn((nombre: string) =>
      Promise.resolve({
        data: nombre === 'mis_permisos' ? (equipo ? PERMISOS_DUENO : null) : [],
        error: null,
      }),
    ),
    from: vi.fn(() => consulta()),
    channel: vi.fn(() => {
      const c = { on: () => c, subscribe: () => c, unsubscribe: vi.fn() }
      return c
    }),
    removeChannel: vi.fn(),
  } as unknown as SupabaseClient
  const router = createMemoryRouter([{ element: <Pantalla />, children: routes }], {
    initialEntries: [ruta],
  })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { router, signOut }
}

async function entrar() {
  await userEvent.type(await screen.findByLabelText('Correo electrónico'), 'a@ejemplo.test')
  await userEvent.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba-1')
  await userEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
}

describe('direcciones del equipo y de la app', () => {
  beforeEach(() => {
    irA.mockClear()
    olvidarPermisos()
    localStorage.clear()
  })

  it('admin. abre en la entrada del equipo, sin registro ni Google', async () => {
    const { router } = abrir('admin.organice.mx', '/')
    expect(await screen.findByRole('heading', { name: 'Panel del equipo' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/iniciar-sesion')
    expect(screen.queryByText('Crea tu cuenta')).not.toBeInTheDocument()
    expect(screen.queryByText('Continuar con Google')).not.toBeInTheDocument()
  })

  it('en admin. una cuenta de cliente con sesión no entra y se le dice por qué', async () => {
    const { signOut } = abrir('admin.organice.mx', '/admin', { sesion: true })
    expect(await screen.findByText('Esta cuenta no es del equipo')).toBeInTheDocument()
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('en admin. una cuenta de cliente que inicia sesión tampoco entra', async () => {
    const { router, signOut } = abrir('admin.organice.mx', '/iniciar-sesion')
    await entrar()
    expect(await screen.findByText('Esta cuenta no es del equipo')).toBeInTheDocument()
    expect(signOut).toHaveBeenCalled()
    expect(router.state.location.pathname).toBe('/iniciar-sesion')
  })

  it('en admin. el equipo llega a su panel', async () => {
    const { router } = abrir('admin.organice.mx', '/', { sesion: true, equipo: true })
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/inicio'))
    expect(irA).not.toHaveBeenCalled()
  })

  it('en pruebas. el equipo se va a admin. y no deja su sesión abierta', async () => {
    const { signOut } = abrir('pruebas.organice.mx', '/iniciar-sesion', { equipo: true })
    await entrar()
    await waitFor(() =>
      expect(irA).toHaveBeenCalledWith('https://admin.organice.mx/iniciar-sesion'),
    )
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('en pruebas. la invitación al equipo se abre en admin. con su código', async () => {
    abrir('pruebas.organice.mx', '/equipo/bienvenida?token_hash=abc&type=invite')
    await waitFor(() =>
      expect(irA).toHaveBeenCalledWith(
        'https://admin.organice.mx/equipo/bienvenida?token_hash=abc&type=invite',
      ),
    )
  })
})
