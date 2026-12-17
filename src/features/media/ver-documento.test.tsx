import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VerDocumento } from './VerDocumento'

const descargar = vi.hoisted(() => vi.fn())
const CLIENTE = vi.hoisted(() => ({ storage: { from: () => ({ download: descargar }) } }))
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))

async function ver(tipo: string) {
  descargar.mockResolvedValue({ data: new Blob(['x'], { type: tipo }), error: null })
  render(<VerDocumento ruta="proveedores/p1/documentos/a" titulo="INE" nombre="ine.jpg" />)
  expect(descargar).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Ver: INE' }))
}

describe('VerDocumento', () => {
  beforeEach(() => {
    descargar.mockReset()
    URL.createObjectURL = vi.fn(() => 'blob:prueba')
    URL.revokeObjectURL = vi.fn()
  })

  it('abre la imagen en la misma página y Escape la cierra', async () => {
    await ver('image/webp')
    expect(await screen.findByRole('img', { name: 'INE' })).toHaveAttribute('src', 'blob:prueba')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:prueba')
    expect(screen.getByRole('button', { name: 'Ver: INE' })).toHaveFocus()
  })

  it('se cierra con la X y al tocar lo negro de los lados, no la foto', async () => {
    await ver('image/webp')
    const foto = await screen.findByRole('img', { name: 'INE' })
    // Una foto parada en una caja de 1000 por 500: se ve de 375 a 625.
    Object.defineProperties(foto, { naturalWidth: { value: 100 }, naturalHeight: { value: 200 } })
    foto.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 500)
    fireEvent.click(foto, { clientX: 500, clientY: 250 })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(foto, { clientX: 200, clientY: 250 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ver: INE' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('muestra un PDF dentro de la ventana', async () => {
    await ver('application/pdf')
    expect(await screen.findByTitle('INE')).toHaveAttribute('src', 'blob:prueba')
  })

  it.each(['text/html', 'image/svg+xml'])('no muestra un archivo %s', async (tipo) => {
    await ver(tipo)
    expect(await screen.findByRole('alert')).toHaveTextContent('no se puede ver aquí')
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('si no se pudo bajar, lo dice', async () => {
    descargar.mockResolvedValue({ data: null, error: new Error('sin permiso') })
    render(<VerDocumento ruta="a" titulo="INE" />)
    await userEvent.click(screen.getByRole('button', { name: 'Ver: INE' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos abrir el documento')
  })
})
