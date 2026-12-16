import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Select } from './Select'

const FRUTAS = [
  { value: 'm', label: 'Mango' },
  { value: 'l', label: 'Limón' },
  { value: 'p', label: 'Piña' },
]

function Prueba({ alCambiar }: { alCambiar: (v: string) => void }) {
  const [v, setV] = useState('m')
  return (
    <label>
      Fruta
      <Select
        value={v}
        options={FRUTAS}
        onChange={(x) => {
          setV(x)
          alCambiar(x)
        }}
      />
    </label>
  )
}

describe('Select', () => {
  it('se elige tocando, y la lista se cierra', async () => {
    const cambio = vi.fn()
    render(<Prueba alCambiar={cambio} />)
    const campo = screen.getByRole('combobox', { name: /^Fruta/ })
    expect(campo).toHaveTextContent('Mango')
    await userEvent.click(campo)
    expect(screen.getByRole('option', { name: 'Mango' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(screen.getByRole('option', { name: 'Piña' }))
    expect(cambio).toHaveBeenCalledExactlyOnceWith('p')
    expect(campo).toHaveTextContent('Piña')
    expect(campo).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() =>
      expect(screen.queryByRole('listbox', { hidden: true })).not.toBeInTheDocument(),
    )
  })

  it('funciona completo con el teclado', async () => {
    const cambio = vi.fn()
    render(<Prueba alCambiar={cambio} />)
    const campo = screen.getByRole('combobox', { name: /^Fruta/ })
    await userEvent.tab()
    await userEvent.keyboard('{Enter}{ArrowDown}{Enter}')
    expect(cambio).toHaveBeenLastCalledWith('l')
    // Las primeras letras, sin importar acentos.
    await userEvent.keyboard('pin ')
    expect(cambio).toHaveBeenCalledTimes(2)
    expect(campo).toHaveTextContent('Piña')
    expect(campo).toHaveFocus()
  })

  it('Esc cierra solo la lista, sin cambiar nada ni cerrar la ventana', async () => {
    const cambio = vi.fn()
    const ventana = vi.fn()
    window.addEventListener('keydown', ventana)
    render(<Prueba alCambiar={cambio} />)
    await userEvent.click(screen.getByLabelText('Fruta'))
    await userEvent.keyboard('{ArrowDown}')
    ventana.mockClear()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByLabelText('Fruta')).toHaveAttribute('aria-expanded', 'false')
    expect(ventana).not.toHaveBeenCalled()
    expect(cambio).not.toHaveBeenCalled()
    window.removeEventListener('keydown', ventana)
  })
})
