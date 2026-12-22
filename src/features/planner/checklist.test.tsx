import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import type { Tarea } from './api'
import { avisosDe, primerDiaDeAviso, siguienteAviso } from './checklist'

const EVENTO = {
  id: 'ev-1',
  name: 'XV de Sofía',
  type: 'xv',
  date: '2031-03-10',
  time_zone: 'America/Mazatlan',
  task_reminders: true,
}

function tarea(n: number, datos: Partial<Tarea>): Tarea {
  return {
    id: `t-${n}`,
    title: `Tarea ${n}`,
    essential: true,
    category: null,
    due_date: null,
    done_at: null,
    done_by: null,
    source: 'plantilla',
    detail: null,
    ...datos,
  }
}

const PLANTILLA: Record<string, { titulo: string; esencial: boolean; dias?: number }[]> = {
  xv: [
    { titulo: 'Elegir el salón', esencial: true, dias: 150 },
    { titulo: 'Coreografía del vals', esencial: false, dias: 60 },
  ],
  boda: [
    { titulo: 'Elegir el salón', esencial: true, dias: 240 },
    { titulo: 'Anillos', esencial: false, dias: 90 },
    { titulo: 'Luna de miel', esencial: false, dias: 60 },
  ],
}

let tareas: Tarea[]
let rpc: ReturnType<typeof vi.fn>
let escrituras: { tabla: string; accion: string; datos?: unknown }[]

