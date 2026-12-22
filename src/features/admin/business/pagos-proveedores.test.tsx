import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarPermisos } from '../team/api'
import { mfaCon } from '../team/datos-de-prueba'

// Bloque B5 · Finanzas responde las reclamaciones de pago (RF-076).

const SESION = {
  access_token: 't',
  user: { id: 'p1', email: 'equipo@ejemplo.test', user_metadata: { full_name: 'Marco' } },
} as unknown as Session
const RECLAMACION = {
  id: 'q1',
  folio: 'C-1001',
  negocio: 'Salón Las Palmas',
  dueno: 'Rosa Ibarra',
  reservaFolio: 'R-1001',
  dia: '2026-11-29',
  esperado: 5000,
  recibido: 1000,
  descripcion: 'Solo llegó una parte',
  estado: 'abierta',
  creada: '2026-12-01T10:00:00Z',
  responder: '2026-12-02T10:00:00Z',
  respuesta: null,
  respondida: null,
  atendio: null,
  liberado: false,
}

function abrir(permisos: string[]) {
  const rpc = vi.fn((nombre: string, _args?: unknown) => {
    void _args
    return Promise.resolve({
      data:
        nombre === 'mis_permisos'
          ? { roles: ['finanzas'], permisos, estado: 'activo', solo_lectura: false }
          : nombre === 'reclamaciones_pagos'
            ? [RECLAMACION]
            : [],
      error: null,
    })
  })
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
  render(
    <AuthProvider client={client}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/admin/pagos'] })} />
    </AuthProvider>,
  )
  return rpc
}

beforeEach(() => olvidarPermisos())

describe('Pagos a proveedores', () => {
  it('marca la vencida y manda la respuesta', async () => {
    const rpc = abrir(['ver_dinero', 'atender_reclamaciones'])
    expect(await screen.findByText('Vencida')).toBeInTheDocument()
    expect(
      await screen.findByRole('link', { name: /^Pagos a proveedores ?1$/ }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver la reclamación C-1001' }))
    expect(screen.getByText(/faltan \$4,000\.00/)).toBeInTheDocument()
    const resolver = screen.getByRole('button', { name: 'Responder y resolver' })
    expect(resolver).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/Respuesta para el proveedor/), 'Ya se mandó')
    await userEvent.click(resolver)
    expect(rpc).toHaveBeenCalledWith('responder_reclamacion', {
      p_reclamacion: 'q1',
      p_estado: 'resuelta',
      p_respuesta: 'Ya se mandó',
    })
    expect(await screen.findByText(/Resolviste la reclamación C-1001/)).toBeInTheDocument()
  })
  it('quien solo consulta no ve el formulario', async () => {
    abrir(['ver_dinero'])
    await userEvent.click(await screen.findByRole('button', { name: 'Ver la reclamación C-1001' }))
    expect(screen.queryByRole('button', { name: 'Responder y resolver' })).not.toBeInTheDocument()
  })
})
