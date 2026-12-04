import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { mfaCon, PERMISOS_DUENO } from '../team/datos-de-prueba'

// Bloque B1 · RF-095 · Administración · Negocios: comisión general o propia (fundador).

const SESION = {
  access_token: 't',
  user: { id: 'a1', email: 'admin@ejemplo.test', user_metadata: { full_name: 'Equipo' } },
} as unknown as Session

const fila = (id: string, nombre: string, comision: number, propia: boolean) => ({
  id,
  nombre,
  municipio: 'Tepic',
  estado: 'Nayarit',
  status: 'aprobado',
  dueno: 'Carmen López',
  correo: `${id}@ejemplo.test`,
  fundador: propia,
  comision,
  comision_propia: propia,
  creado: '2026-12-01T00:00:00Z',
})

function abrir(admin: boolean) {
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve(
      nombre === 'mis_permisos'
        ? { data: admin ? PERMISOS_DUENO : null, error: null }
        : nombre === 'admin_negocios'
          ? {
              data: [
                fila('n1', 'Jardín Los Almendros', 0.07, false),
                fila('n2', 'Salón Fundador', 0.02, true),
              ],
              error: null,
            }
          : { data: null, error: null },
    ),
  )
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
      mfa: mfaCon('aal2'),
    },
    rpc,
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: ['/admin/negocios'] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { rpc, router }
}

describe('Administración · Negocios', () => {
  it('muestra la comisión general y la propia de un fundador', async () => {
    abrir(true)
    const jardin = (await screen.findByText('Jardín Los Almendros')).closest('li')!
    expect(within(jardin).getByText('7 %')).toBeInTheDocument()
    expect(within(jardin).getByText('Comisión general')).toBeInTheDocument()
    const fundador = screen.getByText('Salón Fundador').closest('li')!
    expect(within(fundador).getByText('2 %')).toBeInTheDocument()
    expect(within(fundador).getByText('Fundador · comisión propia')).toBeInTheDocument()
  })

  it('pone una comisión propia con su motivo', async () => {
    const { rpc } = abrir(true)
    const jardin = (await screen.findByText('Jardín Los Almendros')).closest('li')!
    await userEvent.click(within(jardin).getByRole('button', { name: 'Cambiar comisión' }))
    const pct = within(jardin).getByLabelText('Comisión')
    await userEvent.clear(pct)
    await userEvent.type(pct, '3')
    await userEvent.click(within(jardin).getByRole('button', { name: 'Guardar' }))
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('fijar_comision', {
        p_negocio: 'n1',
        p_tasa: 0.03,
        p_motivo: 'Proveedor fundador',
      }),
    )
  })

  it('una cuenta que no es de administración no entra', async () => {
    const { router } = abrir(false)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})
