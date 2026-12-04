import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarPermisos } from './api'
import { mfaCon, PERMISOS_DUENO, PERMISOS_SOPORTE } from './datos-de-prueba'

// Pieza 1.11 · RF-122 a RF-124 y RF-008 · El panel según el rol, la verificación en dos pasos y la
// sección Equipo.

const SESION = {
  access_token: 't',
  user: { id: 'e1', email: 'equipo@ejemplo.test', user_metadata: { full_name: 'Ana' } },
} as unknown as Session

const NEGOCIO = {
  id: 'n1',
  nombre: 'Salón Fundador',
  municipio: 'Tepic',
  estado: 'Nayarit',
  status: 'aprobado',
  dueno: 'Carmen López',
  correo: 'carmen@ejemplo.test',
  fundador: null,
  comision: null,
  comision_propia: null,
  creado: '2026-12-01T00:00:00Z',
}

function abrir(
  ruta: string,
  {
    permisos = PERMISOS_DUENO as unknown,
    nivel = 'aal2' as 'aal1' | 'aal2',
    rpc = (() => ({ data: [], error: null })) as (nombre: string) => unknown,
    invoke = vi.fn().mockResolvedValue({ data: { id: 'i1' }, error: null }),
  } = {},
) {
  const llamar = vi.fn((nombre: string) =>
    Promise.resolve(nombre === 'mis_permisos' ? { data: permisos, error: null } : rpc(nombre)),
  )
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
      mfa: {
        ...mfaCon(nivel),
        listFactors: () =>
          Promise.resolve({
            data: { all: [{ id: 'f1', status: 'verified', factor_type: 'totp' }] },
            error: null,
          }),
        challengeAndVerify: vi.fn().mockResolvedValue({ data: {}, error: null }),
      },
    },
    rpc: llamar,
    functions: { invoke },
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { router, rpc: llamar, invoke, client }
}

describe('Equipo interno', () => {
  beforeEach(() => olvidarPermisos())

  it('sin los dos pasos pide el código antes de mostrar el panel', async () => {
    abrir('/admin/solicitudes', { nivel: 'aal1' })
    expect(await screen.findByRole('heading', { name: 'Escribe tu código' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Solicitudes' })).toBeNull()
  })

  it('Soporte ve los negocios sin comisión y sin las secciones de los dueños', async () => {
    abrir('/admin/negocios', {
      permisos: PERMISOS_SOPORTE,
      rpc: (nombre) => ({ data: nombre === 'admin_negocios' ? [NEGOCIO] : [], error: null }),
    })
    const fila = (await screen.findByText('Salón Fundador')).closest('li')!
    expect(within(fila).queryByText(/%/)).toBeNull()
    expect(within(fila).queryByRole('button', { name: 'Cambiar comisión' })).toBeNull()
    const menu = screen.getByRole('navigation', { name: 'Principal' })
    expect(within(menu).getByRole('link', { name: 'Solicitudes' })).toBeInTheDocument()
    expect(within(menu).queryByRole('link', { name: 'Equipo' })).toBeNull()
    expect(within(menu).queryByRole('link', { name: 'Bitácora' })).toBeNull()
  })

  it('Soporte no abre la sección Equipo: vuelve a su panel', async () => {
    const { router } = abrir('/admin/equipo', { permisos: PERMISOS_SOPORTE })
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/solicitudes'))
  })

  it('un dueño invita a Finanzas en solo lectura', async () => {
    const { invoke } = abrir('/admin/equipo')
    const form = await screen.findByRole('form', { name: 'Invitar al equipo' })
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Contador')
    await userEvent.type(within(form).getByLabelText('Correo'), 'contador@ejemplo.test')
    await userEvent.click(within(form).getByLabelText(/Soporte:/))
    await userEvent.click(within(form).getByLabelText(/Finanzas:/))
    await userEvent.click(within(form).getByLabelText(/Solo lectura/))
    await userEvent.click(within(form).getByRole('button', { name: 'Mandar invitación' }))
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('equipo', {
        body: {
          accion: 'invitar',
          correo: 'contador@ejemplo.test',
          nombre: 'Contador',
          roles: ['finanzas'],
          solo_lectura: true,
        },
      }),
    )
    expect(await screen.findByText(/Le mandamos la invitación/)).toBeInTheDocument()
  })

  it('si la base pide el código reciente, lo pide y repite la invitación', async () => {
    const respuesta = new Response(
      JSON.stringify({ code: 'ER2FA', message: 'Vuelve a escribir tu código' }),
      { status: 403 },
    )
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { context: respuesta } })
      .mockResolvedValueOnce({ data: { id: 'i1' }, error: null })
    const { client } = abrir('/admin/equipo', { invoke })
    const form = await screen.findByRole('form', { name: 'Invitar al equipo' })
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Luis')
    await userEvent.type(within(form).getByLabelText('Correo'), 'luis@ejemplo.test')
    await userEvent.click(within(form).getByRole('button', { name: 'Mandar invitación' }))

    const dialogo = await screen.findByRole('dialog', { name: 'Confirma con tu código' })
    await userEvent.type(within(dialogo).getAllByRole('textbox')[0], '123456')
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2))
    expect(client.auth.mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: 'f1',
      code: '123456',
    })
    expect(await screen.findByText(/Le mandamos la invitación/)).toBeInTheDocument()
  })
})
