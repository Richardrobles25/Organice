import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppHeader } from './AppHeader'

// El menú de cuenta se cierra con un clic fuera de él o con Escape; un clic dentro no lo cierra.

function abrirMenu() {
  render(
    <div>
      <p>Fuera del menú</p>
      <AppHeader links={[]} account={{ name: 'Ricardo', onSignOut: () => undefined }} />
    </div>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Mi cuenta' }))
  return screen.getByRole('menu', { name: 'Mi cuenta' })
}

describe('Menú de cuenta', () => {
  it('se cierra con un clic fuera', () => {
    const menu = abrirMenu()
    fireEvent.pointerDown(menu)
    expect(screen.getByRole('menu', { name: 'Mi cuenta' })).toBeInTheDocument()

    fireEvent.pointerDown(screen.getByText('Fuera del menú'))
    expect(screen.queryByRole('menu', { name: 'Mi cuenta' })).not.toBeInTheDocument()
  })

  it('se cierra con Escape y regresa el foco al botón', () => {
    abrirMenu()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: 'Mi cuenta' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mi cuenta' })).toHaveFocus()
  })
})
