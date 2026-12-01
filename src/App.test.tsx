import { render, screen } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from './app/routes'
import { AuthProvider } from './features/auth'

const sinSesion = {
  auth: {
    getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  },
} as unknown as SupabaseClient

function abrir(ruta: string) {
  render(
    <AuthProvider client={sinSesion}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [ruta] })} />
    </AuthProvider>,
  )
}

describe('Rutas', () => {
  it('muestra la portada de ORGANICE en el inicio y cómo entrar', async () => {
    abrir('/')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('libre en tu fecha')
    expect(await screen.findByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/iniciar-sesion',
    )
  })

  it('muestra la página no encontrada en una ruta que no existe', () => {
    abrir('/no-existe')
    expect(screen.getByRole('heading', { name: 'No encontramos esta página' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/')
  })
})
