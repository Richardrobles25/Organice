import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from './AuthProvider'
import { esperarVerificacion, olvidarEspera } from './esperar-verificacion'
import { olvidarCanjes } from './verificar-enlace'

// Pantallas de acceso con un Supabase falso: se revisa qué le piden a Supabase y qué ve la persona
// en cada respuesta.

/** Respuesta de la función de borde `iniciar-sesion`, como la entrega `functions.invoke`. */
function respuestaFuncion(status: number, cuerpo: Record<string, unknown>) {
  if (status < 300) return { data: cuerpo, error: null }
  return { data: null, error: { context: new Response(JSON.stringify(cuerpo), { status }) } }
}

let alCambiarSesion: (evento: string, session: unknown) => void

function supabaseFalso() {
  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    onAuthStateChange: vi.fn((f: typeof alCambiarSesion) => {
      alCambiarSesion = f
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    setSession: vi.fn().mockResolvedValue({ data: {}, error: null }),
    verifyOtp: vi.fn(),
    resend: vi.fn().mockResolvedValue({ error: null }),
  }
  const functions = { invoke: vi.fn() }
  return { auth, functions, client: { auth, functions } as unknown as SupabaseClient }
}

let falso: ReturnType<typeof supabaseFalso>
const canales: BroadcastChannel[] = []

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
  olvidarCanjes()
  olvidarEspera()
})

