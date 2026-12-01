import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Alert } from './Alert'

// Avisos que se ocultan solos: se van al terminar su tiempo, se pausan con el cursor encima y los
// errores se quedan hasta que la persona los cierra.

describe('Alert con tiempo', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('se oculta solo al terminar su tiempo y avisa al cerrarse', () => {
    const onCerrar = vi.fn()
    render(
      <Alert type="success" title="Cambios guardados" duracion={5000} onCerrar={onCerrar}>
        Actualizamos tu perfil.
      </Alert>,
    )
    act(() => vi.advanceTimersByTime(4900))
    expect(screen.getByText('Cambios guardados')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(100))
    expect(screen.getByRole('status')).toHaveAttribute('data-saliendo')
    act(() => vi.advanceTimersByTime(300))
    expect(screen.queryByText('Cambios guardados')).not.toBeInTheDocument()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('no corre el tiempo con el cursor encima y sigue donde se quedó', () => {
    render(<Alert type="success" title="Listo" duracion={5000} />)
    const aviso = screen.getByRole('status')

    act(() => vi.advanceTimersByTime(3000))
    fireEvent.mouseEnter(aviso)
    act(() => vi.advanceTimersByTime(10000))
    expect(aviso).not.toHaveAttribute('data-saliendo')

    fireEvent.mouseLeave(aviso)
    act(() => vi.advanceTimersByTime(1900))
    expect(aviso).not.toHaveAttribute('data-saliendo')
    act(() => vi.advanceTimersByTime(100))
    expect(aviso).toHaveAttribute('data-saliendo')
  })

  it('se cierra con el botón', () => {
    const onCerrar = vi.fn()
    render(<Alert type="success" title="Listo" duracion={5000} onCerrar={onCerrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    act(() => vi.advanceTimersByTime(300))
    expect(screen.queryByText('Listo')).not.toBeInTheDocument()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('sin tiempo, un error se queda en pantalla', () => {
    render(<Alert type="error" title="Correo o contraseña incorrectos" />)
    act(() => vi.advanceTimersByTime(60000))
    expect(screen.getByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos')
    expect(screen.queryByRole('button', { name: 'Cerrar aviso' })).not.toBeInTheDocument()
  })
})
