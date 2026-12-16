import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'

// Bloque B1 · RF-057 · Permiso, paso al teléfono con QR y página del teléfono, con un Supabase falso.

vi.mock('./Grabadora', () => ({
  Grabadora: ({ alUsar }: { alUsar: (v: Blob) => Promise<void> }) => (
    <button onClick={() => void alUsar(new Blob(['video'], { type: 'video/mp4;codecs=avc1' }))}>
      Cámara de mentira
    </button>
  ),
}))

const SESION = {
  user: { id: 'p1', email: 'carmen@ejemplo.test', user_metadata: { full_name: 'Carmen' } },
} as unknown as Session
const TOKEN = 'codigo-de-prueba-123'

function abrir(ruta: string, { sesion = true, estado = {}, falla = false } = {}) {
  const subirArchivo = vi.fn().mockResolvedValue({ error: null })
  const invoke = vi.fn((_n: string, { body }: { body: { accion: string } }) =>
    Promise.resolve({
      data: body.accion === 'subir' ? { ruta: 'n1/x.mp4', permiso: 'p' } : { listo: true },
      error: null,
    }),
  )
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve(
      nombre === 'rostro_iniciar' || nombre === 'rostro_abrir'
        ? falla
          ? {
              data: null,
              error: {
                code: 'P0002',
                message: 'Este código ya no sirve. Pide otro desde tu registro',
              },
            }
          : {
              data: {
                token: TOKEN,
                negocio: 'Salón Docs',
                movimientos: ['boca', 'derecha', 'acercate'],
              },
              error: null,
            }
        : nombre === 'rostro_estado'
          ? { data: { abierto: false, terminado: false, vencido: false, ...estado }, error: null }
          : { data: [], error: null },
    ),
  )
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: sesion ? SESION : null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    rpc,
    functions: { invoke },
    storage: { from: () => ({ uploadToSignedUrl: subirArchivo }) },
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { router, rpc, invoke, subirArchivo }
}

async function aceptar() {
  await userEvent.click(await screen.findByRole('checkbox', { name: /Autorizo a ORGANICE/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
}

describe('video del rostro en la computadora', () => {
  it('sin el permiso marcado no pide ningún código', async () => {
    const { rpc } = abrir('/proveedor/registro/rostro')
    expect(await screen.findByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(rpc).not.toHaveBeenCalledWith('rostro_iniciar', expect.anything())
  })

  it('ofrece el QR para seguir en el teléfono y deja usar esta cámara', async () => {
    const { router, invoke, subirArchivo } = abrir('/proveedor/registro/rostro')
    await aceptar()
    expect(await screen.findByRole('img', { name: /Código QR/ })).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Usar la cámara de esta computadora' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cámara de mentira' }))
    await waitFor(() =>
      expect(router.state.location.pathname).not.toBe('/proveedor/registro/rostro'),
    )
    expect(subirArchivo).toHaveBeenCalledWith('n1/x.mp4', 'p', expect.any(Blob), {
      contentType: 'video/mp4',
      cacheControl: '0',
    })
    expect(invoke).toHaveBeenCalledWith('video-rostro', {
      body: { accion: 'terminar', codigo: TOKEN, formato: 'mp4' },
    })
  })

  describe('mientras espera al teléfono', () => {
    beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 }))
    afterEach(() => void vi.useRealTimers())

    it('avanza sola cuando el teléfono termina', async () => {
      const { router } = abrir('/proveedor/registro/rostro', { estado: { terminado: true } })
      await aceptar()
      await waitFor(
        () => expect(router.state.location.pathname).not.toBe('/proveedor/registro/rostro'),
        { timeout: 4000 },
      )
    })

    it('si el código vence, ofrece otro', async () => {
      abrir('/proveedor/registro/rostro', { estado: { vencido: true } })
      await aceptar()
      expect(
        await screen.findByRole('button', { name: 'Crear otro código' }, { timeout: 4000 }),
      ).toBeInTheDocument()
    })
  })
})

describe('la página que abre el QR en el teléfono', () => {
  afterEach(() => void (window.location.hash = ''))

  it('funciona sin iniciar sesión y avisa al terminar', async () => {
    window.location.hash = `#${TOKEN}`
    const { rpc } = abrir('/rostro', { sesion: false })
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir la cámara' }))
    expect(rpc).toHaveBeenCalledWith('rostro_abrir', { p_token: TOKEN })
    await userEvent.click(screen.getByRole('button', { name: 'Cámara de mentira' }))
    expect(await screen.findByText('Listo, ya lo recibimos')).toBeInTheDocument()
  })

  it('con un código vencido lo explica y no abre la cámara', async () => {
    window.location.hash = '#viejo'
    abrir('/rostro', { sesion: false, falla: true })
    expect(await screen.findByRole('alert')).toHaveTextContent(/ya no sirve/)
    expect(screen.queryByRole('button', { name: 'Abrir la cámara' })).not.toBeInTheDocument()
  })
})
