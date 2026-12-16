import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { tamanoLegible } from './documentos'

// Bloque B1 · RF-056 y RF-057 · Paso 2 (documentos) y paso 3 (en revisión), con un Supabase falso.

const SESION = {
  user: { id: 'p1', email: 'carmen@ejemplo.test', user_metadata: { full_name: 'Carmen' } },
} as unknown as Session

const negocio = (submitted_at: string | null) => ({
  id: 'n1',
  name: 'Salón Las Jacarandas',
  description: null,
  state: 'Nayarit',
  municipality: 'Tepic',
  colonia: null,
  time_zone: 'America/Mazatlan',
  status: 'pendiente',
  submitted_at,
  categorias: ['salones'],
  whatsapp: '+523115550198',
})

const doc = (tipo: string, subido: boolean) => ({
  tipo,
  requerido: true,
  ruta: subido ? `proveedores/n1/documentos/${tipo}.pdf` : null,
  nombre: subido ? `${tipo}.pdf` : null,
  tamano: subido ? 1_200_000 : null,
  status: subido ? 'pendiente' : null,
  subido: null,
})

const TIPOS = ['identificacion', 'comprobante_domicilio', 'constancia_fiscal']

function abrir(rpc: (nombre: string) => unknown, ruta = '/proveedor/registro/documentos') {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    rpc: vi.fn((nombre: string) => Promise.resolve(rpc(nombre))),
    storage: {
      from: () => ({
        remove: vi.fn().mockResolvedValue({ error: null }),
        list: vi.fn().mockResolvedValue({ data: [{ name: 'ine.pdf' }], error: null }),
      }),
    },
  } as unknown as SupabaseClient & { rpc: ReturnType<typeof vi.fn> }
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { client, router }
}

