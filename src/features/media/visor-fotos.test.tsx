import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VisorFotos } from './Galeria'

// Visor de fotos en grande: flechas, teclado, contador y acciones de la foto que se ve.

const fotos = [
  { id: 'a', url: 'https://ejemplo.test/a.jpg', texto: 'Principal' },
  { id: 'b', url: 'https://ejemplo.test/b.jpg' },
  { id: 'c', url: 'https://ejemplo.test/c.jpg' },
]

describe('VisorFotos', () => {
  // Al cerrarse, el visor quita su marca del historial un momento después: que no toque a la siguiente.
  beforeEach(() => new Promise((listo) => setTimeout(listo, 30)))

  it('abre en la foto elegida y se mueve con las flechas y el teclado', async () => {
    render(<VisorFotos fotos={fotos} inicio={1} alCerrar={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Foto 2 de 3' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Foto siguiente' }))
    expect(screen.getByRole('dialog', { name: 'Foto 3 de 3' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(screen.getByRole('dialog', { name: 'Foto 1 de 3' })).toBeInTheDocument()
    expect(screen.getByText('1 de 3')).toBeInTheDocument()
    expect(screen.getByText('Principal')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto 3' }))
    expect(screen.getByRole('dialog', { name: 'Foto 3 de 3' })).toBeInTheDocument()
  })

  it('muestra las acciones de la foto que se ve y se cierra con Escape', () => {
    const alCerrar = vi.fn()
    render(
      <VisorFotos
        fotos={fotos}
        inicio={2}
        alCerrar={alCerrar}
        acciones={(f) => <button type="button">Hacer principal {f.id}</button>}
      />,
    )
    expect(screen.getByRole('button', { name: 'Hacer principal c' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(alCerrar).toHaveBeenCalled()
  })

  it('con recorrido enseña primero todas; con una sola foto la abre en grande', async () => {
    const { rerender } = render(
      <VisorFotos recorrido fotos={fotos} inicio={0} alCerrar={vi.fn()} />,
    )
    expect(screen.queryByRole('dialog', { name: /^Foto/ })).toHaveAccessibleName('Fotos')
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto 2 de 3' }))
    expect(screen.getByRole('dialog', { name: 'Foto 2 de 3' })).toBeInTheDocument()
    rerender(<VisorFotos key="una" recorrido fotos={[fotos[0]]} inicio={0} alCerrar={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Foto 1 de 1' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Foto siguiente' })).toBeNull()
  })
})
