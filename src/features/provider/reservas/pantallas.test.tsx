import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'

// Bloque B3 · Pantallas de reservas del proveedor: se intenta romperlas (botones que no deben
// activarse, límites, errores de la base, celular contra escritorio).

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

const en = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString()

const fila = (o: Record<string, unknown>) => ({
  id: 'r1',
  folio: 'R-1001',
  status: 'anticipo_pagado',
  servicio_id: 's1',
  servicio: 'Renta del salón',
  tipo_evento: 'boda',
  cliente: 'Ana G.',
  dia: '2027-02-14',
  turno: 'Noche',
  inicio: en(24 * 60),
  fin: en(24 * 60 + 7),
  invitados: 150,
  total: 27900,
  anticipo: 1000,
  pagado: 1000,
  anticipo_vence: null,
  saldo_vence: en(24 * 57),
  sin_multa_hasta: en(22),
  creada: en(-2),
  cancelo: null,
  cambio_pendiente: false,
  por_calificar: false,
  ...o,
})

const LISTA = [
  fila({}),
  fila({
    id: 'r2',
    folio: 'R-1002',
    cliente: 'Luis T.',
    tipo_evento: 'xv_anos',
    sin_multa_hasta: en(-5),
    dia: '2027-03-06',
  }),
  fila({
    id: 'r3',
    folio: 'R-1003',
    cliente: 'Sofía R.',
    status: 'completada',
    por_calificar: true,
    dia: '2026-11-30',
    inicio: en(-60),
    fin: en(-50),
  }),
  fila({
    id: 'r4',
    folio: 'R-1004',
    cliente: 'Elena V.',
    status: 'cancelada',
    cancelo: 'usuario',
    dia: '2027-01-21',
  }),
]

const detalle = (o: Record<string, unknown> = {}) => ({
  id: 'r1',
  folio: 'R-1001',
  status: 'anticipo_pagado',
  servicio: 'Renta del salón',
  servicioId: 's1',
  tipoEvento: 'boda',
  evento: 'Boda de Ana',
  dia: '2027-02-14',
  turno: 'Noche',
  inicio: en(24 * 60),
  fin: en(24 * 60 + 7),
  zona: 'America/Mazatlan',
  invitados: 150,
  capacidadMin: 50,
  capacidadMax: 200,
  notas: 'Pista al fondo',
  extras: [{ nombre: 'Mesero', cantidad: 3, precio: 500 }],
  total: 27900,
  anticipo: 1000,
  pagado: 1000,
  comisionTasa: 0.07,
  comision: 1953,
  recibes: 25947,
  anticipoVence: null,
  anticipoPagadoEl: en(-2),
  saldoVence: en(24 * 57),
  sinMultaHasta: en(22),
  creada: en(-2),
  confirmada: en(-2),
  canceladaEl: null,
  cancelo: null,
  motivoCancelacion: null,
  multa: null,
  cliente: {
    nombre: 'Ana G.',
    nombreCompleto: 'Ana García',
    reservas: 4,
    promedio: 4.6,
    calificaciones: 3,
    telefono: '3110001122',
    correo: 'ana@ejemplo.test',
  },
  cambioPendiente: null,
  historial: [{ fecha: en(-2), texto: 'Apartó la fecha' }],
  miCalificacion: null,
  puedeCalificar: false,
  resena: null,
  ...o,
})