describe('Paso 2 · documentos', () => {
  it('pide los 3 documentos del negocio y no deja enviar mientras falten', async () => {
    abrir((nombre) =>
      nombre === 'mi_negocio'
        ? { data: [negocio(null)], error: null }
        : { data: TIPOS.map((t, i) => doc(t, i === 2)), error: null },
    )
    expect(await screen.findByRole('heading', { name: 'INE o pasaporte' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Licencia/ })).not.toBeInTheDocument()
    expect(screen.getByText('1 de 3 listos')).toBeInTheDocument()
    // Solo la identificación se escanea; el comprobante y la constancia se suben como archivo.
    expect(screen.getAllByRole('button', { name: /^Escanear/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Enviar solicitud' })).toBeDisabled()
    expect(screen.getByText(/constancia_fiscal\.pdf · 1\.1 MB/)).toBeInTheDocument()
  })

  it('con algo por corregir no deja enviar hasta cambiarlo', async () => {
    abrir((nombre) =>
      nombre === 'mi_negocio'
        ? {
            data: [
              {
                ...negocio('2026-12-03T18:12:00Z'),
                status: 'falta_info',
                review_note: 'INE o pasaporte: Se ve borrosa.',
              },
            ],
            error: null,
          }
        : {
            data: TIPOS.map((t, i) => ({
              ...doc(t, true),
              status: i === 0 ? 'rechazado' : 'aprobado',
            })),
            error: null,
          },
    )
    expect(await screen.findByText('2 de 3 listos')).toBeInTheDocument()
    expect(screen.getByText('Se ve borrosa.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enviar solicitud' })).toBeDisabled()
    expect(screen.getByText(/cambies lo que está por corregir/)).toBeInTheDocument()
  })

  it('mientras espera, la página se entera sola de las correcciones', async () => {
    let pedidas = false
    abrir(
      (nombre) =>
        nombre === 'mi_negocio'
          ? {
              data: [
                {
                  ...negocio('2026-12-03T18:12:00Z'),
                  status: pedidas ? 'falta_info' : 'pendiente',
                },
              ],
              error: null,
            }
          : {
              data: TIPOS.map((t, i) => ({
                ...doc(t, true),
                status: pedidas && i === 0 ? 'rechazado' : 'pendiente',
              })),
              error: null,
            },
      '/proveedor/registro/revision',
    )
    expect(await screen.findByText('Estamos revisando tu solicitud')).toBeInTheDocument()
    pedidas = true
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('Necesitamos unos cambios')).toBeInTheDocument()
    expect(screen.getByText('INE o pasaporte')).toBeInTheDocument()
  })

  it('con todo listo envía la solicitud y pasa a la revisión', async () => {
    let enviada = false
    const { client, router } = abrir((nombre) => {
      if (nombre === 'enviar_solicitud') {
        enviada = true
        return { data: '2026-12-03T18:12:00Z', error: null }
      }
      if (nombre === 'mi_negocio')
        return { data: [negocio(enviada ? '2026-12-03T18:12:00Z' : null)], error: null }
      return { data: TIPOS.map((t) => doc(t, true)), error: null }
    })
    const enviar = await screen.findByRole('button', { name: 'Enviar solicitud' })
    await waitFor(() => expect(enviar).toBeEnabled())
    await userEvent.click(enviar)
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/registro/revision'))
    expect(client.rpc).toHaveBeenCalledWith('enviar_solicitud')
    expect(await screen.findByText('Estamos revisando tu solicitud')).toBeInTheDocument()
    // Fecha y hora en la zona del negocio (Tepic, UTC−7): 18:12 UTC = 11:12.
    expect(screen.getByText('03/12/2026 11:12')).toBeInTheDocument()
  })
})

describe('Regresar y cancelar la solicitud', () => {
  const rpcBorrador = (nombre: string) => {
    if (nombre === 'mi_negocio') return { data: [negocio(null)], error: null }
    if (nombre === 'cancelar_solicitud')
      return { data: ['proveedores/n1/documentos/ine.pdf'], error: null }
    if (nombre === 'mis_documentos') return { data: TIPOS.map((t) => doc(t, false)), error: null }
    return { data: [], error: null }
  }

  it('"Regresar" lleva a los datos del negocio', async () => {
    const { router } = abrir(rpcBorrador)
    await userEvent.click(
      await screen.findByRole('link', { name: '← Regresar a los datos de tu negocio' }),
    )
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/registro'))
  })

  it('pide confirmar; "Seguir con mi registro" no borra nada', async () => {
    const { client } = abrir(rpcBorrador)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar solicitud' }))
    expect(screen.getByRole('alertdialog', { name: '¿Cancelar tu solicitud?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Seguir con mi registro' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(client.rpc).not.toHaveBeenCalledWith('cancelar_solicitud')
  })

  it('al confirmar borra la solicitud y vuelve al inicio', async () => {
    const { client, router } = abrir(rpcBorrador)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar solicitud' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, cancelar solicitud' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(client.rpc).toHaveBeenCalledWith('cancelar_solicitud')
  })
})

describe('tamaño legible', () => {
  it('en KB o MB', () => {
    expect(tamanoLegible(1_200_000)).toBe('1.1 MB')
    expect(tamanoLegible(320 * 1024)).toBe('320 KB')
    expect(tamanoLegible(null)).toBe('')
  })
})

describe('Cerrar sesión en el registro', () => {
  it.each(['/proveedor/registro/documentos', '/proveedor/registro/revision'])(
    'desde %s lleva a iniciar sesión al primer clic',
    async (ruta) => {
      const { client, router } = abrir(
        (nombre) =>
          nombre === 'mi_negocio'
            ? {
                data: [negocio(ruta.endsWith('revision') ? '2026-12-02T18:30:00Z' : null)],
                error: null,
              }
            : { data: TIPOS.map((t) => doc(t, true)), error: null },
        ruta,
      )
      const avisar = vi.mocked(client.auth.onAuthStateChange).mock.calls[0][0]
      vi.mocked(client.auth.signOut).mockImplementation(async () => {
        await avisar('SIGNED_OUT', null)
        return { error: null }
      })

      await userEvent.click(await screen.findByRole('button', { name: 'Mi cuenta' }))
      await userEvent.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }))
      await waitFor(() => expect(router.state.location.pathname).toBe('/iniciar-sesion'))
    },
  )
})
