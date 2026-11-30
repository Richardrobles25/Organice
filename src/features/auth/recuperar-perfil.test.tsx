import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from './AuthProvider'

// RF-007 (recuperar contraseña) y RF-009 (mi perfil) con un Supabase falso.

const SESION = {
  user: { id: 'u1', email: 'ana@ejemplo.test', email_confirmed_at: '2026-11-01T00:00:00Z' },
} as unknown as Session

const PERFIL = {
  full_name: 'Ana Ramírez',
  phone: '311 555 0123',
  phone_verified_at: null,
  avatar_url: null,
  favorite_event_type: 'XV años',
}

function supabaseFalso(sesion: Session | null) {
  const update = vi.fn()
  const updateEq = vi.fn().mockResolvedValue({ error: null })
  update.mockReturnValue({ eq: updateEq })
  const single = vi.fn().mockResolvedValue({ data: PERFIL, error: null })
  const select = vi.fn(() => ({ eq: vi.fn(() => ({ single })) }))
  const from = vi.fn(() => ({ select, update }))
  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: sesion } }),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ data: {}, error: null }),
    updateUser: vi.fn().mockResolvedValue({ data: {}, error: null }),
  }
  return {
    auth,
    from,
    select,
    update,
    updateEq,
    client: { auth, from } as unknown as SupabaseClient,
  }
}

let falso: ReturnType<typeof supabaseFalso>

function abrir(ruta: string) {
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={falso.client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('recuperar contraseña (RF-007)', () => {
  it('pide el correo y manda el enlace a /recuperar/nueva', async () => {
    falso = supabaseFalso(null)
    const user = userEvent.setup()
    abrir('/recuperar')
    await user.type(screen.getByLabelText('Correo electrónico'), 'Ana@Ejemplo.test')
    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }))
    expect(falso.auth.resetPasswordForEmail).toHaveBeenCalledWith('ana@ejemplo.test', {
      redirectTo: expect.stringMatching(/\/recuperar\/nueva$/),
    })
    expect(await screen.findByRole('heading', { name: 'Revisa tu correo' })).toBeInTheDocument()
    // Hay que esperar antes de pedir otro.
    expect(screen.getByRole('button', { name: /Reenviar enlace en 1:00/ })).toBeDisabled()
  })

  it('no dice si el correo tiene cuenta: el mensaje es el mismo', async () => {
    falso = supabaseFalso(null)
    const user = userEvent.setup()
    abrir('/recuperar')
    await user.type(screen.getByLabelText('Correo electrónico'), 'nadie@ejemplo.test')
    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }))
    expect(await screen.findByText(/Si ese correo tiene una cuenta/)).toBeInTheDocument()
  })

  it('el enlace vencido pide uno nuevo', () => {
    falso = supabaseFalso(null)
    abrir('/recuperar/nueva?error=access_denied&error_code=otp_expired')
    expect(screen.getByRole('heading', { name: 'Este enlace venció' })).toBeInTheDocument()
  })

  it('con el enlace válido guarda la contraseña y cierra todas las sesiones', async () => {
    falso = supabaseFalso(SESION)
    const user = userEvent.setup()
    abrir('/recuperar/nueva?code=abc')
    const nueva = await screen.findByLabelText('Nueva contraseña')
    await user.type(nueva, 'Fiesta-2028')
    await user.type(screen.getByLabelText('Confirmar contraseña'), 'Fiesta-2028')
    expect(screen.getByText('Las contraseñas coinciden.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(falso.auth.updateUser).toHaveBeenCalledWith({ password: 'Fiesta-2028' })
    expect(falso.auth.signOut).toHaveBeenCalledWith({ scope: 'global' })
    expect(
      await screen.findByRole('heading', { name: 'Contraseña actualizada' }),
    ).toBeInTheDocument()
  })

  it('no acepta la misma contraseña de antes', async () => {
    falso = supabaseFalso(SESION)
    falso.auth.updateUser.mockResolvedValue({
      data: {},
      error: { code: 'same_password', status: 422 },
    })
    const user = userEvent.setup()
    abrir('/recuperar/nueva?code=abc')
    await user.type(await screen.findByLabelText('Nueva contraseña'), 'Fiesta-2028')
    await user.type(screen.getByLabelText('Confirmar contraseña'), 'Fiesta-2028')
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(
      await screen.findByText('Es la misma contraseña que tenías. Elige una diferente.'),
    ).toBeInTheDocument()
    expect(falso.auth.signOut).not.toHaveBeenCalled()
  })
})

describe('mi perfil (RF-009)', () => {
  it('sin sesión manda a iniciar sesión', async () => {
    falso = supabaseFalso(null)
    const router = abrir('/cuenta')
    await waitFor(() => expect(router.state.location.pathname).toBe('/iniciar-sesion'))
  })

  it('carga el perfil pidiendo solo sus columnas', async () => {
    falso = supabaseFalso(SESION)
    abrir('/cuenta')
    expect(await screen.findByDisplayValue('Ana Ramírez')).toBeInTheDocument()
    expect(falso.from).toHaveBeenCalledWith('profiles')
    expect(falso.select).toHaveBeenCalledWith(
      'full_name, phone, phone_verified_at, avatar_url, favorite_event_type',
    )
    expect(screen.getByDisplayValue('ana@ejemplo.test')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'XV años' })).toHaveAttribute('aria-pressed', 'true')
    // Sin cambios no hay nada que guardar.
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('guarda los cambios y avisa', async () => {
    falso = supabaseFalso(SESION)
    const user = userEvent.setup()
    abrir('/cuenta')
    const nombre = await screen.findByDisplayValue('Ana Ramírez')
    await user.clear(nombre)
    await user.type(nombre, 'Ana Ramírez López')
    await user.click(screen.getByRole('button', { name: 'Boda' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(falso.update).toHaveBeenCalledWith({
      full_name: 'Ana Ramírez López',
      phone: '311 555 0123',
      favorite_event_type: 'Boda',
    })
    expect(falso.updateEq).toHaveBeenCalledWith('id', 'u1')
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardado ✓' })).toBeDisabled()
  })

  it('revisa el teléfono antes de guardar', async () => {
    falso = supabaseFalso(SESION)
    const user = userEvent.setup()
    abrir('/cuenta')
    const telefono = await screen.findByDisplayValue('311 555 0123')
    await user.clear(telefono)
    await user.type(telefono, '12345')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(
      screen.getByText('Escribe un teléfono de 10 dígitos, como 311 555 0123.'),
    ).toBeInTheDocument()
    expect(falso.update).not.toHaveBeenCalled()
  })

  it('Cancelar regresa a lo guardado', async () => {
    falso = supabaseFalso(SESION)
    const user = userEvent.setup()
    abrir('/cuenta')
    const nombre = await screen.findByDisplayValue('Ana Ramírez')
    await user.type(nombre, ' X')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByDisplayValue('Ana Ramírez')).toBeInTheDocument()
  })
})
