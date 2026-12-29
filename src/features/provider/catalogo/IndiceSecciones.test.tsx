import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { IndiceSecciones } from './IndiceSecciones'

function Pagina({ lista }: { lista: string[] }) {
  const [caja, setCaja] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <IndiceSecciones contenido={caja} label="Secciones" />
      <div ref={setCaja}>
        {lista.map((x) => (
          <section key={x} data-indice={x} aria-label={`Sección ${x}`} />
        ))}
      </div>
    </>
  )
}
const nombres = () => screen.getAllByRole('button').map((b) => b.textContent)

describe('IndiceSecciones', () => {
  it('se arma con las secciones que hay y sigue sus cambios', async () => {
    const { rerender } = render(<Pagina lista={['Datos', 'Tarifas', 'Paquetes']} />)
    expect(nombres()).toEqual(['Datos', 'Tarifas', 'Paquetes'])
    rerender(<Pagina lista={['Datos', 'Tarifas']} />)
    await waitFor(() => expect(nombres()).toEqual(['Datos', 'Tarifas']))
  })
  it('al tocar una, la marca y lleva a ella', async () => {
    const mover = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<Pagina lista={['Datos', 'Tarifas', 'Anticipo']} />)
    await userEvent.click(screen.getByRole('button', { name: 'Tarifas' }))
    expect(mover).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Tarifas' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('region', { name: 'Sección Tarifas' })).toHaveFocus()
    mover.mockRestore()
  })
})
