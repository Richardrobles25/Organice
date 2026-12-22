import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VisorFotos } from './Galeria'

// Galería de fotos en el teléfono: el recorrido por secciones, la foto en grande y el "atrás".

const fotos = [
  { id: 'a', url: 'https://ejemplo.test/a.jpg', seccion: 'Salón' },
  { id: 'b', url: 'https://ejemplo.test/b.jpg', seccion: 'Salón' },
  { id: 'c', url: 'https://ejemplo.test/c.jpg', seccion: 'Jardín' },
]

beforeEach(async () => {
  // La prueba anterior todavía puede estar quitando su marca del historial.
  await new Promise((listo) => setTimeout(listo, 30))
  window.history.replaceState(null, '')
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
})
afterEach(() => vi.unstubAllGlobals())

describe('Galería en el teléfono', () => {
  it('enseña todas por sección, abre una en grande y al cerrarla vuelve al recorrido', async () => {
    const alCerrar = vi.fn()
    render(<VisorFotos recorrido fotos={fotos} inicio={0} alCerrar={alCerrar} />)
    const secciones = screen.getByRole('navigation', { name: 'Secciones' })
    expect(within(secciones).getAllByRole('button')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Jardín' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ver foto 2 de 3' }))
    const grande = screen.getByRole('dialog', { name: 'Foto 2 de 3' })
    expect(within(grande).getByText('Salón')).toBeInTheDocument()
    await userEvent.click(within(grande).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog', { name: 'Foto 2 de 3' })).toBeNull()
    expect(alCerrar).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(alCerrar).toHaveBeenCalledOnce()
  })

  it('sin recorrido abre directo la foto, con sus acciones', () => {
    render(
      <VisorFotos
        fotos={fotos}
        inicio={2}
        alCerrar={vi.fn()}
        acciones={(f) => <button type="button">Usar como portada {f.id}</button>}
      />,
    )
    expect(screen.getByRole('dialog', { name: 'Foto 3 de 3' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Usar como portada c' })).toBeInTheDocument()
  })

  it('jalar la foto hacia abajo la cierra; un jalón corto no', () => {
    const alCerrar = vi.fn()
    render(<VisorFotos fotos={fotos} inicio={0} alCerrar={alCerrar} />)
    const riel = screen.getByRole('dialog').children[1].children[0]
    const jalar = (hasta: number) => {
      const fin = { clientX: 100, clientY: hasta }
      fireEvent.touchStart(riel, { touches: [{ clientX: 100, clientY: 100 }] })
      fireEvent.touchMove(riel, { touches: [fin] })
      fireEvent.touchEnd(riel, { touches: [], changedTouches: [fin] })
    }
    jalar(150)
    expect(alCerrar).not.toHaveBeenCalled()
    jalar(300)
    expect(alCerrar).toHaveBeenCalledOnce()
  })

  it('el "atrás" del teléfono cierra primero la foto y luego la galería', async () => {
    const alCerrar = vi.fn()
    render(<VisorFotos recorrido fotos={fotos} inicio={0} alCerrar={alCerrar} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto 1 de 3' }))
    window.history.back()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Foto 1 de 3' })).toBeNull())
    expect(alCerrar).not.toHaveBeenCalled()
    window.history.back()
    await waitFor(() => expect(alCerrar).toHaveBeenCalledOnce())
  })
})
