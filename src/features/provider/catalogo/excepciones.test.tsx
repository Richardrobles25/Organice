import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { textoFechas } from './catalogo'
import { LoQueRecibes, SeccionPrecios } from './Secciones'
import { nuevaExcepcion, servicioNuevo, type ServicioEnEdicion } from './servicio'

vi.mock('./SeccionHorarios', () => ({ SeccionHorarios: () => null }))
vi.mock('./SeccionPaquetes', () => ({ SeccionPaquetes: () => null }))
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: null, session: null }) }))

const excepcion = (n: number) => ({
  ...nuevaExcepcion(),
  nombre: `Fecha ${n}`,
  desde: `2027-0${n}-10`,
  hasta: `2027-0${n}-12`,
  cadaAnio: true,
  monto: String(6000 + n),
})

function Pantalla({ cuantas }: { cuantas: number }) {
  const [s, setS] = useState<ServicioEnEdicion>({
    ...servicioNuevo('salones', { pct: 30, exige: true }),
    normal: '5000',
    excepciones: Array.from({ length: cuantas }, (_, i) => excepcion(i + 1)),
  })
  return (
    <>
      <SeccionPrecios s={s} negocio="n1" cambiar={(c) => setS((v) => ({ ...v, ...c }))} />
      <LoQueRecibes s={s} />
    </>
  )
}

describe('RF-062 · excepciones del proveedor', () => {
  it('con pocas se ven abiertas', () => {
    render(<Pantalla cuantas={2} />)
    expect(screen.getByLabelText(/Nombre de la excepción 2/)).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Editar/ })).not.toBeInTheDocument()
  })

  it('con muchas van en renglones y se abren una por una', async () => {
    render(<Pantalla cuantas={9} />)
    expect(screen.queryByLabelText(/Nombre de la excepción/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Editar Fecha 4' }))
    expect(screen.getByLabelText(/Nombre de la excepción 4/)).toHaveValue('Fecha 4')
    await userEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(screen.queryByLabelText(/Nombre de la excepción/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver las 9' })).toBeVisible()
  })

  it('una nueva se abre sola para llenarla', async () => {
    render(<Pantalla cuantas={4} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Agregar excepción' }))
    expect(screen.getByLabelText(/Nombre de la excepción 5/)).toBeVisible()
  })

  it('un rango dentro del mismo mes no repite el mes', () => {
    expect(textoFechas({ desde: '2026-12-24', hasta: '2026-12-26', cadaAnio: true })).toBe(
      '24 al 26 de diciembre · cada año',
    )
  })
})
