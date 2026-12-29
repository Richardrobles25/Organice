import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import {
  bloqueables,
  esDia,
  horarioLibre,
  numeroWhatsapp,
  opcionesHasta,
  proximaFecha,
  fechasEntre,
  ocupacion,
  rangoDe,
  resumenDia,
  semanaDe,
  sumarMeses,
  textoCierre,
  textoConflictos,
  textoSemana,
  textoTareas,
  type Agenda,
  type Celda,
  type Cierre,
  type EventoPropio,
  type FechaAnual,
  type Tarea,
} from './agenda'
import { acomodar, bloquesDe, limites, textoReglas } from './porHoras'

const SESION = {
  user: { id: 'p1', email: 'salon@ejemplo.test', user_metadata: { full_name: 'Carmen' } },
} as unknown as Session

const negocio = {
  id: 'n1',
  name: 'Salón Las Jacarandas',
  description: null,
  state: 'Nayarit',
  municipality: 'Tepic',
  colonia: null,
  time_zone: 'America/Mazatlan',
  status: 'aprobado',
  submitted_at: '2026-12-01T00:00:00Z',
  categorias: ['salones'],
  whatsapp: null,
  person_type: 'fisica',
}

const celda = (turno: string, o: Partial<Celda> = {}): Celda => ({
  turno,
  pasado: false,
  total: 1,
  libres: 1,
  reservas: [],
  bloqueos: [],
  ...o,
})

const ESPECIALES: Record<string, Celda[]> = {
  '2099-02-13': [celda('t1'), celda('t2', { libres: 0, reservas: ['r1'] })],
  '2099-02-20': [celda('t1'), celda('t2', { libres: 0, reservas: ['r2'] })],
  '2099-02-09': [
    celda('t1', { libres: 0, bloqueos: ['b1'] }),
    celda('t2', { libres: 0, bloqueos: ['b1'] }),
  ],
  '2099-02-11': [celda('t1'), celda('t2', { libres: 0, bloqueos: ['b2'] })],
}

const VENTANA = {
  meses: 12,
  hasta: '2100-02-01',
  abiertas: [] as string[],
  esperan: [] as Agenda['ventana']['esperan'],
}

const ANUALES: FechaAnual[] = [
  {
    id: null,
    clave: 'anio_nuevo',
    nombre: 'Año Nuevo',
    grupo: 'oficial',
    mes: null,
    dia: null,
    proxima: '2100-01-01',
    activo: false,
    hasta: null,
  },
  {
    id: 'y1',
    clave: 'navidad',
    nombre: 'Navidad',
    grupo: 'oficial',
    mes: null,
    dia: null,
    proxima: '2099-12-25',
    activo: true,
    hasta: null,
  },
]

function agenda(o: Partial<Agenda> = {}): Agenda {
  const { desde, hasta } = rangoDe('2099-02')
  const reserva = {
    folio: 'R-1001',
    servicio: 'Renta del salón',
    turno: 'Noche',
    inicio: '18:00',
    fin: '01:00',
    dias: 1,
    invitados: 150,
    anticipo: 1000,
  }
  return {
    hoy: '2099-02-01',
    turnos: [
      { id: 't1', nombre: 'Mañana', inicio: '10:00', fin: '15:00' },
      { id: 't2', nombre: 'Noche', inicio: '18:00', fin: '01:00' },
    ],
    servicios: [{ id: 's1', nombre: 'Renta del salón' }],
    dias: fechasEntre(desde, hasta).map((dia) => ({
      dia,
      turnos: ESPECIALES[dia] ?? [celda('t1'), celda('t2')],
    })),
    reservas: [
      {
        ...reserva,
        id: 'r1',
        status: 'anticipo_pagado',
        cliente: 'Ana G.',
        tipoEvento: 'boda',
        dia: '2099-02-13',
        pagado: 1000,
      },
      {
        ...reserva,
        id: 'r2',
        status: 'confirmada',
        cliente: 'Luis T.',
        tipoEvento: 'xv_anos',
        dia: '2099-02-20',
        pagado: 0,
      },
    ],
    eventos: [],
    externos: [],
    porHoras: null,
    tareas: [],
    bloqueos: [
      {
        id: 'b1',
        tipo: 'cerrado',
        motivo: 'Vacaciones',
        turno: null,
        servicio: null,
        semanal: false,
        anual: false,
        juntos: 3,
      },
      {
        id: 'b2',
        tipo: 'vendido_fuera',
        motivo: null,
        turno: 't2',
        servicio: null,
        semanal: false,
        anual: false,
        juntos: 1,
      },
    ],
    cierres: [],
    ventana: VENTANA,
    anuales: ANUALES,
    ...o,
  }
}

const EVENTO: EventoPropio = {
  id: 'e1',
  dia: '2099-02-17',
  titulo: 'Bautizo',
  cliente: 'Rosa Pérez',
  telefono: '311 123 4567',
  lugar: 'Jardín Las Flores',
  invitados: 90,
  precio: 8500,
  notas: 'Llegar a las 4',
  servicioId: 's1',
  servicio: 'Renta del salón',
  turnoId: 't2',
  completo: false,
  inicio: '18:00',
  fin: '01:00',
  turnos: ['t2'],
}

const tarea = (o: Partial<Tarea> = {}): Tarea => ({
  id: 'c1',
  tipo: 'cita',
  titulo: 'Degustación',
  dia: '2099-02-13',
  inicio: '11:00',
  fin: null,
  cliente: 'Rosa Pérez',
  telefono: '311 123 4567',
  lugar: null,
  notas: null,
  hecho: false,
  ...o,
})
const pendiente = (o: Partial<Tarea> = {}) =>
  tarea({
    id: 'p1',
    tipo: 'pendiente',
    titulo: 'Cobrar saldo',
    inicio: null,
    cliente: null,
    telefono: null,
    ...o,
  })

