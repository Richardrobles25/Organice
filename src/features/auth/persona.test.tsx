import { act, render, screen } from '@testing-library/react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './AuthProvider'

// RF-009 · El nombre del menú es el del perfil, no el que se escribió al registrarse.

const sesion = (id: string, full_name?: string) =>
  ({
    user: { id, email: `${id}@ejemplo.test`, user_metadata: { full_name } },
  }) as unknown as Session

function abrir(inicial: Session | null, perfil: () => Promise<unknown>) {
  let avisar: (e: string, s: Session | null) => void = () => {}
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: inicial } }),
      onAuthStateChange: (cb: typeof avisar) => {
        avisar = cb
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: perfil }) }) }),
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <Quien />
    </AuthProvider>,
  )
  return (s: Session | null) => act(async () => avisar('X', s))
}

function Quien() {
  const { nombre, foto, actualizarPersona } = useAuth()
  return (
    <>
      <p>{nombre}</p>
      <p>{foto ?? 'sin foto'}</p>
      <button onClick={() => actualizarPersona({ nombre: 'Ricardo Cliente' })}>cambiar</button>
    </>
  )
}

const fila =
  (full_name: string | null, last_name: string | null, avatar_url: string | null) => () =>
    Promise.resolve({ data: { full_name, last_name, avatar_url }, error: null })

describe('nombre y foto de la cuenta', () => {
  beforeEach(() => localStorage.clear())

  it('manda el nombre del perfil sobre el del registro', async () => {
    abrir(sesion('u1', 'Ricardo Nolasco'), fila('Ricardo Cliente', null, 'https://x/f_g.jpg'))
    expect(await screen.findByText('Ricardo Cliente')).toBeInTheDocument()
    expect(screen.queryByText('Ricardo Nolasco')).not.toBeInTheDocument()
    expect(screen.getByText('https://x/f_c.jpg')).toBeInTheDocument()
  })

  it('al guardar cambia en el momento y se recuerda para la próxima vez', async () => {
    abrir(sesion('u1'), fila('Ana', 'Ramírez', null))
    await screen.findByText('Ana Ramírez')
    act(() => screen.getByText('cambiar').click())
    expect(screen.getByText('Ricardo Cliente')).toBeInTheDocument()
    expect(localStorage.getItem('organice:persona')).toContain('Ricardo Cliente')
  })

  it('si no se puede leer el perfil, queda el del registro', async () => {
    abrir(sesion('u1', 'Ana'), () => Promise.reject(new Error('sin red')))
    expect(await screen.findByText('Ana')).toBeInTheDocument()
  })

  it('al salir se olvida, y otra cuenta nunca ve el nombre de la anterior', async () => {
    const cambiarSesion = abrir(sesion('u1'), fila('Ana', null, null))
    await screen.findByText('Ana')
    await cambiarSesion(null)
    expect(localStorage.getItem('organice:persona')).toBeNull()
    expect(screen.queryByText('Ana')).not.toBeInTheDocument()
  })
})
