import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { Escanear } from './Escanear'

// Bloque B1 · RF-056 y RF-062 · Ventana del escáner y página del teléfono, con un Supabase falso.

vi.mock('./Escaner', () => ({
  Escaner: ({
    identificacion,
    alUsar,
  }: {
    identificacion: boolean
    alUsar: (f: File) => Promise<void>
  }) => (
    <button onClick={() => void alUsar(new File(['x'], 'Recibo.pdf', { type: 'application/pdf' }))}>
      {identificacion ? 'Cámara para tarjeta' : 'Cámara para hojas'}
    </button>
  ),
}))

vi.mock('@/shared/lib/archivos', async (original) => ({
  ...(await original<object>()),
  subirArchivo: ({ carpeta }: { carpeta: string }) => Promise.resolve(`${carpeta}/x.pdf`),
}))

const SESION = {
  user: { id: 'p1', email: 'carmen@ejemplo.test', user_metadata: {} },
} as unknown as Session

function cliente({ falla = false, estado = {} } = {}) {
  const firmada = vi.fn().mockResolvedValue({ error: null })
  const invoke = vi.fn((_n: string, { body }: { body: { accion: string } }) =>
    Promise.resolve({
      data: body.accion === 'subir' ? { ruta: 'n1/x.pdf', permiso: 'p' } : { listo: true },
      error: null,
    }),
  )
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve(
      falla
        ? { data: null, error: { code: 'P0002', message: 'Este código ya no sirve. Pide otro' } }
        : {
            data: {
              escaneo_iniciar: { token: 'codigo-123', vence: '' },
              escaneo_abrir: {
                tipo: 'comprobante_domicilio',
                permiso: null,
                negocio: 'Salón Docs',
              },
              escaneo_estado: { abierto: false, terminado: false, vencido: false, ...estado },
            }[nombre],
            error: null,
          },
    ),
  )
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    rpc,
    functions: { invoke },
    storage: { from: () => ({ uploadToSignedUrl: firmada }) },
  } as unknown as SupabaseClient
  return { client, rpc, invoke, firmada }
}

function ventana(c: ReturnType<typeof cliente>) {
  const onSubido = vi.fn().mockResolvedValue(undefined)
  const alTerminar = vi.fn()
  render(
    <AuthProvider client={c.client}>
      <Escanear
        que={{ tipo: 'comprobante_domicilio' }}
        titulo="Comprobante de domicilio"
        carpeta="proveedores/n1/documentos"
        onSubido={onSubido}
        alTerminarEnTelefono={alTerminar}
      />
    </AuthProvider>,
  )
  return { onSubido, alTerminar }
}
const abrirVentana = () => userEvent.click(screen.getByRole('button', { name: /^Escanear/ }))

afterEach(() => {
  vi.useRealTimers()
  window.location.hash = ''
})

describe('en la computadora', () => {
  it('ofrece el código QR y, si la persona quiere, la cámara de la computadora', async () => {
    const c = cliente()
    const { onSubido } = ventana(c)
    await abrirVentana()
    expect(await screen.findByRole('img', { name: /Código QR/ })).toBeInTheDocument()
    expect(c.rpc).toHaveBeenCalledWith('escaneo_iniciar', { p_tipo: 'comprobante_domicilio' })
    await userEvent.click(
      screen.getByRole('button', { name: 'Usar la cámara de esta computadora' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cámara para hojas' }))
    await waitFor(() => expect(onSubido).toHaveBeenCalled())
    expect(onSubido.mock.calls[0][0]).toMatch(/^proveedores\/n1\/documentos\//)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('avanza sola cuando el teléfono termina', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { alTerminar } = ventana(cliente({ estado: { terminado: true } }))
    await abrirVentana()
    await screen.findByRole('img', { name: /Código QR/ })
    await act(() => vi.advanceTimersByTimeAsync(3100))
    expect(alTerminar).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('se cierra con Escape y regresa al botón', async () => {
    ventana(cliente())
    await abrirVentana()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /^Escanear/ })).toHaveFocus()
  })
})

describe('en el teléfono, con el código', () => {
  function telefono(c: ReturnType<typeof cliente>) {
    window.location.hash = '#codigo-123'
    const router = createMemoryRouter(routes, { initialEntries: ['/escanear'] })
    render(
      <AuthProvider client={c.client}>
        <RouterProvider router={router} />
      </AuthProvider>,
    )
  }

  it('dice qué documento es, lo sube con el código y confirma', async () => {
    const c = cliente()
    telefono(c)
    expect(await screen.findByRole('heading', { name: 'Comprobante de domicilio' })).toBeVisible()
    expect(screen.getByText('Salón Docs')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir la cámara' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cámara para hojas' }))
    expect(await screen.findByText('Listo, ya lo recibimos')).toBeInTheDocument()
    expect(c.firmada).toHaveBeenCalledWith('n1/x.pdf', 'p', expect.any(Blob), {
      contentType: 'application/pdf',
    })
    expect(c.invoke).toHaveBeenLastCalledWith('escanear-documento', {
      body: { accion: 'terminar', codigo: 'codigo-123' },
    })
  })

  it('explica si el código ya no sirve', async () => {
    telefono(cliente({ falla: true }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este código ya no sirve. Pide otro.',
    )
  })
})