const cierre = (o: Partial<Cierre>): Cierre => ({
  id: 'c1',
  tipo: 'cerrado',
  motivo: null,
  servicio: null,
  turno: null,
  desde: '2099-02-08',
  hasta: '2099-02-10',
  fechas: 3,
  semana: [],
  ...o,
})

function abrir(ruta = '/proveedor/calendario?dia=2099-02-13', respuestas = {}) {
  const todas: Record<string, unknown> = {
    mi_negocio: [negocio],
    calendario_proveedor: agenda(),
    block_dates: {
      blocked: [{ blockId: 'x', date: '2099-02-13' }],
      conflicts: [],
      already: [],
    },
    block_weekly: { groupId: 'g', conflicts: [] },
    unblock_dates: 1,
    booking_window: VENTANA,
    set_booking_window: { ...VENTANA, meses: 3, hasta: '2099-05-01' },
    open_dates: VENTANA,
    list_yearly_closures: ANUALES,
    list_own_events: [],
    list_agenda_items: [],
    save_agenda_item: tarea(),
    save_own_event: EVENTO,
    delete_own_event: null,
    ocupado_externo: [],
    agenda_por_horas: null,
    mis_calendarios_externos: { calendarios: [], choques: [] },
    enlace_calendario: { clave: 'abc', leido: null },
    save_yearly_closures: { guardadas: 3, conflicts: [] },
    ...respuestas,
  }
  const rpc = vi.fn((nombre: string) => {
    const r = todas[nombre] ?? []
    return Promise.resolve(
      r instanceof Error
        ? { data: null, error: { message: r.message, code: 'ORINV' } }
        : { data: r, error: null },
    )
  })
  const invoke = vi.fn<
    (funcion: string, o: { body: unknown }) => Promise<{ data: unknown; error: unknown }>
  >(() => Promise.resolve({ data: { id: 'x' }, error: null }))
  const client = {
    functions: { invoke },
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    rpc,
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { rpc, router, invoke }
}

/** Abre un `Select` y toca una de sus opciones. */
async function elegir(campo: HTMLElement, opcion: string) {
  await userEvent.click(campo)
  await userEvent.click(screen.getByRole('option', { name: opcion }))
}

describe('Reglas del calendario', () => {
  it('cuenta fechas, semanas y meses sin saltarse ninguno', () => {
    expect(rangoDe('2027-02')).toEqual({ desde: '2027-02-01', hasta: '2027-02-28' })
    expect(rangoDe('2027-05')).toEqual({ desde: '2027-04-26', hasta: '2027-06-06' })
    expect(semanaDe('2027-02-14')[0]).toBe('2027-02-08')
    expect(sumarMeses('2027-01-31', 1)).toBe('2027-02-28')
    expect(sumarMeses('2026-12-01', 1)).toBe('2027-01-01')
    expect(fechasEntre('2027-02-27', '2027-03-02')).toHaveLength(4)
    expect(esDia('2027-02-31')).toBe(false)
    expect(esDia('hola')).toBe(false)
  })

  it('resume cada día: reservado, sin pago, bloqueado o bloqueado en parte', () => {
    const a = agenda()
    const dia = (d: string) => a.dias.find((x) => x.dia === d)!
    expect(resumenDia(a, dia('2099-02-13')).estado).toBe('reservado')
    expect(resumenDia(a, dia('2099-02-20')).estado).toBe('sin_pago')
    expect(resumenDia(a, dia('2099-02-09')).estado).toBe('bloqueado')
    expect(resumenDia(a, dia('2099-02-11'))).toMatchObject({ estado: 'libre', parcial: true })
    expect(bloqueables(dia('2099-02-13')).map((t) => t.turno)).toEqual(['t1'])
    expect(ocupacion(a, '2099-02')).toMatchObject({
      dias: 28,
      ocupados: 3,
      reservados: 1,
      pendientes: 1,
      bloqueados: 1,
    })
  })

  it('describe los cierres y los choques en español', () => {
    expect(textoCierre(cierre({}))).toBe('08 feb al 10 feb')
    expect(textoCierre(cierre({ hasta: '2099-02-08', fechas: 1 }))).toBe('08 feb')
    expect(textoCierre(cierre({ hasta: '2099-02-20', fechas: 3 }))).toBe(
      '3 fechas, del 08 feb al 20 feb',
    )
    expect(textoCierre(cierre({ semana: [1, 2], hasta: null, fechas: 0 }))).toBe(
      'Cada lunes y martes',
    )
    expect(textoSemana(semanaDe('2027-02-14'))).toBe('08 al 14 feb 2027')
    expect(textoSemana(semanaDe('2027-03-31'))).toBe('29 mar al 04 abr 2027')
    expect(textoConflictos(['2099-02-13'])).toBe('El 13 de febrero ya tiene reserva')
    expect(textoConflictos(['2099-02-13', '2099-02-20'])).toBe(
      'El 13 de febrero y el 20 de febrero ya tienen reserva',
    )
  })
})

describe('Fechas de cada año', () => {
  it('calcula la próxima vez y las opciones de duración', () => {
    expect(proximaFecha(12, 25, '2026-12-16')).toBe('2026-12-25')
    expect(proximaFecha(5, 10, '2026-12-16')).toBe('2027-05-10')
    expect(proximaFecha(2, 29, '2026-12-16')).toBe('2027-02-28')
    expect(opcionesHasta({ proxima: '2027-05-10', hasta: 2030 }).map((o) => o.texto)).toEqual([
      'Solo 2027',
      '2 años (hasta 2028)',
      '3 años (hasta 2029)',
      '4 años (hasta 2030)',
      '5 años (hasta 2031)',
    ])
  })

  it('elige festivos por un año o siempre, y agrega un día propio', async () => {
    const { rpc } = abrir()
    expect(await screen.findByText('Cada año')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Editar' }))
    const v = within(screen.getByRole('dialog'))
    expect(v.getByRole('checkbox', { name: /Navidad/ })).toBeChecked()
    await userEvent.click(v.getByRole('checkbox', { name: /Año Nuevo/ }))
    await elegir(v.getByLabelText('Hasta cuándo: Año Nuevo'), 'Solo 2100')

    await userEvent.type(v.getByLabelText('Nombre'), 'Aniversario')
    await elegir(v.getByLabelText('Mes'), 'junio')
    await elegir(v.getByLabelText('Día'), '3')
    // Sin tocar "Agregar" no se pierde: avisa.
    await userEvent.click(v.getByRole('button', { name: 'Guardar 2 fechas' }))
    expect(v.getByText(/Toca “Agregar” para incluir “Aniversario”/)).toBeInTheDocument()
    await userEvent.click(v.getByRole('button', { name: 'Agregar' }))
    expect(v.getByRole('checkbox', { name: /Aniversario.*03 jun 2099/ })).toBeChecked()

    await userEvent.click(v.getByRole('button', { name: 'Guardar 3 fechas' }))
    expect(rpc).toHaveBeenCalledWith('save_yearly_closures', {
      p_provider: 'n1',
      p_items: [
        { id: null, clave: 'anio_nuevo', nombre: 'Año Nuevo', mes: null, dia: null, hasta: 2100 },
        { id: 'y1', clave: 'navidad', nombre: 'Navidad', mes: null, dia: null, hasta: null },
        { id: null, clave: null, nombre: 'Aniversario', mes: 6, dia: 3, hasta: null },
      ],
    })
    expect(await screen.findByText('Tus fechas de cada año quedaron guardadas')).toBeInTheDocument()
  })

  it('al quitar una desde el calendario pregunta si solo ese año o todos', async () => {
    const { rpc } = abrir('/proveedor/calendario?dia=2099-02-09', {
      calendario_proveedor: agenda({
        bloqueos: agenda().bloqueos.map((b) => ({ ...b, anual: true, motivo: 'Mi día' })),
      }),
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar bloqueo: Mi día' }))
    const v = within(screen.getByRole('dialog'))
    expect(v.getByRole('button', { name: 'Quitarla de todos los años' })).toBeInTheDocument()
    await userEvent.click(v.getByRole('button', { name: 'Solo el 09 feb 2099' }))
    expect(rpc).toHaveBeenCalledWith('unblock_dates', { p_block: 'b1', p_group: false })
  })
})

describe('Eventos propios', () => {
  it('cuentan como ocupados y proponen el horario que queda libre', () => {
    const a = agenda({ eventos: [EVENTO] })
    const dia = a.dias.find((x) => x.dia === '2099-02-17')!
    expect(resumenDia(a, dia)).toMatchObject({ estado: 'propio', eventos: [{ id: 'e1' }] })
    expect(ocupacion(a, '2099-02')).toMatchObject({ ocupados: 4, propios: 1 })
    expect(horarioLibre(a, '2099-02-13')).toBe('t1')
    expect(horarioLibre(a, '2099-02-17')).toBeUndefined()
    expect(numeroWhatsapp('311 123 4567')).toBe('523111234567')
    expect(numeroWhatsapp('+1 (305) 555-0100')).toBe('13055550100')
  })

  it('agrega uno con sus datos y lleva el calendario a su fecha', async () => {
    const { rpc, router } = abrir()
    await screen.findByRole('heading', { name: 'Ocupación del mes' })
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    const v = within(screen.getByRole('dialog', { name: 'Agregar evento' }))
    // Ese día la noche ya está reservada: propone la mañana.
    expect(v.getByLabelText('Horario')).toHaveTextContent(/^Mañana/)
    await userEvent.click(v.getByRole('button', { name: 'Agregar evento' }))
    expect(v.getByText('Escribe qué evento es.')).toBeInTheDocument()

    await userEvent.click(v.getByRole('button', { name: 'Bautizo' }))
    await userEvent.type(v.getByLabelText('Cliente'), 'Rosa Pérez')
    await userEvent.clear(v.getByLabelText('Fecha'))
    await userEvent.type(v.getByLabelText('Fecha'), '2099-02-17')
    await elegir(v.getByLabelText('Horario'), 'Otras horas')
    await userEvent.type(v.getByLabelText('Empieza'), '20:00')
    await userEvent.type(v.getByLabelText('Termina'), '02:00')
    expect(v.getByText('Termina al día siguiente.')).toBeInTheDocument()
    await userEvent.type(v.getByLabelText(/Precio acordado/), '$8,500.50')
    await userEvent.click(v.getByRole('button', { name: 'Agregar evento' }))

    expect(rpc).toHaveBeenCalledWith('save_own_event', {
      p_provider: 'n1',
      p_event: null,
      p_data: {
        titulo: 'Bautizo',
        cliente: 'Rosa Pérez',
        telefono: null,
        dia: '2099-02-17',
        servicio: 's1',
        turno: null,
        inicio: '20:00',
        fin: '02:00',
        lugar: null,
        invitados: null,
        precio: 8500.5,
        notas: null,
      },
    })
    expect(await screen.findByText('Evento agregado')).toBeInTheDocument()
    expect(router.state.location.search).toContain('dia=2099-02-17')
  })

  it('enseña sus datos, y para eliminarlo pregunta antes', async () => {
    const { rpc } = abrir('/proveedor/calendario?dia=2099-02-17', { list_own_events: [EVENTO] })
    expect(
      await screen.findByRole('button', { name: /17 de febrero.*Evento tuyo, Bautizo · Rosa/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('Jardín Las Flores')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Llamar' })).toHaveAttribute('href', 'tel:3111234567')
    await userEvent.click(screen.getByRole('button', { name: /Editar evento: Bautizo/ }))
    const v = within(screen.getByRole('dialog', { name: 'Editar evento' }))
    expect(v.getByLabelText('Cliente')).toHaveValue('Rosa Pérez')
    await userEvent.click(v.getByRole('button', { name: 'Eliminar evento' }))
    expect(rpc).not.toHaveBeenCalledWith('delete_own_event', expect.anything())
    await userEvent.click(v.getByRole('button', { name: 'Sí, eliminar' }))
    expect(rpc).toHaveBeenCalledWith('delete_own_event', { p_event: 'e1' })
    expect(await screen.findByText('Evento eliminado')).toBeInTheDocument()
  })

  it('si el horario ya se ocupó, lo dice y conserva lo escrito', async () => {
    abrir('/proveedor/calendario?dia=2099-02-17', {
      list_own_events: [EVENTO],
      save_own_event: new Error('Ese horario ya está ocupado con una reserva u otro evento'),
    })
    await userEvent.click(await screen.findByRole('button', { name: /Editar evento: Bautizo/ }))
    const v = within(screen.getByRole('dialog'))
    await userEvent.click(v.getByRole('button', { name: 'Guardar cambios' }))
    expect(await v.findByText(/ya está ocupado con una reserva/)).toBeInTheDocument()
    expect(v.getByLabelText('Cliente')).toHaveValue('Rosa Pérez')
  })
})

describe('Citas y pendientes', () => {
  it('no ocupan la fecha y se cuentan las que faltan', () => {
    const a = agenda({ tareas: [tarea({ dia: '2099-02-17' })] })
    const dia = a.dias.find((x) => x.dia === '2099-02-17')!
    expect(resumenDia(a, dia).estado).toBe('libre')
    expect(textoTareas([tarea(), pendiente(), pendiente()])).toBe('1 cita y 2 pendientes')
    expect(textoTareas([pendiente({ hecho: true })])).toBe('')
  })

  it('agrega una cita desde la misma ventana y avisa de lo que ya hay ese día', async () => {
    const { rpc } = abrir()
    await screen.findByRole('heading', { name: 'Ocupación del mes' })
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cita' }))
    const v = within(screen.getByRole('dialog', { name: 'Agregar cita' }))
    expect(v.getByText(/Ese día ya tienes: Boda de 18:00 a 01:00/i)).toBeInTheDocument()
    await userEvent.click(v.getByRole('button', { name: 'Degustación' }))
    await userEvent.click(v.getByRole('button', { name: 'Agregar cita' }))
    expect(v.getByText('Pon la hora de la cita.')).toBeInTheDocument()
    await userEvent.type(v.getByLabelText('Empieza'), '11:00')
    await userEvent.click(v.getByRole('button', { name: 'Agregar cita' }))
    expect(rpc).toHaveBeenCalledWith('save_agenda_item', {
      p_provider: 'n1',
      p_item: null,
      p_data: {
        tipo: 'cita',
        titulo: 'Degustación',
        dia: '2099-02-13',
        inicio: '11:00',
        fin: null,
        cliente: null,
        telefono: null,
        lugar: null,
        notas: null,
      },
    })
    expect(await screen.findByText('Cita agregada')).toBeInTheDocument()
  })

  it('marca hecho un atrasado sin quitarlo de golpe', async () => {
    const { rpc } = abrir(undefined, {
      list_agenda_items: [pendiente({ dia: '2099-01-30' }), tarea()],
    })
    const sigue = within(await screen.findByRole('region', { name: 'Lo que sigue' }))
    expect(sigue.getByText(/Atrasado · 30 ene/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /13 de febrero.*Boda · Ana G\., 1 cita/ }),
    ).toBeInTheDocument()
    await userEvent.click(sigue.getByRole('checkbox', { name: /Cobrar saldo/ }))
    expect(rpc).toHaveBeenCalledWith('set_agenda_item_done', { p_item: 'p1', p_done: true })
    expect(sigue.getByRole('checkbox', { name: /Cobrar saldo/ })).toBeChecked()
  })

  it('si no se pudo marcar, regresa como estaba y lo dice', async () => {
    abrir(undefined, {
      list_agenda_items: [pendiente({ dia: '2099-02-20' })],
      set_agenda_item_done: new Error('Ese pendiente ya no existe'),
    })
    const sigue = within(await screen.findByRole('region', { name: 'Lo que sigue' }))
    await userEvent.click(sigue.getByRole('checkbox'))
    expect(await screen.findByText('Ese pendiente ya no existe')).toBeInTheDocument()
    expect(sigue.getByRole('checkbox')).not.toBeChecked()
  })

  it('para eliminar una cita pregunta antes', async () => {
    const { rpc } = abrir('/proveedor/calendario?dia=2099-02-13&vista=dia', {
      list_agenda_items: [tarea()],
    })
    // Sale en su día y en "Lo que sigue".
    const [editar] = await screen.findAllByRole('button', { name: 'Editar cita: Degustación' })
    await userEvent.click(editar)
    const v = within(screen.getByRole('dialog', { name: 'Editar cita' }))
    await userEvent.click(v.getByRole('button', { name: 'Eliminar cita' }))
    expect(rpc).not.toHaveBeenCalledWith('delete_agenda_item', expect.anything())
    await userEvent.click(v.getByRole('button', { name: 'Sí, eliminar' }))
    expect(rpc).toHaveBeenCalledWith('delete_agenda_item', { p_item: 'c1' })
  })
})

describe('Pantalla del calendario (RF-064)', () => {
  it('mes: muestra las reservas y bloqueos, y el detalle del día elegido', async () => {
    abrir()
    expect(
      await screen.findByRole('button', { name: /13 de febrero.*Reservado.*Ana G\./ }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /20 de febrero.*Sin pago/ })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /9 de febrero.*Bloqueado, Vacaciones/ }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver reserva' })).toHaveAttribute(
      'href',
      '/proveedor/reservas/r1',
    )
    expect(screen.getByText('3 de 28 días')).toBeInTheDocument()
  })

  it('en un día con reserva solo bloquea los horarios que quedan libres', async () => {
    const { rpc } = abrir()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Bloquear lo que queda libre' }),
    )
    const bloqueos = rpc.mock.calls.filter(([n]) => n === 'block_dates')
    expect(bloqueos).toEqual([
      ['block_dates', expect.objectContaining({ p_dates: ['2099-02-13'], p_shift: 't1' })],
    ])
    expect(await screen.findByText('Bloqueaste lo que quedaba libre')).toBeInTheDocument()
  })

  it('bloquear varias fechas: manda el rango y avisa de la que ya tiene reserva', async () => {
    const { rpc } = abrir('/proveedor/calendario?dia=2099-02-12', {
      block_dates: {
        blocked: [
          { blockId: 'x', date: '2099-02-12' },
          { blockId: 'y', date: '2099-02-14' },
        ],
        conflicts: ['2099-02-13'],
        already: [],
      },
    })
    const abrirVentana = screen.findByRole('button', { name: 'Bloquear fechas' })
    await waitFor(async () => expect(await abrirVentana).toBeEnabled())
    await userEvent.click(await abrirVentana)
    const v = within(screen.getByRole('dialog', { name: 'Bloquear fechas' }))
    await userEvent.click(v.getByRole('button', { name: '12 de febrero de 2099' }))
    await userEvent.click(v.getByRole('button', { name: '14 de febrero de 2099' }))
    await userEvent.type(v.getByLabelText(/Motivo/), 'Vacaciones')
    await userEvent.click(v.getByRole('button', { name: 'Bloquear 3 fechas' }))
    expect(rpc).toHaveBeenCalledWith('block_dates', {
      p_provider: 'n1',
      p_dates: ['2099-02-12', '2099-02-13', '2099-02-14'],
      p_shift: null,
      p_service: null,
      p_kind: 'cerrado',
      p_reason: 'Vacaciones',
    })
    expect(await screen.findByText('2 fechas bloqueadas')).toBeInTheDocument()
    expect(screen.getByText(/El 13 de febrero ya tiene reserva/)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('cerrar cada semana pide al menos un día', async () => {
    const { rpc } = abrir()
    const boton = await screen.findByRole('button', { name: 'Bloquear fechas' })
    await waitFor(() => expect(boton).toBeEnabled())
    await userEvent.click(boton)
    const v = within(screen.getByRole('dialog'))
    await userEvent.click(v.getByRole('button', { name: 'Cada semana' }))
    await userEvent.click(v.getByRole('button', { name: 'Guardar cierre' }))
    expect(v.getByText('Elige al menos un día de la semana.')).toBeInTheDocument()
    await userEvent.click(v.getByRole('button', { name: 'lunes' }))
    await userEvent.click(v.getByRole('button', { name: 'Guardar cierre' }))
    expect(rpc).toHaveBeenCalledWith('block_weekly', expect.objectContaining({ p_weekdays: [1] }))
    expect(await screen.findByText('Cierre semanal guardado')).toBeInTheDocument()
  })

  it('si la base lo rechaza, la ventana sigue abierta con el motivo', async () => {
    abrir(undefined, { block_dates: new Error('Primero da de alta tus horarios') })
    const boton = await screen.findByRole('button', { name: 'Bloquear fechas' })
    await waitFor(() => expect(boton).toBeEnabled())
    await userEvent.click(boton)
    const v = within(screen.getByRole('dialog'))
    await userEvent.click(v.getByRole('button', { name: 'Bloquear fecha' }))
    expect(await v.findByText('Primero da de alta tus horarios')).toBeInTheDocument()
    expect(v.getByRole('button', { name: 'Bloquear fecha' })).toBeEnabled()
  })

  it('día: bloquea un horario o anota ahí un evento', async () => {
    const { rpc } = abrir('/proveedor/calendario?dia=2099-02-13&vista=dia')
    const manana = within(await screen.findByRole('region', { name: 'Mañana' }))
    const noche = within(screen.getByRole('region', { name: 'Noche' }))
    expect(noche.queryByRole('button')).not.toBeInTheDocument()
    await userEvent.click(manana.getByRole('button', { name: 'Bloquear este horario' }))
    expect(rpc).toHaveBeenCalledWith(
      'block_dates',
      expect.objectContaining({ p_dates: ['2099-02-13'], p_shift: 't1', p_kind: 'cerrado' }),
    )
    expect(await screen.findByText('Horario bloqueado')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Agregar evento: Mañana' }))
    expect(screen.getByLabelText('Horario')).toHaveTextContent(/^Mañana/)
  })

  it('quitar unas vacaciones pregunta si solo ese día o todas', async () => {
    const { rpc } = abrir('/proveedor/calendario?dia=2099-02-09')
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar bloqueo: Vacaciones' }))
    const v = within(screen.getByRole('dialog', { name: '¿Quitar este bloqueo?' }))
    expect(rpc).not.toHaveBeenCalledWith('unblock_dates', expect.anything())
    expect(v.getByRole('button', { name: 'Solo el 09 feb' })).toBeInTheDocument()
    await userEvent.click(v.getByRole('button', { name: 'Las 3 fechas' }))
    expect(rpc).toHaveBeenCalledWith('unblock_dates', { p_block: 'b1', p_group: true })
  })

  it('un bloqueo suelto se quita sin preguntar', async () => {
    const { rpc } = abrir('/proveedor/calendario?dia=2099-02-11')
    await userEvent.click(
      await screen.findByRole('button', { name: 'Quitar bloqueo: Vendido fuera' }),
    )
    expect(rpc).toHaveBeenCalledWith('unblock_dates', { p_block: 'b2', p_group: false })
    expect(await screen.findByText('Bloqueo quitado')).toBeInTheDocument()
  })

  it('cambiar de mes pide el otro mes y no enseña datos del anterior', async () => {
    const { rpc, router } = abrir()
    await screen.findByRole('link', { name: 'Ver reserva' })
    await userEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    expect(router.state.location.search).toContain('dia=2099-03-01')
    expect(rpc).toHaveBeenCalledWith(
      'calendario_proveedor',
      expect.objectContaining({ p_from: '2099-02-23', p_to: '2099-04-05' }),
    )
  })

  it('más allá del límite, los días salen "Sin abrir" y se puede abrir uno o todo el mes', async () => {
    const { rpc } = abrir('/proveedor/calendario?dia=2099-02-25', {
      booking_window: {
        ...VENTANA,
        hasta: '2099-02-22',
        abiertas: ['2099-02-27'],
        esperan: [{ dia: '2099-02-25', personas: 3 }],
      },
    })
    expect(
      await screen.findByRole('button', { name: /25 de febrero.*Sin abrir, 3 esperan/ }),
    ).toBeInTheDocument()
    expect(screen.getByText(/3 personas esperan esta fecha/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /25 feb 2099.*3 esperan/ })).toBeInTheDocument()
    // La que abrió a mano sí está libre.
    expect(screen.getByRole('button', { name: /27 de febrero.*Libre/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bloquear esta fecha' })).not.toBeInTheDocument()
    expect(screen.getByText(/recibes reservas hasta el 22 de febrero de 2099/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Abrir esta fecha' }))
    expect(rpc).toHaveBeenCalledWith('open_dates', {
      p_provider: 'n1',
      p_dates: ['2099-02-25'],
      p_open: true,
    })
    expect(await screen.findByText('Fecha abierta')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Abrir 5 fechas de febrero/ }))
    expect(rpc).toHaveBeenCalledWith(
      'open_dates',
      expect.objectContaining({
        p_dates: ['2099-02-23', '2099-02-24', '2099-02-25', '2099-02-26', '2099-02-28'],
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cerrarla' }))
    expect(rpc).toHaveBeenCalledWith(
      'open_dates',
      expect.objectContaining({ p_dates: ['2099-02-27'], p_open: false }),
    )
  })

  it('cambia con cuántos meses de anticipación recibe reservas', async () => {
    const { rpc } = abrir()
    const meses = await screen.findByLabelText('Te pueden apartar')
    expect(meses).toHaveTextContent('Hasta 12 meses antes')
    await elegir(meses, 'Hasta 3 meses antes')
    expect(rpc).toHaveBeenCalledWith('set_booking_window', { p_provider: 'n1', p_months: 3 })
    expect(await screen.findByText('Recibes reservas hasta 3 meses antes')).toBeInTheDocument()
    expect(screen.getByText(/hasta el 1 de mayo de 2099/)).toBeInTheDocument()
  })

  it('al tocar el nombre del mes se salta a otro mes y año', async () => {
    const { rpc, router } = abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Febrero 2099' }))
    const panel = within(screen.getByRole('dialog', { name: 'Elegir mes y año' }))
    expect(panel.getByRole('button', { name: 'febrero 2099' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(panel.getByRole('button', { name: 'Año siguiente' }))
    await userEvent.click(panel.getByRole('button', { name: 'octubre 2100' }))
    expect(router.state.location.search).toContain('dia=2100-10-01')
    expect(rpc).toHaveBeenCalledWith(
      'calendario_proveedor',
      expect.objectContaining({ p_from: '2100-09-27' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // Esc lo cierra sin moverse.
    await userEvent.click(screen.getByRole('button', { name: 'Octubre 2100' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.search).toContain('dia=2100-10-01')
  })

  it('al cambiar de mes no deja números del anterior y conserva el panel mientras carga', async () => {
    abrir()
    await screen.findByRole('heading', { name: 'Ocupación del mes' })
    const tabla = screen.getByRole('table')
    for (const boton of ['Mes siguiente', 'Mes siguiente', 'Mes anterior']) {
      await userEvent.click(screen.getByRole('button', { name: boton }))
      expect(screen.getByRole('heading', { name: 'Ocupación del mes' })).toBeInTheDocument()
    }
    // Es la misma tabla (no se vuelve a dibujar) y cada cuadro lleva un solo número.
    expect(screen.getByRole('table')).toBe(tabla)
    const numeros = [...tabla.querySelectorAll('td button')].map((b) =>
      [...b.querySelectorAll('strong')].map((x) => x.textContent).join('+'),
    )
    expect(numeros).toEqual(Array.from({ length: 31 }, (_, i) => String(i + 1)))
  })

  it('si no carga, lo dice y deja reintentar', async () => {
    abrir(undefined, { calendario_proveedor: new Error('caída') })
    expect(await screen.findByText('No pudimos cargar tu calendario.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Intentar de nuevo' })).toBeInTheDocument()
  })
})

describe('RF-066 · Conectar otro calendario', () => {
  const GOOGLE = {
    id: 'g1',
    nombre: 'Mi Google',
    sitio: 'calendar.google.com',
    servicioId: null,
    diasLibres: true,
    actualizado: new Date().toISOString(),
    error: null,
    ocupados: 2,
  }
  const abrirVentana = async (boton: string) => {
    await userEvent.click(await screen.findByRole('button', { name: boton }))
    return screen.findByRole('dialog', { name: 'Conecta tu calendario' })
  }

  it('conecta el suyo y vuelve a leer lo ocupado', async () => {
    const { invoke, rpc } = abrir()
    await abrirVentana('Conectar')
    const ventana = within(screen.getByRole('dialog'))
    await userEvent.click(ventana.getByRole('button', { name: 'iPhone' }))
    expect(ventana.getByLabelText(/Nombre/)).toHaveValue('iPhone')
    await userEvent.click(ventana.getByRole('button', { name: 'Conectar' }))
    expect(ventana.getByText('Pega el enlace de tu calendario.')).toBeInTheDocument()
    expect(invoke).not.toHaveBeenCalled()
    await userEvent.type(ventana.getByLabelText('Enlace de tu calendario'), 'webcal://a.com/b')
    const antes = rpc.mock.calls.filter(([n]) => n === 'ocupado_externo').length
    await userEvent.click(ventana.getByRole('button', { name: 'Conectar' }))
    expect(invoke).toHaveBeenCalledWith('calendario-externo', {
      body: {
        accion: 'conectar',
        negocio: negocio.id,
        direccion: 'webcal://a.com/b',
        nombre: 'iPhone',
        servicio: null,
        diasLibres: true,
      },
    })
    await waitFor(() =>
      expect(rpc.mock.calls.filter(([n]) => n === 'ocupado_externo').length).toBeGreaterThan(antes),
    )
  })

  it('si el enlace no es de un calendario, dice cuál buscar', async () => {
    const { invoke } = abrir()
    invoke.mockResolvedValue({
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'no_es_calendario' })) },
    })
    await abrirVentana('Conectar')
    const ventana = within(screen.getByRole('dialog'))
    await userEvent.type(ventana.getByLabelText('Enlace de tu calendario'), 'https://a.com')
    await userEvent.click(ventana.getByRole('button', { name: 'Conectar' }))
    expect(await ventana.findByText(/abre una página, no un calendario/)).toBeInTheDocument()
  })

  it('avisa si dejó de leerse y si una reserva coincide; quitarlo pregunta antes', async () => {
    const { rpc } = abrir(undefined, {
      mis_calendarios_externos: {
        calendarios: [{ ...GOOGLE, error: 'no_encontrado' }],
        choques: [{ id: 'r1', folio: 'R-1001', dia: '2099-02-13' }],
      },
    })
    expect(await screen.findByText(/No pudimos leer Mi Google/)).toBeInTheDocument()
    await abrirVentana('Administrar')
    const ventana = within(screen.getByRole('dialog'))
    expect(ventana.getByRole('link', { name: '13 de febrero' })).toHaveAttribute(
      'href',
      '/proveedor/reservas/r1',
    )
    expect(ventana.getByText(/sigue cerrado lo último que supimos/)).toBeInTheDocument()
    await userEvent.click(ventana.getByRole('button', { name: 'Quitar' }))
    expect(rpc).not.toHaveBeenCalledWith('quitar_calendario_externo', expect.anything())
    await userEvent.click(ventana.getByRole('button', { name: 'Sí, quitar' }))
    expect(rpc).toHaveBeenCalledWith('quitar_calendario_externo', { p_id: 'g1' })
  })

  it('da el enlace de su agenda para Google y para iPhone', async () => {
    abrir()
    await abrirVentana('Conectar')
    const ventana = within(screen.getByRole('dialog'))
    await userEvent.click(ventana.getByRole('button', { name: 'Ver mis reservas' }))
    await waitFor(() =>
      expect(ventana.getByRole('link', { name: 'Agregar en iPhone o Mac' })).toHaveAttribute(
        'href',
        expect.stringMatching(/calendario-externo\/abc\.ics$/),
      ),
    )
    expect(ventana.getByRole('link', { name: 'Agregar a Google Calendar' })).toHaveAttribute(
      'href',
      expect.stringContaining('calendar.google.com/calendar/r?cid='),
    )
  })

  it('pinta lo ocupado con el nombre de su calendario', async () => {
    abrir('/proveedor/calendario?dia=2099-02-17&vista=dia', {
      ocupado_externo: [
        {
          id: '1',
          dia: '2099-02-17',
          calendario: 'Mi Google',
          completo: false,
          inicio: '19:00',
          fin: '21:00',
          turnos: ['t2'],
        },
      ],
    })
    expect(await screen.findByText('Ocupado en Mi Google')).toBeInTheDocument()
    expect(screen.getByText(/19:00 a 21:00/)).toBeInTheDocument()
  })
})

describe('RF-067 · Calendario de quien vende por hora', () => {
  const evento: EventoPropio = {
    id: 'e1',
    titulo: 'Boda',
    cliente: 'Rosa',
    telefono: null,
    dia: '2099-02-13',
    inicio: '22:30',
    fin: '01:00',
    servicio: 'Mariachi',
    servicioId: 's1',
    turnos: [],
    turnoId: null,
    completo: false,
    lugar: null,
    invitados: null,
    precio: null,
    notas: null,
  }
  /** El 13 tiene una reserva que no toca ningún turno; el 20 ya llegó a su máximo. */
  function porHora(o: Partial<Agenda> = {}): Agenda {
    const a = agenda()
    return {
      ...a,
      turnos: [{ id: 't1', nombre: 'Mañana', inicio: '09:00', fin: '13:00' }],
      dias: a.dias.map((d) => ({
        dia: d.dia,
        turnos: [celda('t1', d.dia === '2099-02-20' ? { libres: 0, reservas: ['r2'] } : {})],
      })),
      bloqueos: [],
      reservas: [
        { ...a.reservas[0], turno: null as never, inicio: '15:00', fin: '18:00' },
        { ...a.reservas[1], turno: null as never, inicio: '10:00', fin: '13:00' },
      ],
      porHoras: {
        servicios: [
          {
            id: 's1',
            nombre: 'Mariachi',
            desde: '09:00',
            hasta: '21:30',
            minutos: 180,
            entre: 60,
            maximo: 2,
            espacios: 1,
          },
        ],
        dias: a.dias.map(({ dia }) => ({
          dia,
          quedan: dia !== '2099-02-20',
          turnos: [],
          ventanas:
            dia === '2099-02-20'
              ? []
              : dia === '2099-02-13'
                ? [
                    { servicio: 's1', desde: '09:00', hasta: '11:00' },
                    { servicio: 's1', desde: '19:00', hasta: '19:00' },
                  ]
                : [{ servicio: 's1', desde: '09:00', hasta: '21:30' }],
        })),
        entre: { r1: 60, r2: 60 },
      },
      ...o,
    }
  }
  const titulos = { reserva: () => 'Reserva', evento: () => 'Propio' }
  const dia = (a: Agenda, d: string) => a.dias.find((x) => x.dia === d)!

  it('un día con eventos y horas libres no sale "Reservado"; lleno, sí', () => {
    const a = porHora()
    expect(resumenDia(a, dia(a, '2099-02-13')).estado).toBe('con_espacio')
    expect(resumenDia(a, dia(a, '2099-02-13')).reservas.map((r) => r.id)).toEqual(['r1'])
    expect(resumenDia(a, dia(a, '2099-02-20')).estado).toBe('sin_pago')
    expect(resumenDia(a, dia(a, '2099-02-14')).estado).toBe('libre')
  })

  it('hoy ya no cuenta una hora que pasó', () => {
    const a = porHora({ hoy: '2099-02-13' })
    a.porHoras!.dias.find((d) => d.dia === '2099-02-13')!.ventanas = []
    expect(resumenDia(a, dia(a, '2099-02-13')).estado).toBe('reservado')
  })

  it('cada evento va a su hora, con su tiempo entre eventos y pasando la medianoche', () => {
    const a = porHora({ eventos: [evento] })
    const { bloques } = bloquesDe(a, '2099-02-13', titulos)
    expect(bloques.map((b) => [b.id, b.desde, b.hasta, b.entre])).toEqual([
      ['r1', 900, 1080, 60],
      ['e1', 1350, 1500, 0],
    ])
    expect(limites(a, bloques)).toEqual({ desde: 540, hasta: 1500 })
  })

  it('dos a la misma hora van uno junto al otro', () => {
    const b = (id: string, desde: number, hasta: number) => ({ id, desde, hasta, entre: 0 })
    expect(
      acomodar([b('a', 600, 720), b('b', 660, 780), b('c', 780, 840)]).map((x) => [
        x.id,
        x.carril,
        x.carriles,
      ]),
    ).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 1],
    ])
  })

  it('dice con qué reglas renta', () => {
    const a = porHora()
    expect(textoReglas(a)).toBe('Rentas 3 horas · 1 hora entre eventos · hasta 2 al día')
    a.porHoras!.servicios[0].espacios = 2
    expect(textoReglas(a)).toMatch(/2 a la vez$/)
  })

  const respuestas = () => {
    const { porHoras, ...a } = porHora()
    return { calendario_proveedor: a, agenda_por_horas: porHoras, list_own_events: [evento] }
  }

  it('día: la línea de tiempo lleva a la reserva y un hueco anota un evento a esa hora', async () => {
    abrir('/proveedor/calendario?dia=2099-02-13&vista=dia', respuestas())
    const horas = within(await screen.findByRole('region', { name: 'Horas del día' }))
    expect(horas.getByRole('link', { name: /15:00 a 18:00/ })).toHaveAttribute(
      'href',
      '/proveedor/reservas/r1',
    )
    expect(horas.getByRole('button', { name: /Ver o editar: Boda/ })).toBeInTheDocument()
    expect(horas.getByText('Entre eventos')).toBeInTheDocument()
    const colores = within(horas.getByRole('list', { name: 'Qué significa cada color' }))
    expect(colores.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
      'Reservado',
      'Reservado, sin pago',
      'Evento tuyo',
      'Bloqueado',
      'Tiempo entre eventos',
    ])
    const columna = horas.getByText('Entre eventos').parentElement!.parentElement!.parentElement!
    // De 09:00 a 01:00 son 16 horas: a 100 px cada una, las 11:10 quedan en el 217.
    vi.spyOn(columna, 'getBoundingClientRect').mockReturnValue({ top: 0, height: 1600 } as DOMRect)
    fireEvent.click(columna, { clientY: 217 })
    expect(await screen.findByLabelText('Empieza')).toHaveValue('11:00')
    expect(screen.getByLabelText('Termina')).toHaveValue('14:00')
  })

  it('semana y mes: a su hora, y cuántos eventos tiene cada día', async () => {
    const { router } = abrir('/proveedor/calendario?dia=2099-02-13&vista=semana', respuestas())
    expect(await screen.findByRole('button', { name: /15:00 a 18:00/ })).toBeInTheDocument()
    await act(() => router.navigate('/proveedor/calendario?dia=2099-02-13'))
    const cuadro = await screen.findByRole('button', { name: /13 de febrero/ })
    expect(cuadro).toHaveAttribute('data-estado', 'con_espacio')
    expect(cuadro).toHaveTextContent('2 eventosQueda lugar')
  })

  it('si la base todavía no lo sabe, se ve por turnos como siempre', async () => {
    abrir('/proveedor/calendario?dia=2099-02-13&vista=dia', { agenda_por_horas: new Error('no') })
    expect(await screen.findByRole('region', { name: 'Mañana' })).toBeInTheDocument()
  })
})
