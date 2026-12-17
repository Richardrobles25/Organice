import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarPermisos } from './api'
import { mfaCon, PERMISOS_DUENO } from './datos-de-prueba'

// Pieza 1.11 · RF-007 y RF-008 · Cambiar la contraseña desde el panel del equipo.

const SESION = {
  access_token: 't',
  user: { id: 'p1', email: 'equipo@ejemplo.test', user_metadata: {} },
} as unknown as Session

beforeEach(() => olvidarPermisos())

it('pide la contraseña actual y el código, y al final cierra todas las sesiones', async () => {
  const invoke = vi
    .fn()
    .mockResolvedValueOnce({ data: { code: 'invalid_credentials' }, error: null })
    .mockResolvedValue({ data: { access_token: 'a', refresh_token: 'r' }, error: null })
  const updateUser = vi
    .fn()
    .mockResolvedValueOnce({ error: { code: 'same_password', status: 422 } })
    .mockResolvedValue({ error: null })
  const challengeAndVerify = vi.fn().mockResolvedValue({ error: null })
  const signOut = vi.fn().mockResolvedValue({ error: null })
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      setSession: vi.fn().mockResolvedValue({ error: null }),
      updateUser,
      signOut,
      mfa: {
        ...mfaCon('aal2'),
        listFactors: () =>
          Promise.resolve({
            data: { all: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] },
            error: null,
          }),
        challengeAndVerify,
      },
    },
    functions: { invoke },
    rpc: vi.fn().mockResolvedValue({ data: PERMISOS_DUENO, error: null }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: ['/admin/contrasena'] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Contraseña actual'), 'Vieja-2027')
  await user.type(screen.getByLabelText('Nueva contraseña'), 'Fiesta-2028')
  await user.type(screen.getByLabelText('Confirmar contraseña'), 'Fiesta-2028')
  await user.type(screen.getByLabelText('Dígito 1 de 6'), '123456')
  const guardar = screen.getByRole('button', { name: 'Guardar contraseña' })

  await user.click(guardar)
  expect(await screen.findByText('Esa no es tu contraseña actual.')).toBeInTheDocument()
  expect(challengeAndVerify).not.toHaveBeenCalled()

  await user.click(guardar)
  expect(await screen.findByText(/Es la misma contraseña/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Dígito 1 de 6')).toBeNull()

  // Lo ya comprobado no se vuelve a pedir.
  await user.click(guardar)
  expect(await screen.findByRole('heading', { name: 'Contraseña actualizada' })).toBeInTheDocument()
  expect(invoke).toHaveBeenCalledTimes(2)
  expect(challengeAndVerify).toHaveBeenCalledTimes(1)
  expect(signOut).toHaveBeenCalledWith({ scope: 'global' })
})