afterEach(() => {
  for (const c of canales.splice(0)) c.close()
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
          terms_version: '1.0',
          privacy_version: '1.1',
        },
      },
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/verificar-correo'), {
      timeout: 3000,
    })
    expect(await screen.findByText('ana@ejemplo.test', {}, { timeout: 3000 })).toBeInTheDocument()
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

  it('"Cambiar correo" regresa al registro de negocio si así se registró', async () => {
    falso.auth.signUp.mockResolvedValue({
      data: { user: { identities: [{ id: '1' }] }, session: null },
      error: null,
    })
    const user = userEvent.setup()
    const router = abrir('/registro?tipo=proveedor')
    await llenarRegistro(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/verificar-correo'), {
      timeout: 3000,
    })
    // La pantalla nueva entra con transición: se espera a que esté dibujada.
    expect(await screen.findByRole('link', { name: 'Cámbialo' })).toHaveAttribute(
      'href',
      '/registro?tipo=proveedor',
    )
    await user.click(await screen.findByRole('button', { name: 'Cambiar correo' }))
    expect(router.state.location.search).toBe('?tipo=proveedor')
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

  it('entra por la función de bloqueo y vuelve al inicio', async () => {
    falso.functions.invoke.mockResolvedValue(
      respuestaFuncion(200, { access_token: 'a', refresh_token: 'r' }),
    )
    const user = userEvent.setup()
    const router = abrir('/iniciar-sesion')
    await entrar(user)
    expect(falso.functions.invoke).toHaveBeenCalledWith('iniciar-sesion', {
      body: { email: 'ana@ejemplo.test', password: 'Fiesta-2027' },
    })
    expect(falso.auth.setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/'), { timeout: 3000 })
  })

  it('una cuenta de proveedor que inicia sesión también llega al Inicio', async () => {
    falso.functions.invoke.mockResolvedValue(
      respuestaFuncion(200, { access_token: 'a', refresh_token: 'r' }),
    )
    falso.auth.getSession.mockResolvedValue({
      data: { session: { user: { id: 'p1', user_metadata: { account_type: 'proveedor' } } } },
    })
    const user = userEvent.setup()
    const router = abrir('/iniciar-sesion')
    const visitadas: string[] = []
    router.subscribe((estado) => visitadas.push(estado.location.pathname))
    await entrar(user)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'), { timeout: 3000 })
    expect(visitadas).not.toContain('/proveedor/registro')
  })

  it('al entrar desde "Registra tu negocio" vuelve al registro del negocio, nunca a otra página', async () => {
    falso.functions.invoke.mockResolvedValue(
      respuestaFuncion(200, { access_token: 'a', refresh_token: 'r' }),
    )
    const user = userEvent.setup()
    const router = abrir('/iniciar-sesion?desde=/proveedor/registro')
    const visitadas: string[] = []
    router.subscribe((estado) => visitadas.push(estado.location.pathname))
    await entrar(user)
    await waitFor(() => expect(visitadas).toContain('/proveedor/registro'), { timeout: 3000 })
  })

  it('ignora un ?desde= que apunte fuera de la app', async () => {
    falso.functions.invoke.mockResolvedValue(
      respuestaFuncion(200, { access_token: 'a', refresh_token: 'r' }),
    )
    const user = userEvent.setup()
    const router = abrir('/iniciar-sesion?desde=//sitio-falso.com')
    await entrar(user)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'), { timeout: 3000 })
  })

  it('avisa si el correo o la contraseña están mal', async () => {
    falso.functions.invoke.mockResolvedValue(respuestaFuncion(400, { code: 'invalid_credentials' }))
    const user = userEvent.setup()
    abrir('/iniciar-sesion')
    await entrar(user)
    expect(await screen.findByText('Correo o contraseña incorrectos')).toBeInTheDocument()
  })

  it('tras 5 intentos bloquea el formulario 15 minutos', async () => {
    const hasta = new Date(Date.now() + 15 * 60 * 1000)
    falso.functions.invoke.mockResolvedValue(
      respuestaFuncion(429, { code: 'cuenta_bloqueada', hasta: hasta.toISOString() }),
    )
    const user = userEvent.setup()
    abrir('/iniciar-sesion')
    await entrar(user)
    expect(await screen.findByText('Acceso bloqueado por seguridad')).toBeInTheDocument()
    expect(screen.getByText('Cuidamos tu cuenta')).toBeInTheDocument()
    expect(screen.getByLabelText('Correo electrónico')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Recuperar mi contraseña' })).toBeEnabled()
  })

  it('pausa si Supabase limita los intentos por IP', async () => {
    falso.functions.invoke.mockResolvedValue(
      respuestaFuncion(429, { code: 'over_request_rate_limit' }),
    )
    const user = userEvent.setup()
    abrir('/iniciar-sesion')
    await entrar(user)
    expect(await screen.findByText('Pausamos el inicio de sesión')).toBeInTheDocument()
  })

  it('si no ha verificado su correo, lo manda a verificarlo', async () => {
    falso.functions.invoke.mockResolvedValue(respuestaFuncion(400, { code: 'email_not_confirmed' }))
    const user = userEvent.setup()
    const router = abrir('/iniciar-sesion')
    await entrar(user)
    await waitFor(() => expect(router.state.location.pathname).toBe('/verificar-correo'), {
      timeout: 3000,
    })
    expect(
      screen.getByText(/^Antes de iniciar sesión, abre el enlace que te enviamos\./),
    ).toBeInTheDocument()
  })

  it('tiene un enlace para registrar un negocio', () => {
    abrir('/iniciar-sesion')
    expect(screen.getByRole('link', { name: 'Regístralo en ORGANICE' })).toHaveAttribute(
      'href',
      '/registro?tipo=proveedor',
    )
  })
})

describe('"Recordarme" (RF-006)', () => {
  it('sin marcarlo, la sesión se cierra al volver a abrir el navegador', async () => {
    localStorage.setItem('organice:sesion-temporal', '1')
    // Navegador nuevo: sessionStorage vacío y ninguna otra pestaña abierta.
    abrir('/')
    await waitFor(() => expect(falso.auth.signOut).toHaveBeenCalledWith({ scope: 'local' }), {
      timeout: 3000,
    })
  })

  it('sin marcarlo, abrir otra pestaña NO cierra la sesión', async () => {
    localStorage.setItem('organice:sesion-temporal', '1')
    // Otra pestaña de la misma sesión sigue abierta y contesta.
    const otraPestana = new BroadcastChannel('organice:sesion')
    canales.push(otraPestana)
    otraPestana.onmessage = (e) => {
      if (e.data === 'hay-alguien') otraPestana.postMessage('aqui-estoy')
    }
    abrir('/')
    await screen.findByRole('link', { name: 'Iniciar sesión' })
    expect(falso.auth.signOut).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('organice:sesion-temporal')).toBe('1')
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

  describe('cuando el enlace se abre en otro equipo', () => {
    const sesion = (tipo: string, email = 'ana@ejemplo.test') => ({
      user: { id: 'u1', email, user_metadata: { account_type: tipo } },
    })
    const falta = { data: {}, error: { code: 'email_not_confirmed', status: 400 } }

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      localStorage.setItem('organice:correo-pendiente', 'ana@ejemplo.test')
    })
    afterEach(() => vi.useRealTimers())

    it.each([
      ['usuario', '/'],
      ['proveedor', '/proveedor/registro'],
    ])('una cuenta de %s entra sola a %s', async (tipo, destino) => {
      esperarVerificacion('ana@ejemplo.test', 'Fiesta-2027')
      falso.auth.signInWithPassword.mockResolvedValueOnce(falta).mockImplementation(async () => {
        alCambiarSesion('SIGNED_IN', sesion(tipo))
        return { data: {}, error: null }
      })
      const router = abrir('/verificar-correo')
      expect(await screen.findByText('Puedes abrirlo en tu teléfono')).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(5100))
      expect(falso.auth.signInWithPassword).toHaveBeenCalledTimes(1)
      expect(router.state.location.pathname).toBe('/verificar-correo')

      await act(() => vi.advanceTimersByTimeAsync(5000))
      expect(screen.getByRole('heading', { name: '¡Correo verificado!' })).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(1300))
      await waitFor(() => expect(router.state.location.pathname).toBe(destino))
      // Ya dentro, no sigue preguntando.
      await act(() => vi.advanceTimersByTimeAsync(20_000))
      expect(falso.auth.signInWithPassword).toHaveBeenCalledTimes(2)
    })

    it('espera un minuto si Supabase pone límite, y nunca guarda la contraseña', async () => {
      esperarVerificacion('ana@ejemplo.test', 'Fiesta-2027')
      falso.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { status: 429 } })
      abrir('/verificar-correo')
      await act(() => vi.advanceTimersByTimeAsync(50_000))
      expect(falso.auth.signInWithPassword).toHaveBeenCalledTimes(1)
      await act(() => vi.advanceTimersByTimeAsync(20_000))
      expect(falso.auth.signInWithPassword).toHaveBeenCalledTimes(2)
      expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('Fiesta-2027')
    })

    it('"Ya lo verifiqué" avisa si todavía falta', async () => {
      esperarVerificacion('ana@ejemplo.test', 'Fiesta-2027')
      falso.auth.signInWithPassword.mockResolvedValue(falta)
      abrir('/verificar-correo')
      await userEvent.click(await screen.findByRole('button', { name: 'Ya lo verifiqué' }))
      expect(await screen.findByText('Todavía no está verificado')).toBeInTheDocument()
    })

    it('si se recargó la página, "Ya lo verifiqué" lleva a entrar con el correo escrito', async () => {
      const router = abrir('/verificar-correo')
      await userEvent.click(await screen.findByRole('button', { name: 'Ya lo verifiqué' }))
      await waitFor(() => expect(router.state.location.pathname).toBe('/iniciar-sesion'))
      expect(await screen.findByLabelText('Correo electrónico')).toHaveValue('ana@ejemplo.test')
      expect(falso.auth.signInWithPassword).not.toHaveBeenCalled()
    })

    it('la sesión de otra cuenta no cuenta como verificada', async () => {
      falso.auth.getSession.mockResolvedValue({
        data: { session: sesion('usuario', 'otra@ejemplo.test') },
      })
      const router = abrir('/verificar-correo')
      await act(() => vi.advanceTimersByTimeAsync(3000))
      expect(screen.getByRole('heading', { name: 'Verifica tu correo' })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/verificar-correo')
    })
  })

  it('canjea el enlace del correo (funciona en cualquier navegador)', async () => {
    falso.auth.verifyOtp.mockResolvedValue({ data: { session: {}, user: {} }, error: null })
    abrir('/verificar-correo/confirmado?token_hash=abc&type=email')
    expect(await screen.findByRole('heading', { name: '¡Correo verificado!' })).toBeInTheDocument()
    expect(falso.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type: 'email' })
  })

  it('el enlace vencido permite pedir uno nuevo', async () => {
    falso.auth.verifyOtp.mockResolvedValue({
      data: { session: null, user: null },
      error: { code: 'otp_expired', status: 403 },
    })
    localStorage.setItem('organice:correo-pendiente', 'ana@ejemplo.test')
    const user = userEvent.setup()
    abrir('/verificar-correo/confirmado?token_hash=viejo&type=email')
    expect(await screen.findByRole('heading', { name: 'El enlace venció' })).toBeInTheDocument()
    expect(screen.getByText(/duran 24 horas/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enviar un enlace nuevo' }))
    expect(await screen.findByText('Te enviamos un enlace nuevo')).toBeInTheDocument()
  })
})
