import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarMiNegocio } from '../modo/useCuentaProveedor'

// Página para proveedores: "Registrar mi negocio" según quién da clic.

const sesion = (tipo: 'usuario' | 'proveedor') =>
  ({
    user: { id: 'x', user_metadata: { full_name: 'Ana', account_type: tipo } },
  }) as unknown as Session

/** Fila de `mi_negocio`: el negocio de la cuenta en el estado pedido. */
const negocio = (status: string, enviado = false) => ({
  id: 'n1',
  name: 'Salón Ana',
  description: null,
  state: 'Nayarit',
  municipality: 'Tepic',
  colonia: null,
  time_zone: 'America/Mazatlan',
  status,
  submitted_at: enviado ? '2026-12-01T00:00:00Z' : null,
  categorias: ['salones'],
  whatsapp: '+523115550198',
})

function abrir(s: Session | null, filas: object[] = [], ruta = '/proveedores') {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: s } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    rpc: vi.fn((nombre: string) =>
      Promise.resolve({ data: nombre === 'mi_negocio' ? filas : [], error: null }),
    ),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { router, client }
}

const registrar = async () =>
  userEvent.click(
    (await screen.findAllByRole('button', { name: /Registrar mi negocio|Ir a mi negocio/ }))[0],
  )

describe('CaptacionPage', () => {
  beforeEach(() => {
    olvidarMiNegocio()
    localStorage.clear()
  })

  it('cumple las reglas: reserva instantánea, anticipo del 20 % y pago por la app', async () => {
    abrir(null)
    expect(await screen.findByText(/la reserva queda confirmada/)).toBeInTheDocument()
    expect(screen.queryByText(/tú confirmas|Acepta o rechaza/)).not.toBeInTheDocument()
    expect(screen.getByText(/el resto lo paga por la app/)).toHaveTextContent('$5,580')
  })

  it('sin sesión lleva a crear la cuenta de negocio', async () => {
    const { router } = abrir(null)
    await registrar()
    await waitFor(() => expect(router.state.location.search).toBe('?tipo=proveedor'))
  })

  it('a quien ya empezó su registro le dice "Ir a mi negocio" y lo lleva ahí', async () => {
    const { router } = abrir(sesion('proveedor'), [negocio('pendiente')])
    expect((await screen.findAllByRole('button', { name: 'Ir a mi negocio' })).length).toBe(3)
    await registrar()
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/registro'))
  })

  it('una cuenta de cliente sigue con el registro de su negocio en la misma cuenta', async () => {
    const { router } = abrir(sesion('usuario'))
    await registrar()
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/registro'))
  })

  /** El enlace "Hazte proveedor" del encabezado (no el del menú de cuenta en celular). */
  const enlaceHazte = () =>
    screen
      .queryAllByRole('link', { name: 'Hazte proveedor' })
      .find((a) => !a.closest('[role="menu"]'))

  it('sin sesión, el inicio muestra "Hazte proveedor" y lleva a la página para proveedores', async () => {
    abrir(null, [], '/')
    await waitFor(() => expect(enlaceHazte()).toHaveAttribute('href', '/proveedores'))
  })

  it('con cuenta de cliente sin negocio, "Hazte proveedor" lleva a la página para proveedores', async () => {
    abrir(sesion('usuario'), [], '/')
    await waitFor(() => expect(enlaceHazte()).toHaveAttribute('href', '/proveedores'))
  })

  it('con el registro empezado, "Hazte proveedor" lleva siempre al punto del registro', async () => {
    abrir(sesion('proveedor'), [negocio('pendiente', false)], '/')
    await waitFor(() => expect(enlaceHazte()).toHaveAttribute('href', '/proveedor/registro'))
  })

  it('con la solicitud enviada, "Hazte proveedor" lleva al estado de la solicitud', async () => {
    abrir(sesion('proveedor'), [negocio('pendiente', true)], '/')
    await waitFor(() =>
      expect(enlaceHazte()).toHaveAttribute('href', '/proveedor/registro/revision'),
    )
  })

  it('en la página para proveedores no se repite "Hazte proveedor"', async () => {
    abrir(sesion('usuario'))
    await screen.findAllByRole('button', { name: 'Registrar mi negocio' })
    expect(enlaceHazte()).toBeUndefined()
  })

  it('recién aprobado, "Hazte proveedor" sale una última vez y lleva a la bienvenida', async () => {
    localStorage.clear()
    abrir(sesion('proveedor'), [negocio('aprobado', true)], '/')
    await waitFor(() => expect(enlaceHazte()).toHaveAttribute('href', '/proveedor/bienvenida'))
  })

  it('con el negocio aprobado, el menú trae el interruptor "Modo proveedor"', async () => {
    // Ya vio "¡Tu negocio fue aprobado!" y el recorrido.
    localStorage.setItem('organice:aprobado-visto:x', '1')
    localStorage.setItem('organice:recorrido-visto:x', '1')
    const { router } = abrir(sesion('proveedor'), [negocio('aprobado', true)])
    await userEvent.click(await screen.findByRole('button', { name: 'Mi cuenta' }))
    const modo = await screen.findByRole('menuitemcheckbox', { name: /Modo proveedor/ })
    expect(modo).toHaveAttribute('aria-checked', 'false')
    // Aprobado: "Hazte proveedor" desaparece del encabezado y del menú.
    expect(screen.queryByText('Hazte proveedor')).not.toBeInTheDocument()
    await userEvent.click(modo)
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor'))
    expect(await screen.findByText(/Buen día|Buenas tardes|Buenas noches/)).toBeInTheDocument()
    expect(screen.getByText('Proveedor')).toBeInTheDocument()
  })

  it('con un servicio recién aprobado, el interruptor abre "Servicios"', async () => {
    localStorage.setItem('organice:aprobado-visto:x', '1')
    const { router, client } = abrir(sesion('proveedor'), [negocio('aprobado', true)], '/')
    const consulta: object = new Proxy(
      {},
      {
        get: (_, p) =>
          p === 'then'
            ? (listo: (r: object) => void) =>
                listo({ data: [{ id: 'a1', data: { servicio_id: 's1' } }], error: null })
            : () => consulta,
      },
    )
    Object.assign(client, { from: () => consulta })
    await userEvent.click(await screen.findByRole('button', { name: 'Mi cuenta' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: /Modo proveedor/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/servicios'))
  })
})
