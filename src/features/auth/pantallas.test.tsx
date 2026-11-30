import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from './AuthProvider'

// Pantallas de acceso con un Supabase falso: se revisa qué le piden a Supabase Auth y qué ve la
// persona en cada respuesta.

function supabaseFalso() {
  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    resend: vi.fn().mockResolvedValue({ error: null }),
  }
  return { auth, client: { auth } as unknown as SupabaseClient }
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
  falso = supabaseFalso()
  localStorage.clear()
  sessionStorage.clear()
})

async function llenarRegistro(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Nombre completo'), 'Ana Ramírez')
  await user.type(screen.getByLabelText('Correo electrónico'), 'Ana@Ejemplo.test')
  await user.type(screen.getByLabelText('Contraseña'), 'Fiesta-2027')
  await user.type(screen.getByLabelText('Confirmar contraseña'), 'Fiesta-2027')
  await user.click(screen.getByRole('checkbox'))
}

describe('registro (RF-001)', () => {
  it('no envía nada si hay errores y marca los campos', async () => {
    const user = userEvent.setup()
    abrir('/registro')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(screen.getByText('Revisa los campos marcados')).toBeInTheDocument()
    expect(screen.getByText('Escribe tu nombre completo.')).toBeInTheDocument()
    expect(
      screen.getByText('Debes aceptar los Términos y el Aviso de privacidad'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('list', { name: 'Lo que le falta a tu contraseña' }),
    ).toBeInTheDocument()
    expect(falso.auth.signUp).not.toHaveBeenCalled()
  })

  it('crea la cuenta con los datos que usa el trigger y lleva a verificar el correo', async () => {
    falso.auth.signUp.mockResolvedValue({
      data: { user: { identities: [{ id: '1' }] }, session: null },
      error: null,
    })
    const user = userEvent.setup()
    const router = abrir('/registro')
    await llenarRegistro(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(falso.auth.signUp).toHaveBeenCalledWith({
      email: 'ana@ejemplo.test',
      password: 'Fiesta-2027',
      options: {
        emailRedirectTo: expect.stringMatching(/\/verificar-correo\/confirmado$/),
        data: {
          full_name: 'Ana Ramírez',
          account_type: 'usuario',
          terms_version: '2026-11',
          privacy_version: '2026-11',
        },
      },
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/verificar-correo'))
    expect(screen.getByText('ana@ejemplo.test')).toBeInTheDocument()
  })

  it('desde "Registrar mi negocio" crea la cuenta como proveedor', async () => {
    falso.auth.signUp.mockResolvedValue({
      data: { user: { identities: [{ id: '1' }] }, session: null },
      error: null,
    })
    const user = userEvent.setup()
    abrir('/registro?tipo=proveedor')
    expect(screen.getByRole('heading', { name: 'Registra tu negocio' })).toBeInTheDocument()
    await llenarRegistro(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(falso.auth.signUp.mock.calls[0][0].options.data.account_type).toBe('proveedor')
  })

  it('avisa si el correo ya tiene cuenta', async () => {
    falso.auth.signUp.mockResolvedValue({
      data: { user: { identities: [] }, session: null },
      error: null,
    })
    const user = userEvent.setup()
    const router = abrir('/registro')
    await llenarRegistro(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(
      await screen.findByText(
        'Este correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.',
      ),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/registro')
  })
})

describe('inicio de sesión (RF-006)', () => {
  async function entrar(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo.test')
    await user.type(screen.getByLabelText('Contraseña'), 'Fiesta-2027')
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
  }

  it('entra y vuelve al inicio', async () => {
    falso.auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
    const user = userEvent.setup()
    const router = abrir('/iniciar-sesion')
    await entrar(user)
    expect(falso.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'ana@ejemplo.test',
      password: 'Fiesta-2027',
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('avisa si el correo o la contraseña están mal', async () => {
    falso.auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { code: 'invalid_credentials', status: 400 },
    })
    const user = userEvent.setup()
    abrir('/iniciar-sesion')
    await entrar(user)
    expect(await screen.findByText('Correo o contraseña incorrectos')).toBeInTheDocument()
  })

  it('pausa tras demasiados intentos', async () => {
    falso.auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { code: 'over_request_rate_limit', status: 429 },
    })
    const user = userEvent.setup()
    abrir('/iniciar-sesion')
    await entrar(user)
    expect(await screen.findByText('Pausamos el inicio de sesión')).toBeInTheDocument()
  })

  it('si no ha verificado su correo, lo manda a verificarlo', async () => {
    falso.auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { code: 'email_not_confirmed', status: 400 },
    })
    const user = userEvent.setup()
    const router = abrir('/iniciar-sesion')
    await entrar(user)
    await waitFor(() => expect(router.state.location.pathname).toBe('/verificar-correo'))
    expect(
      screen.getByText('Antes de iniciar sesión, abre el enlace que te enviamos.'),
    ).toBeInTheDocument()
  })

  it('sin "Recordarme", la sesión se cierra al volver a abrir el navegador', async () => {
    falso.auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
    const user = userEvent.setup()
    abrir('/iniciar-sesion')
    await user.click(screen.getByRole('checkbox', { name: 'Recordarme' }))
    await entrar(user)
    await waitFor(() => expect(localStorage.getItem('organice:sesion-temporal')).toBe('1'))
    // Se cierra el navegador: sessionStorage se borra.
    sessionStorage.clear()
    abrir('/')
    await waitFor(() => expect(falso.auth.signOut).toHaveBeenCalledWith({ scope: 'local' }))
  })
})

describe('verificar correo (RF-004)', () => {
  it('reenvía el enlace al correo pendiente', async () => {
    localStorage.setItem('organice:correo-pendiente', 'ana@ejemplo.test')
    const user = userEvent.setup()
    abrir('/verificar-correo')
    await user.click(screen.getByRole('button', { name: 'Reenviar correo' }))
    expect(falso.auth.resend).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'signup', email: 'ana@ejemplo.test' }),
    )
    expect(await screen.findByText('Te enviamos otro correo')).toBeInTheDocument()
  })

  it('el enlace confirmado muestra la cuenta lista', async () => {
    abrir('/verificar-correo/confirmado?code=abc')
    expect(screen.getByRole('heading', { name: '¡Correo verificado!' })).toBeInTheDocument()
  })

  it('el enlace vencido permite pedir uno nuevo', async () => {
    localStorage.setItem('organice:correo-pendiente', 'ana@ejemplo.test')
    const user = userEvent.setup()
    abrir('/verificar-correo/confirmado?error=access_denied&error_code=otp_expired')
    expect(screen.getByRole('heading', { name: 'El enlace venció' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enviar un enlace nuevo' }))
    expect(await screen.findByText('Te enviamos un enlace nuevo')).toBeInTheDocument()
  })
})
