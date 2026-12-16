import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { faltaEnHorario, quitarHorario, textoDuracion, type Horario } from './horarios'
import { SeccionHorarios } from './SeccionHorarios'
import { aDatos, campoHoras, servicioNuevo, textoHoras } from './servicio'

const { llamadas, estado, CLIENTE } = vi.hoisted(() => {
  const llamadas: unknown[][] = []
  const estado = { errorAlBorrar: null as { code: string } | null }
  const FILAS = [
    { id: 'h2', name: 'Noche', start_time: '18:00:00', end_time: '01:00:00' },
    { id: 'h1', name: 'Mañana', start_time: '10:00:00', end_time: '15:00:00' },
  ]
  const tabla = () => {
    let respuesta: unknown = { data: FILAS, error: null }
    const q: Record<string, unknown> = {
      then: (listo: (r: unknown) => void) => listo(respuesta),
    }
    for (const m of ['select', 'eq', 'single']) q[m] = () => q
    for (const m of ['insert', 'update', 'delete'])
      q[m] = (fila?: unknown) => {
        llamadas.push([m, fila])
        respuesta =
          m === 'delete'
            ? { data: null, error: estado.errorAlBorrar }
            : { data: { id: m === 'insert' ? 'h3' : 'h2' }, error: null }
        return q
      }
    return q
  }
  return { llamadas, estado, CLIENTE: { from: tabla } }
})
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))

const horario = (nombre: string, inicio: string, fin: string): Horario => ({
  id: nombre,
  nombre,
  inicio,
  fin,
})

describe('RF-067 · reglas de los horarios', () => {
  it('calcula cuánto dura, aunque pase de medianoche', () => {
    expect(textoDuracion({ inicio: '15:00', fin: '02:00' })).toBe(
      '11 horas, termina al día siguiente',
    )
    expect(textoDuracion({ inicio: '12:00', fin: '19:30' })).toBe('7 horas y 30 minutos')
  })

  it('pide nombre y horas, y no deja repetirlos', () => {
    const otros = [horario('Noche', '18:00', '01:00')]
    expect(faltaEnHorario({ nombre: '', inicio: '10:00', fin: '15:00' }, otros)).toMatch(
      /Elige cuál/,
    )
    expect(faltaEnHorario({ nombre: 'Día', inicio: '', fin: '15:00' }, otros)).toMatch(/hora/)
    expect(faltaEnHorario({ nombre: 'noche ', inicio: '10:00', fin: '15:00' }, otros)).toMatch(
      /ese nombre/,
    )
    expect(faltaEnHorario({ nombre: 'Tarde', inicio: '18:00', fin: '01:00' }, otros)).toMatch(
      /esas horas/,
    )
    expect(faltaEnHorario({ nombre: 'Día', inicio: '10:00', fin: '15:00' }, otros)).toBeNull()
  })

  it('un salón por evento no guarda horas aparte; un DJ sí', () => {
    const salon = {
      ...servicioNuevo('salones', { pct: 30, exige: true }),
      nombre: 'Terraza',
      duracion: '8',
    }
    expect(campoHoras(salon)).toBeNull()
    expect(textoHoras(salon)).toBeNull()
    expect(aDatos(salon, false).duracionHoras).toBeNull()
    const dj = { ...salon, categoria: 'espectaculos' }
    expect(textoHoras(dj)).toBe('8 horas')
    expect(aDatos(dj, false).duracionHoras).toBe(8)
  })

  it('si ya lo usó una reserva, explica por qué no se quita', async () => {
    estado.errorAlBorrar = { code: '23503' }
    await expect(quitarHorario(CLIENTE as never, 'h1')).rejects.toThrow(/ya se usó/)
  })
})

describe('RF-067 · ¿En qué horarios rentas?', () => {
  beforeEach(() => {
    llamadas.length = 0
    estado.errorAlBorrar = null
  })
  const abrir = async (alEditar = vi.fn()) => {
    render(<SeccionHorarios negocio="n1" salon unidad="fijo" alEditar={alEditar} />)
    await screen.findByText('Mañana')
    return alEditar
  }

  it('cambia un horario a las horas del salón', async () => {
    const alEditar = await abrir()
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar Noche' }))
    expect(alEditar).toHaveBeenLastCalledWith(true)
    await userEvent.click(screen.getByLabelText('Horario'))
    await userEvent.click(screen.getByRole('option', { name: 'Tarde' }))
    for (const [campo, valor] of [
      ['Entregas el lugar', '15:00'],
      ['Te lo regresan', '02:00'],
    ]) {
      await userEvent.clear(screen.getByLabelText(campo))
      await userEvent.type(screen.getByLabelText(campo), valor)
    }
    await userEvent.click(screen.getByRole('button', { name: 'Guardar horario' }))
    expect(
      await screen.findByText('15:00 a 02:00 · 11 horas, termina al día siguiente'),
    ).toBeInTheDocument()
    expect(llamadas).toEqual([
      ['update', { name: 'Tarde', start_time: '15:00', end_time: '02:00' }],
    ])
    expect(alEditar).toHaveBeenLastCalledWith(false)
  })

  it('ofrece los nombres libres y, con Otro, deja escribir uno', async () => {
    await abrir()
    await userEvent.click(screen.getByRole('button', { name: '+ Agregar horario' }))
    const selector = screen.getByLabelText('Horario')
    // Mañana y Noche ya los usa.
    expect(selector).toHaveTextContent('Elige uno')
    await userEvent.click(selector)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Tarde',
      'Día completo',
      'Otro',
    ])
    await userEvent.click(screen.getByRole('option', { name: 'Otro' }))
    await userEvent.type(screen.getByLabelText('¿Cómo se llama?'), 'Tornaboda')
    await userEvent.type(screen.getByLabelText('Entregas el lugar'), '02:00')
    await userEvent.type(screen.getByLabelText('Te lo regresan'), '06:00')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar horario' }))
    expect(await screen.findByText('Tornaboda')).toBeInTheDocument()
    expect(llamadas).toEqual([
      ['insert', { name: 'Tornaboda', start_time: '02:00', end_time: '06:00', provider_id: 'n1' }],
    ])
  })

  it('un horario incompleto no se guarda', async () => {
    await abrir()
    await userEvent.click(screen.getByRole('button', { name: '+ Agregar horario' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar horario' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Elige cuál es')
    expect(llamadas).toEqual([])
  })

  it('se puede quitar uno, pero no el último', async () => {
    await abrir()
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Mañana' }))
    const lista = screen.getByRole('list', { name: 'Tus horarios' })
    expect(within(lista).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Quitar/ })).not.toBeInTheDocument()
  })
})