function celular(si: boolean) {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: si,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

function abrir(ruta: string, respuestas: Record<string, unknown> = {}) {
  const rpc = vi.fn((nombre: string) => {
    if (nombre === 'mi_negocio') return Promise.resolve({ data: [negocio], error: null })
    if (nombre in respuestas) {
      const r = respuestas[nombre]
      return Promise.resolve(
        r instanceof Error
          ? { data: null, error: { message: r.message, code: 'ORNAL' } }
          : { data: r, error: null },
      )
    }
    return Promise.resolve({ data: [], error: null })
  })
  const client = {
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
  return { rpc, router }
}

afterEach(() => {
  document.body.style.overflow = ''
})

describe('Lista de reservas (RF-069)', () => {
  it('escritorio: pestañas con conteo, tipos de evento legibles y buscador por folio', async () => {
    celular(false)
    abrir('/proveedor/reservas', { reservas_proveedor: LISTA })
    expect(await screen.findByRole('heading', { name: 'Reservas' })).toBeInTheDocument()
    expect(screen.getByText(/XV años/)).toBeInTheDocument()
    expect(screen.queryByText(/xv_anos/)).not.toBeInTheDocument()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar reservas' }), 'r-1004')
    expect(screen.getByText('Elena V.')).toBeInTheDocument()
    expect(screen.queryByText('Ana G.')).not.toBeInTheDocument()
  })

  it('celular: control segmentado; las pasadas por calificar se ven en "Pasadas"', async () => {
    celular(true)
    abrir('/proveedor/reservas', { reservas_proveedor: LISTA })
    const proximas = await screen.findByRole('button', { name: 'Próximas' })
    expect(proximas).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Por atender · 1/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Pasadas' }))
    expect(screen.getByText('Califica al cliente')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Canceladas' }))
    expect(screen.getByText('La canceló el cliente')).toBeInTheDocument()
  })

  it('celular: la hoja de filtros bloquea el fondo y se cierra con Esc', async () => {
    celular(true)
    abrir('/proveedor/reservas', { reservas_proveedor: LISTA })
    await userEvent.click(await screen.findByRole('button', { name: 'Filtros' }))
    const hoja = screen.getByRole('dialog', { name: 'Filtros' })
    expect(document.body.style.overflow).toBe('hidden')
    await userEvent.click(within(hoja).getByRole('button', { name: 'Anticipo pagado' }))
    expect(screen.getByRole('button', { name: 'Filtros (1)' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })

  it('si la base falla, avisa en vez de quedarse en blanco', async () => {
    celular(false)
    abrir('/proveedor/reservas', { reservas_proveedor: new Error('caída') })
    expect(await screen.findByText(/No pudimos cargar tus reservas/)).toBeInTheDocument()
  })
})

describe('Detalle (RF-069, RF-071)', () => {
  it('sin anticipo pagado no muestra el contacto del cliente', async () => {
    celular(false)
    abrir('/proveedor/reservas/r1', {
      reserva_proveedor: detalle({
        status: 'confirmada',
        pagado: 0,
        cliente: {
          nombre: 'Ana G.',
          nombreCompleto: null,
          reservas: 1,
          promedio: null,
          calificaciones: null,
          telefono: null,
          correo: null,
        },
      }),
    })
    expect(
      await screen.findByText(/Su contacto y su calificación se ven cuando pague el anticipo/),
    ).toBeInTheDocument()
    expect(screen.queryByText('3110001122')).not.toBeInTheDocument()
  })

  it('una reserva ajena o inexistente no rompe la pantalla', async () => {
    celular(false)
    abrir('/proveedor/reservas/otra', { reserva_proveedor: new Error('Reserva no encontrada') })
    expect(await screen.findByText('No encontramos esa reserva.')).toBeInTheDocument()
  })

  it('celular: Opciones abre la hoja con cancelar en rojo y el tiempo sin multa', async () => {
    celular(true)
    abrir('/proveedor/reservas/r1', { reserva_proveedor: detalle() })
    await userEvent.click(await screen.findByRole('button', { name: 'Opciones' }))
    const hoja = screen.getByRole('dialog')
    const cancelar = within(hoja).getByRole('link', { name: /Cancelar reserva/ })
    expect(cancelar).toHaveAttribute('data-peligro', 'true')
    expect(cancelar).toHaveTextContent(/Sin multa por 2\d h más/)
  })

  it('una reserva cancelada no ofrece cancelar ni modificar', async () => {
    celular(false)
    abrir('/proveedor/reservas/r1', {
      reserva_proveedor: detalle({
        status: 'cancelada',
        cancelo: 'proveedor',
        motivoCancelacion: 'Lluvia',
      }),
    })
    expect(await screen.findByRole('heading', { name: 'La cancelaste' })).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /Cancelar sin multa|Cancelar con multa/ }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Modificar reserva' })).not.toBeInTheDocument()
    expect(screen.queryByText('Lo que recibirás')).not.toBeInTheDocument()
  })

  it('celular: una reserva cancelada no promete pago ni saldo', async () => {
    celular(true)
    abrir('/proveedor/reservas/r1', {
      reserva_proveedor: detalle({ status: 'cancelada', cancelo: 'proveedor', pagado: 0 }),
    })
    expect(await screen.findByText('Nada: se canceló')).toBeInTheDocument()
    expect(screen.queryByText(/Saldo · vence/)).not.toBeInTheDocument()
  })
})

describe('Cancelar (RF-070, RF-121)', () => {
  it('no deja cancelar sin motivo ni confirmación, y manda el motivo', async () => {
    celular(false)
    const { rpc } = abrir('/proveedor/reservas/r1/cancelar', {
      reserva_proveedor: detalle({ sinMultaHasta: en(-1) }),
      cancel_booking: {
        bookingId: 'r1',
        cancelledBy: 'proveedor',
        refundAmount: 1000,
        penalty: true,
      },
    })
    const boton = await screen.findByRole('button', { name: 'Cancelar con multa' })
    expect(boton).toBeDisabled()
    await userEvent.click(screen.getByLabelText('Problema con el lugar o el equipo'))
    expect(boton).toBeDisabled()
    await userEvent.click(screen.getByLabelText('Entiendo que no se puede deshacer.'))
    expect(boton).toBeEnabled()
    await userEvent.click(boton)
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('cancel_booking', {
        p_booking: 'r1',
        p_reason: 'Problema con el lugar o el equipo',
      }),
    )
  })

  it('si la base lo rechaza, lo dice y deja volver a intentar', async () => {
    celular(false)
    abrir('/proveedor/reservas/r1/cancelar', {
      reserva_proveedor: detalle(),
      cancel_booking: new Error('El evento ya empezó; si hubo un problema, escríbele a Soporte'),
    })
    await userEvent.click(await screen.findByLabelText('No tengo disponible la fecha'))
    await userEvent.click(screen.getByLabelText('Entiendo que no se puede deshacer.'))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar sin multa' }))
    expect(await screen.findByText(/El evento ya empezó/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar sin multa' })).toBeEnabled()
  })
})

describe('Modificar (RF-072)', () => {
  it('no deja mandar invitados fuera de lo que acepta el servicio', async () => {
    celular(false)
    const { rpc } = abrir('/proveedor/reservas/r1/modificar', {
      reserva_proveedor: detalle(),
      modificar_reserva: detalle(),
    })
    const campo = await screen.findByRole('spinbutton', { name: 'Invitados' })
    await userEvent.clear(campo)
    await userEvent.type(campo, '20')
    expect(screen.getByText('Este servicio acepta de 50 a 200 invitados.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enviar al cliente' })).toBeDisabled()
    await userEvent.clear(campo)
    expect(screen.getByRole('button', { name: /Enviar al cliente|Guardar notas/ })).toBeDisabled()
    await userEvent.type(campo, '180')
    await userEvent.click(screen.getByRole('button', { name: 'Enviar al cliente' }))
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('modificar_reserva', {
        p_booking: 'r1',
        p_invitados: 180,
        p_notas: null,
      }),
    )
  })

  it('el botón de menos no baja del mínimo', async () => {
    celular(false)
    abrir('/proveedor/reservas/r1/modificar', { reserva_proveedor: detalle({ invitados: 50 }) })
    const menos = await screen.findByRole('button', { name: 'Menos invitados' })
    await userEvent.click(menos)
    await userEvent.click(menos)
    expect(screen.getByRole('spinbutton', { name: 'Invitados' })).toHaveValue(50)
  })
})

describe('Calificar al cliente (RF-120)', () => {
  it('pide las cuatro calificaciones antes de enviar', async () => {
    celular(false)
    const { rpc } = abrir('/proveedor/reservas/r1/calificar', {
      reserva_proveedor: detalle({ status: 'completada', puedeCalificar: true }),
      calificar_cliente: { bookingId: 'r1', publicada: null },
    })
    const enviar = await screen.findByRole('button', { name: 'Enviar calificación' })
    expect(enviar).toBeDisabled()
    const grupos = screen.getAllByRole('radiogroup')
    expect(grupos).toHaveLength(4)
    for (const g of grupos.slice(0, 3))
      await userEvent.click(within(g).getByRole('radio', { name: '5 estrellas' }))
    expect(enviar).toBeDisabled()
    await userEvent.click(within(grupos[3]!).getByRole('radio', { name: '4 estrellas' }))
    expect(enviar).toBeEnabled()
    await act(async () => {
      await userEvent.click(enviar)
    })
    expect(rpc).toHaveBeenCalledWith('calificar_cliente', {
      p_booking: 'r1',
      p_rating: 5,
      p_pagos: 5,
      p_trato: 5,
      p_acuerdos: 4,
      p_comentario: '',
    })
  })

  it('si ya calificó, no muestra el formulario', async () => {
    celular(false)
    abrir('/proveedor/reservas/r1/calificar', {
      reserva_proveedor: detalle({ status: 'completada', miCalificacion: { rating: 5 } }),
    })
    expect(await screen.findByText('Ya calificaste a este cliente.')).toBeInTheDocument()
  })
})

describe('Reputación del cliente (RF-071)', () => {
  const cliente = { ...detalle().cliente, desde: '2025-03-10T18:00:00Z', eventos: 3 }
  const conHistoria = {
    ...cliente,
    temas: { pagos: 4.7, trato: 5, acuerdos: 4 },
    comentarios: [{ estrellas: 5, texto: 'Pagó antes de tiempo.', cuando: '2026-11' }],
  }

  it.each([false, true])('con el anticipo se ve todo (celular: %s)', async (si) => {
    celular(si)
    abrir('/proveedor/reservas/r1', { reserva_proveedor: detalle({ cliente: conHistoria }) })
    if (si) await userEvent.click(await screen.findByRole('button', { name: /Ana García/ }))
    expect(await screen.findByText('Pagó antes de tiempo.')).toBeVisible()
    expect(screen.getByText('noviembre 2026')).toBeVisible()
    expect(screen.getByRole('listitem', { name: 'Pagos a tiempo: 4.7 de 5' })).toBeInTheDocument()
    expect(screen.getByText('3 eventos completados · en ORGANICE desde marzo 2025')).toBeVisible()
  })

  it('sin anticipo solo la antigüedad, y a quien no tiene eventos lo llama cliente nuevo', async () => {
    celular(false)
    abrir('/proveedor/reservas/r1', {
      reserva_proveedor: detalle({
        status: 'confirmada',
        pagado: 0,
        cliente: { ...cliente, eventos: 0, promedio: null, calificaciones: null, telefono: null },
      }),
    })
    expect(await screen.findByText('Cliente nuevo · en ORGANICE desde marzo 2025')).toBeVisible()
    expect(screen.getByText(/se ven cuando pague el anticipo/)).toBeVisible()
    expect(screen.queryByText(/de 5/)).not.toBeInTheDocument()
  })
})

describe('Equipo del evento (RF-125)', () => {
  const EQUIPO = {
    zona: 'America/Mazatlan',
    invitados: 150,
    miDia: '2027-02-14',
    lugar: {
      nombre: 'Quinta Los Naranjos',
      colonia: 'Lindavista',
      esMio: false,
      dia: '2027-02-14',
    },
    proveedores: [
      {
        id: 'x1',
        negocio: 'Banquetes El Fogón',
        categoria: 'Catering',
        servicio: 'Cena de tres tiempos',
        dia: '2027-02-14',
        turno: 'Noche',
        inicio: '2027-02-15T01:00:00Z',
        fin: '2027-02-15T06:00:00Z',
      },
    ],
  }

  it.each([
    ['escritorio', false],
    ['celular', true],
  ])('%s: dice quién más va, a qué hora (del lugar) y dónde es', async (_, esCelular) => {
    celular(esCelular)
    abrir('/proveedor/reservas/r1', { reserva_proveedor: detalle(), equipo_evento: EQUIPO })
    expect(await screen.findByRole('heading', { name: 'Equipo del evento' })).toBeInTheDocument()
    expect(screen.getByText('Banquetes El Fogón')).toBeInTheDocument()
    expect(screen.getByText('18:00 a 23:00')).toBeInTheDocument()
    expect(screen.getByText(/La fiesta es en Quinta Los Naranjos, Lindavista/)).toBeInTheDocument()
  })

  it.each([
    ['no hay otros proveedores o el cliente lo apagó', null],
    ['la base falla', new Error('caída')],
  ])('no aparece si %s, y la reserva se ve igual', async (_, respuesta) => {
    celular(false)
    const { rpc } = abrir('/proveedor/reservas/r1', {
      reserva_proveedor: detalle(),
      equipo_evento: respuesta,
    })
    expect(await screen.findByRole('heading', { name: 'Historial' })).toBeInTheDocument()
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('equipo_evento', { p_booking: 'r1' }))
    expect(screen.queryByText('Equipo del evento')).not.toBeInTheDocument()
  })

  it('el día solo se dice si es otro, y se compara en la hora del evento', async () => {
    celular(false)
    const [uno] = EQUIPO.proveedores
    abrir('/proveedor/reservas/r1', {
      // En la hora de mi ciudad ya es el 15, pero en el lugar de la fiesta sigue siendo el 14.
      reserva_proveedor: detalle({ dia: '2027-02-15' }),
      equipo_evento: {
        ...EQUIPO,
        lugar: { ...EQUIPO.lugar, dia: '2027-02-16' },
        proveedores: [uno, { ...uno, id: 'x2', negocio: 'Otro día', dia: '2027-02-13' }],
      },
    })
    expect(await screen.findByText('Otro día')).toBeInTheDocument()
    expect(screen.getByText('Noche · 13/02/2027')).toBeInTheDocument()
    expect(screen.getByText('Noche', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText(/Lindavista el 16\/02\/2027/)).toBeInTheDocument()
  })

  it('sin salón, sin invitados y sin turno no deja huecos ni separadores sueltos', async () => {
    celular(true)
    const [uno] = EQUIPO.proveedores
    abrir('/proveedor/reservas/r1', {
      reserva_proveedor: detalle(),
      equipo_evento: {
        ...EQUIPO,
        lugar: null,
        invitados: null,
        proveedores: [{ ...uno, turno: null, negocio: '<b>Raro</b>' }],
      },
    })
    expect(await screen.findByText('<b>Raro</b>')).toBeInTheDocument()
    expect(screen.queryByText(/La fiesta es en/)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/null|undefined|· ·/)
  })
})
