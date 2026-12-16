import { render, screen } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'

// Cuenta y acceso en celular: sin foto ni barra inferior; cerrar arriba y el enlace al final.

function abrir(ruta: string, celular: boolean) {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: celular,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    rpc: vi.fn(() => Promise.resolve({ data: [], error: null })),
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [ruta] })} />
    </AuthProvider>,
  )
}

describe('Acceso en celular', () => {
  it.each(['/iniciar-sesion', '/registro', '/recuperar'])(
    '%s: formulario primero, sin barra inferior',
    async (ruta) => {
      abrir(ruta, true)
      expect(
        await screen.findByRole('link', { name: 'Cerrar y volver al inicio' }),
      ).toHaveAttribute('href', '/')
      expect(
        screen.queryByRole('navigation', { name: 'Principal en celular' }),
      ).not.toBeInTheDocument()
    },
  )

  it('en escritorio se queda la foto con la tarjeta', async () => {
    abrir('/iniciar-sesion', false)
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Cerrar y volver al inicio' }),
    ).not.toBeInTheDocument()
  })
})
