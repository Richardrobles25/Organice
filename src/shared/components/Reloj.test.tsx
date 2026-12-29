import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { aHora, aMinutos, textoMinutos } from '../lib/reloj'
import { Reloj } from './Reloj'

function Prueba({ inicial, tipo }: { inicial: number; tipo?: 'hora' | 'duracion' }) {
  const [v, setV] = useState(inicial)
  return <Reloj label="Tiempo" value={v} onChange={setV} tipo={tipo} cero="Nada" />
}

describe('Reloj', () => {
  it('pasa entre horas, minutos y texto', () => {
    expect(aHora(615)).toBe('10:15')
    expect(aMinutos('10:15')).toBe(615)
    expect([45, 60, 90, 121, 0].map(textoMinutos)).toEqual([
      '45 minutos',
      '1 hora',
      '1 hora y 30 minutos',
      '2 horas y 1 minuto',
      '0 minutos',
    ])
  })
  it('elige hora y minutos con clic, flechas o escribiendo el número', async () => {
    render(<Prueba inicial={600} />)
    const boton = screen.getByRole('button', { name: 'Tiempo 10:00' })
    await userEvent.click(boton)
    const horas = screen.getByRole('spinbutton', { name: 'Horas' })
    expect(horas).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(boton).toHaveTextContent('11:00')
    await userEvent.click(screen.getByText('35'))
    expect(boton).toHaveTextContent('11:35')
    screen.getByRole('spinbutton', { name: 'Minutos' }).focus()
    await userEvent.keyboard('45')
    expect(boton).toHaveTextContent('11:45')
    await userEvent.keyboard('{Escape}')
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    expect(boton).toHaveFocus()
  })
  it('una duración se lee con palabras y conserva minutos que no van de 5 en 5', async () => {
    render(<Prueba inicial={47} tipo="duracion" />)
    const boton = screen.getByRole('button', { name: 'Tiempo 47 minutos' })
    await userEvent.click(boton)
    expect(screen.getByText('47')).toHaveAttribute('data-elegida')
    await userEvent.click(screen.getAllByText('00')[1])
    expect(boton).toHaveTextContent('Nada')
  })
})
