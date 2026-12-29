import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from './AuthProvider'
import { olvidarCanjes } from './verificar-enlace'

// RF-007 (recuperar contraseña), RF-009 (mi perfil) y páginas legales, con un Supabase falso.

const SESION = {
  user: { id: 'u1', email: 'ana@ejemplo.test', email_confirmed_at: '2026-11-01T00:00:00Z' },
} as unknown as Session

const PERFIL = {
  full_name: 'Ana',
  last_name: 'Ramírez',
  phone: '311 555 0123',
  phone_verified_at: null,
  birth_date: '1998-02-14',
  avatar_url: null,
  favorite_event_type: 'XV años',
}

/** Canje del enlace de recuperar: `minutos` desde que se pidió. */
function canjeRecuperar(minutos: number) {
  const enviado = new Date(Date.now() - minutos * 60 * 1000).toISOString()
  return {
    data: { session: { user: { id: 'u1' } }, user: { id: 'u1', recovery_sent_at: enviado } },
    error: null,
  }
}

function supabaseFalso(sesion: Session | null, avisosGuardados: object[] = []) {
  const update = vi.fn()
  const updateEq = vi.fn().mockResolvedValue({ error: null })
  update.mockReturnValue({ eq: updateEq })
  const upsert = vi.fn().mockResolvedValue({ error: null })
  const single = vi.fn().mockResolvedValue({ data: PERFIL, error: null })
  const selectPerfil = vi.fn(() => ({ eq: vi.fn(() => ({ single, maybeSingle: single })) }))
  const selectAvisos = vi.fn(() => ({
    eq: vi.fn().mockResolvedValue({ data: avisosGuardados, error: null }),
  }))
  const from = vi.fn((tabla: string) =>
    tabla === 'profiles' ? { select: selectPerfil, update } : { select: selectAvisos, upsert },
  )
  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: sesion } }),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ data: {}, error: null }),
    updateUser: vi.fn().mockResolvedValue({ data: {}, error: null }),
    verifyOtp: vi.fn(),
    mfa: {
      listFactors: vi.fn().mockResolvedValue({ data: { all: [] }, error: null }),
      challengeAndVerify: vi.fn().mockResolvedValue({ data: {}, error: null }),
    },
  }
  return {
    auth,
    from,
    selectPerfil,
    update,
    updateEq,
    upsert,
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
  olvidarCanjes()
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
    expect(screen.getByRole('button', { name: /Reenviar enlace en 1:00/ })).toBeDisabled()
  })

  it('no dice si el correo tiene cuenta: el mensaje es el mismo', async () => {
    falso = supabaseFalso(null)
    const user = userEvent.setup()
    abrir('/recuperar')
    await user.type(screen.getByLabelText('Correo electrónico'), 'nadie@ejemplo.test')
    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }))
    // Muestra el correo escrito, pero nunca si tiene cuenta.
    expect(await screen.findByText('nadie@ejemplo.test')).toBeInTheDocument()
    expect(screen.getByText(/tiene una cuenta, recibirás un enlace/)).toBeInTheDocument()
  })

  it('"¿No es tu correo? Corrígelo" regresa al formulario con el correo escrito', async () => {
    falso = supabaseFalso(null)
    const user = userEvent.setup()
    abrir('/recuperar')
    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@gmial.com')
    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }))
    await user.click(await screen.findByRole('button', { name: '¿No es tu correo? Corrígelo' }))
    expect(await screen.findByLabelText('Correo electrónico')).toHaveValue('ana@gmial.com')
  })

  it('una sesión abierta normal NO puede cambiar la contraseña desde aquí', async () => {
    falso = supabaseFalso(SESION)
    abrir('/recuperar/nueva')
    expect(await screen.findByRole('heading', { name: 'Este enlace venció' })).toBeInTheDocument()
    expect(falso.auth.updateUser).not.toHaveBeenCalled()
  })

  it('el enlace canjeado o vencido pide uno nuevo', async () => {
    falso = supabaseFalso(null)
    falso.auth.verifyOtp.mockResolvedValue({
      data: { session: null, user: null },
      error: { code: 'otp_expired', status: 403 },
    })
    abrir('/recuperar/nueva?token_hash=viejo&type=recovery')
    expect(await screen.findByRole('heading', { name: 'Este enlace venció' })).toBeInTheDocument()
  })

  it('el enlace vence después de 1 hora aunque Supabase lo acepte', async () => {
    falso = supabaseFalso(null)
    falso.auth.verifyOtp.mockResolvedValue(canjeRecuperar(61))
    abrir('/recuperar/nueva?token_hash=tarde&type=recovery')
    expect(await screen.findByRole('heading', { name: 'Este enlace venció' })).toBeInTheDocument()
  })

  it('con el enlace válido (de cualquier navegador) guarda y cierra todas las sesiones', async () => {
    falso = supabaseFalso(null)
    falso.auth.verifyOtp.mockResolvedValue(canjeRecuperar(5))
    const user = userEvent.setup()
    abrir('/recuperar/nueva?token_hash=bueno&type=recovery')
    await screen.findByRole('heading', { name: 'Crea tu nueva contraseña' })
    expect(falso.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'bueno', type: 'recovery' })
    await waitFor(() => expect(screen.getByLabelText('Nueva contraseña')).toBeEnabled())
    await user.type(screen.getByLabelText('Nueva contraseña'), 'Fiesta-2028')
    await user.type(screen.getByLabelText('Confirmar contraseña'), 'Fiesta-2028')
    expect(screen.getByText('Las contraseñas coinciden.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(falso.auth.updateUser).toHaveBeenCalledWith({ password: 'Fiesta-2028' })
    expect(falso.auth.signOut).toHaveBeenCalledWith({ scope: 'global' })
    expect(
      await screen.findByRole('heading', { name: 'Contraseña actualizada' }),
    ).toBeInTheDocument()
  })

  it('con verificación en dos pasos pide el código antes de guardar', async () => {
    falso = supabaseFalso(null)
    falso.auth.verifyOtp.mockResolvedValue(canjeRecuperar(5))
    falso.auth.mfa.listFactors.mockResolvedValue({
      data: { all: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] },
      error: null,
    })
    falso.auth.mfa.challengeAndVerify.mockResolvedValueOnce({
      data: null,
      error: { code: 'mfa_verification_failed', status: 422 },
    })
    const user = userEvent.setup()
    abrir('/recuperar/nueva?token_hash=equipo&type=recovery')
    const casilla = await screen.findByLabelText('Dígito 1 de 6')
    await user.type(screen.getByLabelText('Nueva contraseña'), 'Fiesta-2028')
    await user.type(screen.getByLabelText('Confirmar contraseña'), 'Fiesta-2028')
    const guardar = screen.getByRole('button', { name: 'Guardar contraseña' })
    await user.click(guardar)
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe los 6 dígitos')
    await user.type(casilla, '111111')
    await user.click(guardar)
    expect(await screen.findByText(/Ese código no es correcto/)).toBeInTheDocument()
    expect(falso.auth.updateUser).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Dígito 1 de 6'), '123456')
    await user.click(guardar)
    expect(
      await screen.findByRole('heading', { name: 'Contraseña actualizada' }),
    ).toBeInTheDocument()
    expect(falso.auth.mfa.challengeAndVerify).toHaveBeenLastCalledWith({
      factorId: 'f1',
      code: '123456',
    })
  })

  it('no acepta la misma contraseña de antes', async () => {
    falso = supabaseFalso(null)
    falso.auth.verifyOtp.mockResolvedValue(canjeRecuperar(5))
    falso.auth.updateUser.mockResolvedValue({
      data: {},
      error: { code: 'same_password', status: 422 },
    })
    const user = userEvent.setup()
    abrir('/recuperar/nueva?token_hash=otro&type=recovery')
    await screen.findByRole('heading', { name: 'Crea tu nueva contraseña' })
    await waitFor(() => expect(screen.getByLabelText('Nueva contraseña')).toBeEnabled())
    await user.type(screen.getByLabelText('Nueva contraseña'), 'Fiesta-2028')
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

  it('carga nombre, apellidos, nacimiento y avisos pidiendo solo sus columnas', async () => {
    falso = supabaseFalso(SESION, [
      { channel: 'email', enabled: true },
      { channel: 'sms', enabled: false },
    ])
    abrir('/cuenta')
    expect(await screen.findByDisplayValue('Ana')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Ramírez')).toBeInTheDocument()
    expect(screen.getByLabelText('Fecha de nacimiento (opcional)')).toHaveValue('1998-02-14')
    expect(falso.selectPerfil).toHaveBeenCalledWith(
      'full_name, last_name, phone, phone_verified_at, birth_date, avatar_url, favorite_event_type',
    )
    expect(screen.getByDisplayValue('ana@ejemplo.test')).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: /Correo electrónico/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Notificaciones push/ })).toBeChecked() // por defecto
    expect(screen.getByRole('checkbox', { name: /SMS/ })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('guarda perfil y avisos y lo confirma', async () => {
    falso = supabaseFalso(SESION)
    const user = userEvent.setup()
    abrir('/cuenta')
    const apellidos = await screen.findByDisplayValue('Ramírez')
    await user.clear(apellidos)
    await user.type(apellidos, 'Ramírez López')
    await user.click(screen.getByRole('button', { name: 'Boda' }))
    await user.click(screen.getByRole('checkbox', { name: /SMS/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(falso.update).toHaveBeenCalledWith({
      full_name: 'Ana',
      last_name: 'Ramírez López',
      phone: '311 555 0123',
      birth_date: '1998-02-14',
      favorite_event_type: 'Boda',
    })
    expect(falso.updateEq).toHaveBeenCalledWith('id', 'u1')
    const filas = falso.upsert.mock.calls[0][0] as { channel: string; enabled: boolean }[]
    expect(filas).toHaveLength(9) // 3 canales × 3 categorías
    expect(filas.filter((f) => f.channel === 'sms').every((f) => f.enabled)).toBe(true)
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument()
    // El encabezado toma de aquí el nombre: ya es el nuevo, sin recargar.
    expect(localStorage.getItem('organice:persona')).toContain('Ana Ramírez López')
    expect(screen.getByRole('button', { name: 'Guardado ✓' })).toBeDisabled()
  })

  it('revisa el teléfono y la fecha antes de guardar', async () => {
    falso = supabaseFalso(SESION)
    const user = userEvent.setup()
    abrir('/cuenta')
    const telefono = await screen.findByDisplayValue('311 555 0123')
    await user.clear(telefono)
    await user.type(telefono, '12345')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.getByText('El número de México lleva 10 dígitos.')).toBeInTheDocument()
    expect(falso.update).not.toHaveBeenCalled()
  })

  it('Cancelar regresa a lo guardado', async () => {
    falso = supabaseFalso(SESION)
    const user = userEvent.setup()
    abrir('/cuenta')
    const nombre = await screen.findByDisplayValue('Ana')
    await user.type(nombre, ' X')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByDisplayValue('Ana')).toBeInTheDocument()
  })
})

describe('páginas legales', () => {
  it('muestra los términos con su versión y aviso de texto preliminar', () => {
    falso = supabaseFalso(null)
    abrir('/terminos')
    expect(screen.getByRole('heading', { name: 'Términos y condiciones' })).toBeInTheDocument()
    expect(screen.getByText(/Versión 1\.0/)).toBeInTheDocument()
    expect(screen.getByText('Texto de ejemplo')).toBeInTheDocument()
  })

  it('muestra el aviso de privacidad', () => {
    falso = supabaseFalso(null)
    abrir('/privacidad')
    expect(screen.getByRole('heading', { name: 'Aviso de privacidad' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '5. Tus derechos' })).toBeInTheDocument()
  })
})