function abrir() {
  const tabla = (nombre: string) => {
    let accion = 'select'
    let datos: unknown
    let id: unknown
    const consulta: Record<string, unknown> = {
      insert: (d: unknown) => ((accion = 'insert'), (datos = d), consulta),
      update: (d: unknown) => ((accion = 'update'), (datos = d), consulta),
      delete: () => ((accion = 'delete'), consulta),
      then: (listo: (r: unknown) => unknown) => {
        if (accion !== 'select') escrituras.push({ tabla: nombre, accion, datos })
        if (nombre === 'event_tasks' && accion === 'update') {
          tareas = tareas.map((t) => (t.id === id ? { ...t, ...(datos as Partial<Tarea>) } : t))
        }
        if (nombre === 'event_tasks' && accion === 'delete') {
          tareas = tareas.filter((t) => t.id !== id)
        }
        if (nombre === 'event_tasks' && accion === 'insert') {
          const d = datos as { title: string; essential: boolean; due_date: string | null }
          tareas = [
            ...tareas,
            tarea(9, { title: d.title, essential: d.essential, due_date: d.due_date }),
          ]
        }
        return listo({ data: [], error: null })
      },
    }
    consulta.select = () => consulta
    consulta.eq = (_: string, valor: unknown) => ((id = valor), consulta)
    consulta.maybeSingle = () =>
      Promise.resolve({
        data: nombre === 'event_templates' ? { items: PLANTILLA[id as string] } : EVENTO,
        error: null,
      })
    return consulta
  }
  const session = { user: { id: 'yo', email: 'ana@ejemplo.test', user_metadata: {} } } as Session
  const client = {
    rpc,
    from: vi.fn(tabla),
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: ['/eventos/ev-1/checklist'] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

beforeEach(() => {
  escrituras = []
  tareas = [
    tarea(1, {
      title: 'Elegir el salón',
      category: 'salones',
      due_date: '2030-10-11',
      done_at: '2030-01-01T00:00:00Z',
      done_by: 'reserva',
      detail: 'Salón Las Jacarandas · apartado',
    }),
    tarea(2, { title: 'Contratar banquete', due_date: '2030-11-10' }),
    tarea(3, { title: 'Vestido y accesorios', essential: false }),
  ]
  rpc = vi.fn((nombre: string) =>
    Promise.resolve({ data: nombre === 'checklist' ? tareas : null, error: null }),
  )
})

describe('RF-028 · cuentas de los recordatorios', () => {
  it('dice cuáles avisos quedan según lo que falta', () => {
    expect(avisosDe('2031-03-10', '2031-02-01')).toBe('7, 3 y 1 día antes')
    expect(avisosDe('2031-03-10', '2031-03-06')).toBe('3 y 1 día antes')
    expect(avisosDe('2031-03-10', '2031-03-09')).toBe('1 día antes')
    expect(avisosDe('2031-03-10', '2031-03-10')).toBeNull()
  })

  it('si ya salió el aviso de hoy (9 a. m. en la zona del evento), el siguiente es mañana', () => {
    // 15:59 UTC = 8:59 en Tepic; 16:00 UTC = 9:00.
    expect(primerDiaDeAviso('America/Mazatlan', new Date('2031-03-08T15:59:00Z'))).toBe(
      '2031-03-08',
    )
    expect(primerDiaDeAviso('America/Mazatlan', new Date('2031-03-08T16:00:00Z'))).toBe(
      '2031-03-09',
    )
    // Fin de mes y de año.
    expect(primerDiaDeAviso('America/Mazatlan', new Date('2031-12-31T20:00:00Z'))).toBe(
      '2032-01-01',
    )
    // De noche en Tepic ya es otro día en UTC: cuenta el día de Tepic.
    expect(primerDiaDeAviso('America/Mazatlan', new Date('2031-03-09T05:00:00Z'))).toBe(
      '2031-03-09',
    )
  })

  it('el siguiente aviso es el de la tarea pendiente más próxima', () => {
    const lista = [
      tarea(1, { due_date: '2031-03-01', done_at: '2031-01-01T00:00:00Z' }),
      tarea(2, { due_date: '2031-03-20' }),
      tarea(3, { due_date: '2031-03-12' }),
      tarea(4, {}),
    ]
    expect(siguienteAviso(lista, '2031-03-08')).toEqual({ tarea: lista[2], dia: '2031-03-09' })
    expect(siguienteAviso(lista, '2031-03-12')).toEqual({ tarea: lista[1], dia: '2031-03-13' })
    expect(siguienteAviso([tarea(5, {})], '2031-03-08')).toBeNull()
  })
})

describe('RF-028 · checklist del evento', () => {
  it('enseña esenciales y opcionales, el avance y lo que palomeó una reserva', async () => {
    abrir()
    expect(await screen.findByRole('heading', { name: 'Checklist · XV de Sofía' })).toBeVisible()
    expect(await screen.findByText('1 de 3 listas')).toBeInTheDocument()

    const esenciales = screen.getByRole('region', { name: 'Esenciales' })
    const salon = within(esenciales).getByRole('checkbox', { name: /Elegir el salón/ })
    expect(salon).toBeChecked()
    expect(salon).toBeDisabled()
    expect(within(esenciales).getByText('Salón Las Jacarandas · apartado')).toBeInTheDocument()
    expect(within(esenciales).getByText('Antes del 10/11/2030')).toBeInTheDocument()

    const opcionales = screen.getByRole('region', { name: 'Opcionales' })
    expect(within(opcionales).getByText('Sin fecha')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'XV años' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Siguiente aviso: “Contratar banquete” · 03\/11\/2030/)).toBeVisible()
  })

  it('palomea, quita y cambia de plantilla', async () => {
    abrir()
    const banquete = await screen.findByRole('checkbox', { name: /Contratar banquete/ })
    await userEvent.click(banquete)
    expect(banquete).toBeChecked()
    expect(escrituras.at(-1)).toMatchObject({
      tabla: 'event_tasks',
      accion: 'update',
      datos: { done_at: expect.any(String) },
    })

    await userEvent.click(screen.getByRole('button', { name: 'Quitar “Vestido y accesorios”' }))
    expect(escrituras.at(-1)).toMatchObject({ tabla: 'event_tasks', accion: 'delete' })
    expect(await screen.findByText('2 de 2 listas')).toBeInTheDocument()
    expect(screen.queryByText('Vestido y accesorios')).not.toBeInTheDocument()

    // Cambiar de plantilla pide confirmar, y dice qué se quita.
    await userEvent.click(screen.getByRole('button', { name: 'Boda' }))
    const ventana = screen.getByRole('dialog', { name: 'Plantilla de Boda' })
    expect(
      await within(ventana).findByText('Trae 3 tareas, 1 esencial.', { exact: false }),
    ).toBeVisible()
    expect(within(ventana).getByText('Luna de miel')).toBeInTheDocument()
    expect(
      within(ventana).getByText(/Se quitan las tareas de la plantilla de XV años/),
    ).toBeVisible()
    await userEvent.click(within(ventana).getByRole('button', { name: 'Cancelar' }))
    expect(rpc).not.toHaveBeenCalledWith('usar_plantilla', expect.anything())

    await userEvent.click(screen.getByRole('button', { name: 'Boda' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Usar plantilla' }))
    expect(rpc).toHaveBeenCalledWith('usar_plantilla', { p_event: 'ev-1', p_type: 'boda' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sin tareas no pone la plantilla sola: la ofrece', async () => {
    tareas = []
    abrir()
    expect(await screen.findByRole('heading', { name: 'Tu checklist está vacío' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'XV años' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Sin plantilla')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ver plantilla de XV años' }))
    const ventana = screen.getByRole('dialog', { name: 'Plantilla de XV años' })
    expect(await within(ventana).findByText('Coreografía del vals')).toBeInTheDocument()
    expect(within(ventana).queryByText(/Se quitan/)).not.toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalledWith('usar_plantilla', expect.anything())

    await userEvent.click(within(ventana).getByRole('button', { name: 'Usar plantilla' }))
    expect(rpc).toHaveBeenCalledWith('usar_plantilla', { p_event: 'ev-1', p_type: 'xv' })
  })

  it('agrega una tarea propia y apaga los recordatorios', async () => {
    abrir()
    await screen.findByText('1 de 3 listas')

    await userEvent.click(screen.getByRole('button', { name: '+ Agregar tarea' }))
    const ventana = screen.getByRole('dialog', { name: 'Agregar tarea' })
    await userEvent.click(within(ventana).getByRole('button', { name: 'Agregar' }))
    expect(within(ventana).getByText('Escribe la tarea (al menos 3 letras).')).toBeVisible()

    await userEvent.type(within(ventana).getByRole('textbox', { name: 'Tarea' }), 'Mariachi')
    await userEvent.click(within(ventana).getByRole('checkbox', { name: /Es esencial/ }))
    await userEvent.click(within(ventana).getByRole('button', { name: 'Agregar' }))

    expect(await screen.findByText('1 de 4 listas')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(escrituras).toContainEqual({
      tabla: 'event_tasks',
      accion: 'insert',
      datos: { event_id: 'ev-1', title: 'Mariachi', essential: true, due_date: null },
    })

    await userEvent.click(screen.getByRole('switch', { name: 'Avisarme 7, 3 y 1 día antes' }))
    expect(screen.getByText('Los recordatorios están apagados.')).toBeVisible()
    expect(escrituras.at(-1)).toEqual({
      tabla: 'events',
      accion: 'update',
      datos: { task_reminders: false },
    })
  })
})
