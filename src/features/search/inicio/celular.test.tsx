import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'

// Inicio en celular con diseño propio: búsqueda en píldora, avatar que abre el perfil y búsqueda a
// pantalla completa por pasos.

function celular(si: boolean) {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: si,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

function abrir(session: Session | null = null) {
  sessionStorage.clear()
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn().mockResolvedValue({}),
    },
    rpc: vi.fn(() => Promise.resolve({ data: [], error: null })),
    from: () => ({
      select: () => ({
        eq: () => Promise.resolve({ data: [], error: null }),
        in: () => Promise.resolve({ data: [], error: null }),
      }),
    }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: ['/'] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

describe('Inicio en celular', () => {
  it('muestra la píldora de búsqueda y la barra de abajo con Mensajes', async () => {
    celular(true)
    abrir()
    expect(await screen.findByRole('button', { name: 'Buscar proveedores' })).toHaveTextContent(
      '¿Qué fiesta organizas?',
    )
    const nav = screen.getByRole('navigation', { name: 'Principal en celular' })
    expect(within(nav).getByRole('link', { name: 'Mensajes' })).toHaveAttribute('href', '/mensajes')
    expect(within(nav).queryByRole('link', { name: 'Perfil' })).not.toBeInTheDocument()
  })

  it('la búsqueda va por pasos y no busca sin fecha ni invitados', async () => {
    celular(true)
    const router = abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Buscar proveedores' }))
    const capa = screen.getByRole('dialog', { name: 'Buscar' })
    await userEvent.click(within(capa).getByRole('button', { name: /Catering/ }))
    expect(within(capa).getByRole('heading', { name: '¿Cuándo es tu fiesta?' })).toBeInTheDocument()
    // Sin fecha, "Buscar" se queda en el paso de la fecha.
    await userEvent.click(within(capa).getByRole('button', { name: 'Buscar' }))
    expect(within(capa).getByRole('heading', { name: '¿Cuándo es tu fiesta?' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    await userEvent.click(within(capa).getByRole('button', { name: /¿Cuántos invitados\?/ }))
    await userEvent.click(within(capa).getByRole('button', { name: '150' }))
    expect(within(capa).getByRole('spinbutton', { name: 'Invitados' })).toHaveValue(150)
  })

  it('se puede buscar un lugar por su nombre', async () => {
    celular(true)
    const router = abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Buscar proveedores' }))
    await userEvent.click(screen.getByRole('button', { name: /Buscar por nombre/ }))
    const campo = screen.getByRole('searchbox', { name: 'Buscar un local o servicio' })
    expect(campo).toHaveFocus()
    await userEvent.type(campo, 'jardín{Enter}')
    expect(router.state.location.pathname).toBe('/buscar')
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('jardín')
    // En los resultados se corrige lo escrito desde la misma píldora.
    const pildora = await screen.findByRole('button', { name: 'Buscar proveedores' })
    expect(pildora).toHaveTextContent('jardín')
    await userEvent.click(pildora)
    expect(screen.getByRole('searchbox', { name: 'Buscar un local o servicio' })).toHaveValue(
      'jardín',
    )
  })

  it('sin sesión, el avatar abre el perfil con iniciar sesión y Hazte proveedor', async () => {
    celular(true)
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir mi perfil' }))
    const perfil = screen.getByRole('dialog', { name: 'Perfil' })
    expect(within(perfil).getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/iniciar-sesion',
    )
    expect(within(perfil).getByRole('link', { name: /Hazte proveedor/ })).toHaveAttribute(
      'href',
      '/proveedores',
    )
    expect(document.body.style.overflow).toBe('hidden')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })

  it('en escritorio se queda el inicio de siempre', async () => {
    celular(false)
    abrir()
    expect((await screen.findAllByRole('heading', { name: /Tu fiesta/ })).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Abrir mi perfil' })).not.toBeInTheDocument()
  })
})
