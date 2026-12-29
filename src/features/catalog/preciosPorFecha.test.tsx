import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Tarifa } from '@/shared/lib/tarifas'
import { PreciosPorFecha } from './PreciosPorFecha'

const normal: Tarifa = {
  temporada: null,
  desde: null,
  hasta: null,
  cadaAnio: false,
  dias: null,
  unidad: 'fijo',
  monto: 5000,
}
const fecha = (temporada: string, dia: string, monto: number, hasta = dia): Tarifa => ({
  ...normal,
  temporada,
  desde: dia,
  hasta,
  cadaAnio: true,
  monto,
})
const DIEZ = [
  normal,
  ...Array.from({ length: 9 }, (_, i) => fecha(`Fecha ${i + 1}`, `2027-0${i + 1}-10`, 6000 + i)),
]

describe('RF-062 · precios por fecha', () => {
  it('con pocos precios se ven todos y no hay botón', () => {
    render(
      <PreciosPorFecha
        tarifas={[normal, fecha('Navidad', '2026-12-24', 6000, '2026-12-26')]}
        hoy="2026-12-23"
      />,
    )
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('Navidad').closest('li')).toHaveTextContent(/del 24 al 26 de diciembre/)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('con diez enseña seis y el resto al pedirlo', async () => {
    render(<PreciosPorFecha tarifas={DIEZ} hoy="2026-12-23" />)
    expect(screen.getAllByRole('listitem')).toHaveLength(6)
    await userEvent.click(screen.getByRole('button', { name: 'Ver los 10 precios' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    await userEvent.click(screen.getByRole('button', { name: 'Ver menos' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(6)
  })

  it('el precio de la fecha elegida se marca y nunca queda escondido', () => {
    render(<PreciosPorFecha tarifas={DIEZ} hoy="2026-12-23" fecha="2027-09-10" />)
    expect(screen.getByText('Tu fecha').closest('li')).toHaveTextContent('Fecha 9')
  })
})
