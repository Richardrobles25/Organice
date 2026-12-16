import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AppHeader, BarrasFijas, BottomNav } from '@/shared/components'
import { destinoInterno } from './enlaces'

function Pagina({ activo, texto }: { activo?: string; texto: string }) {
  return (
    <div>
      <AppHeader
        account={{ name: 'Ana', onSignOut: () => undefined }}
        links={['/', '/armar'].map((href) => ({
          label: href === '/' ? 'Explorar' : 'Armar',
          href,
          active: href === activo,
        }))}
      />
      <main>{texto}</main>
      <BottomNav tabs={[{ label: 'Inicio', href: '/', icon: 'home', active: activo === '/' }]} />
    </div>
  )
}

function abrir() {
  const router = createMemoryRouter([
    {
      element: (
        <BarrasFijas>
          <Outlet />
        </BarrasFijas>
      ),
      children: [
        { path: '/', element: <Pagina key="a" activo="/" texto="Uno" /> },
        { path: '/armar', element: <Pagina key="b" activo="/armar" texto="Dos" /> },
        { path: '/entrar', element: <main>Sin barra</main> },
      ],
    },
  ])
  render(<RouterProvider router={router} />)
  return router
}

describe('Barras fijas', () => {
  it('son las mismas al cambiar de pantalla; solo cambia lo marcado', async () => {
    const router = abrir()
    const barra = screen.getByRole('banner')
    const pestanas = screen.getByRole('navigation', { name: 'Principal en celular' })
    const enlace = (name: string) => within(barra).getByRole('link', { name })
    expect(enlace('Explorar')).toHaveAttribute('aria-current', 'page')

    await act(() => router.navigate('/armar'))
    expect(screen.getByText('Dos')).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBe(barra)
    expect(screen.getByRole('navigation', { name: 'Principal en celular' })).toBe(pestanas)
    expect(enlace('Explorar')).not.toHaveAttribute('aria-current')
    expect(enlace('Armar')).toHaveAttribute('aria-current', 'page')
  })

  it('cierra el menú de cuenta al cambiar de pantalla y se quita donde no va', async () => {
    const router = abrir()
    await userEvent.click(screen.getByRole('button', { name: 'Mi cuenta' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await act(() => router.navigate('/armar'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await act(() => router.navigate('/entrar'))
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
  })
})

describe('Enlaces internos', () => {
  const probar = (html: string, opciones: MouseEventInit = {}) => {
    const caja = document.createElement('div')
    caja.innerHTML = html
    document.body.append(caja)
    let destino: string | null = null
    const oir = (e: MouseEvent) => {
      destino = destinoInterno(e)
      e.preventDefault()
    }
    caja.addEventListener('click', oir)
    caja
      .querySelector('a')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...opciones }))
    caja.remove()
    return destino
  }

  it('solo toma los que cambian de pantalla dentro de la app', () => {
    expect(probar('<a href="/buscar?q=dj">x</a>')).toBe('/buscar?q=dj')
    expect(probar('<a href="#precios">x</a>')).toBeNull()
    expect(probar('<a href="https://wa.me/52">x</a>')).toBeNull()
    expect(probar('<a href="tel:3110000000">x</a>')).toBeNull()
    expect(probar('<a href="/contrato.pdf">x</a>')).toBeNull()
    expect(probar('<a href="/" target="_blank">x</a>')).toBeNull()
    expect(probar('<a href="/">x</a>', { metaKey: true })).toBeNull()
  })
})
