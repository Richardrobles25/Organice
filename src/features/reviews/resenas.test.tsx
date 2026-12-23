import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { presentar } from '@/features/notifications/textos'
import type { MiResena, Resena, ResenaRecibida } from './api'
import { ResenasNegocio } from './ResenasNegocio'

// Bloque A6 · Reseñas y reputación (RF-043, RF-045, RF-071, RF-120).

const YO = 'u1'
const sesion = { user: { id: YO, user_metadata: { full_name: 'Ana' } } } as unknown as Session

const resena = (o: Partial<Resena> = {}): Resena => ({
  id: 'x1',
  estrellas: 5,
  comentario: 'Todo salió como lo acordamos.',
  fotos: [],
  respuesta: null,
  publicada: '2027-03-01T18:00:00Z',
  autor: 'Andrea M.',
  servicio: 'Renta del salón',
  evento: 'xv_anos',
  fecha: '2027-02-14T20:00:00Z',
  mia: false,
  reportada: false,
  ...o,
})
const temas = { puntualidad: 4.5, calidad: 5, atencion: 4, precio: 3.5 }
const resumen = (o: Record<string, unknown> = {}) => ({
  total: 1,
  promedio: 5,
  estrellas: [1, 0, 0, 0, 0],
  con_fotos: 0,
  temas,
  ...o,
})

const reserva = {
  id: 'r1',
  folio: 'R-1001',
  status: 'completada',
  evento_id: 'e1',
  evento: 'Mis XV',
  evento_fecha: '2027-02-14',
  zona: 'America/Mazatlan',
  proveedor_id: 'n1',
  proveedor: 'Salón Uno',
  proveedor_slug: 'salon-uno',
  servicio_id: 's1',
  servicio: 'Renta del salón',
  foto: null,
  dia: '2027-02-14',
  dias: 1,
  turno: 'Noche',
  inicio: '2027-02-15T01:00:00Z',
  fin: '2027-02-15T07:00:00Z',
  invitados: 100,
  total: 10000,
  anticipo: 3000,
  pagado: 10000,
  creada: '2027-01-01T00:00:00Z',
  cambio_pendiente: null,
}
const mia = (o: Partial<MiResena> = {}): MiResena => ({
  reserva: 'r1',
  hasta: '2027-03-01T07:00:00Z',
  puede: true,
  resena: null,
  me_calificaron: false,
  reporte: false,
  ...o,
})
const escrita: MiResena['resena'] = {
  id: 'x1',
  estrellas: 4,
  puntualidad: 4,
  calidad: 4,
  atencion: 4,
  precio: 4,
  comentario: 'Muy buen lugar para la fiesta.',
  fotos: [],
  publicada: null,
  respuesta: null,
}

type Respuesta = unknown | ((args: Record<string, unknown>) => unknown)
function cliente(respuestas: Record<string, Respuesta>, conSesion = true) {
  const rpc = vi.fn((nombre: string, args: Record<string, unknown> = {}) => {
    const r = respuestas[nombre]
    const data = typeof r === 'function' ? r(args) : (r ?? [])
    return Promise.resolve(
      data instanceof Error
        ? { data: null, error: { message: data.message, code: 'ORNAL' } }
        : { data, error: null },
    )
  })
  const consulta: Record<string, unknown> = {
    then: (listo: (r: unknown) => unknown) => listo({ data: [], error: null }),
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    single: () => Promise.resolve({ data: { full_name: 'Ana' }, error: null }),
  }
  for (const m of ['select', 'eq', 'in', 'is', 'order', 'limit']) consulta[m] = () => consulta
  const client = {
    rpc,
    from: vi.fn(() => consulta),
    storage: {
      from: () => ({
        getPublicUrl: (ruta: string) => ({ data: { publicUrl: `https://fotos.test/${ruta}` } }),
        remove: vi.fn().mockResolvedValue({}),
      }),
    },
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: conSesion ? sesion : null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
  } as unknown as SupabaseClient
  return { rpc, client }
}

function abrir(ruta: string, respuestas: Record<string, Respuesta>) {
  const { rpc, client } = cliente(respuestas)
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { rpc, router }
}

function verNegocio(respuestas: Record<string, Respuesta>, conSesion = true, muestra?: number) {
  const { rpc, client } = cliente(respuestas, conSesion)
  const router = createMemoryRouter([
    {
      path: '/',
      element: <ResenasNegocio proveedor="n1" negocio="Salón Uno" muestra={muestra} todas="/x" />,
    },
  ])
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return rpc
}

const calificar = async (grupo: string, n: number) =>
  userEvent.click(
    within(await screen.findByRole('radiogroup', { name: grupo })).getByRole('radio', {
      name: `${n} ${n === 1 ? 'estrella' : 'estrellas'}`,
    }),
  )

beforeEach(() => sessionStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe('Escribir una reseña (RF-043)', () => {
  it('dice qué falta, la envía completa y regresa a la reserva', async () => {
    const { rpc, router } = abrir('/reservas/r1/calificar', {
      mis_reservas: [reserva],
      mis_resenas: [mia()],
      publicar_resena: mia({ resena: escrita }),
    })
    const enviar = await screen.findByRole('button', { name: 'Enviar reseña' })
    await userEvent.click(enviar)
    expect(screen.getByRole('alert')).toHaveTextContent('Pon estrellas')

    await calificar('Calificación general', 5)
    for (const t of ['Puntualidad', 'Calidad', 'Atención']) await calificar(t, 4)
    expect(screen.getByRole('alert')).toHaveTextContent('Pon estrellas')
    await calificar('Relación calidad y precio', 3)
    const texto = screen.getByRole('textbox', { name: 'Tu reseña' })
    await userEvent.type(texto, '   Muy bien    ')
    expect(screen.getByRole('alert')).toHaveTextContent('faltan 12 letras')
    expect(rpc).not.toHaveBeenCalledWith('publicar_resena', expect.anything())

    await userEvent.clear(texto)
    await userEvent.type(texto, ' Todo salió como lo acordamos. ')
    await userEvent.click(enviar)
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('publicar_resena', {
        p_booking: 'r1',
        p_rating: 5,
        p_puntualidad: 4,
        p_calidad: 4,
        p_atencion: 4,
        p_precio: 3,
        p_comentario: 'Todo salió como lo acordamos.',
        p_fotos: [],
      }),
    )
    await waitFor(() => expect(router.state.location.pathname).toBe('/reservas/r1'))
    expect(
      await screen.findByText(/se publica cuando Salón Uno también te califique/),
    ).toBeVisible()
    expect(sessionStorage.getItem('resena-r1')).toBeNull()
  })

  it('si la base la rechaza, dice por qué y no se pierde lo escrito', async () => {
    abrir('/reservas/r1/calificar', {
      mis_reservas: [reserva],
      mis_resenas: [mia({ resena: escrita })],
      publicar_resena: new Error('Tu reseña es pública: quítale teléfonos'),
    })
    const texto = await screen.findByRole('textbox', { name: 'Tu reseña' })
    expect(texto).toHaveValue(escrita!.comentario)
    await userEvent.type(texto, ' Llamen al 311')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('quítale teléfonos')
    expect(texto).toHaveValue(`${escrita!.comentario} Llamen al 311`)
    expect(sessionStorage.getItem('resena-r1')).toContain('Llamen al 311')
  })

  it('las estrellas se pueden poner con el teclado', async () => {
    abrir('/reservas/r1/calificar', { mis_reservas: [reserva], mis_resenas: [mia()] })
    await calificar('Calidad', 3)
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
    const grupo = screen.getByRole('radiogroup', { name: 'Calidad' })
    expect(within(grupo).getByRole('radio', { name: '5 estrellas' })).toBeChecked()
    expect(within(grupo).getByRole('radio', { name: '5 estrellas' })).toHaveFocus()
  })

  it.each([
    ['antes del evento', [], /Podrás calificar cuando termine/],
    ['después de 14 días', [mia({ puede: false })], /Ya pasaron los 14 días/],
    [
      'ya publicada',
      [mia({ puede: false, resena: { ...escrita!, publicada: '2027-02-20T00:00:00Z' } })],
      /ya se publicó/,
    ],
  ])('no deja calificar %s', async (_, mias, mensaje) => {
    abrir('/reservas/r1/calificar', { mis_reservas: [reserva], mis_resenas: mias })
    expect(await screen.findByText(mensaje)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Enviar reseña' })).not.toBeInTheDocument()
  })
})

describe('Tu reseña en la reserva', () => {
  it('invita a escribirla y, si ya la escribió, a cambiarla', async () => {
    abrir('/reservas/r1', { mis_reservas: [reserva], mis_resenas: [mia()] })
    expect(await screen.findByRole('link', { name: 'Escribir reseña' })).toHaveAttribute(
      'href',
      '/reservas/r1/calificar',
    )
  })

  it('reporta la calificación que le pusieron sin poder leerla', async () => {
    const { rpc } = abrir('/reservas/r1', {
      mis_reservas: [reserva],
      mis_resenas: [mia({ resena: escrita, me_calificaron: true })],
      reportar_calificacion: null,
    })
    expect(await screen.findByRole('link', { name: 'Cambiar mi reseña' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: /Repórtala/ }))
    const enviar = screen.getByRole('button', { name: 'Enviar reporte' })
    expect(enviar).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: /Es falsa/ }))
    await userEvent.type(screen.getByRole('textbox'), 'Sí pagué a tiempo.')
    await userEvent.click(enviar)
    expect(await screen.findByText(/Recibimos tu reporte/)).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('reportar_calificacion', {
      p_booking: 'r1',
      p_motivo: 'falso',
      p_nota: 'Sí pagué a tiempo.',
    })
    await userEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(await screen.findByText(/el equipo la está revisando/)).toBeVisible()
  })

  it('si las reseñas no cargan, la reserva se ve igual', async () => {
    abrir('/reservas/r1', { mis_reservas: [reserva], mis_resenas: new Error('sin red') })
    expect(await screen.findByText('R-1001')).toBeVisible()
    expect(screen.queryByText(/Cómo te fue/)).not.toBeInTheDocument()
  })
})

describe('Reseñas de un negocio', () => {
  it('con pocas no enseña barras ni filtros', async () => {
    verNegocio({ resenas_negocio: { ...resumen(), resenas: [resena()] } })
    expect(await screen.findByText('Andrea M.')).toBeVisible()
    expect(screen.getByText('XV años · febrero 2027 · Renta del salón')).toBeVisible()
    expect(screen.getByText('1 reseña')).toBeVisible()
    expect(screen.queryByRole('group', { name: 'Filtrar reseñas' })).not.toBeInTheDocument()
    expect(screen.queryByText('Puntualidad')).not.toBeInTheDocument()
  })

  it('filtra por estrellas y pide las siguientes sin repetir', async () => {
    const doce = Array.from({ length: 12 }, (_, i) =>
      resena({ id: `x${i}`, autor: `Cliente ${i}` }),
    )
    const total = resumen({ total: 13, promedio: 4.7, estrellas: [12, 0, 1, 0, 0] })
    const rpc = verNegocio({
      resenas_negocio: (a: Record<string, unknown>) => ({
        ...total,
        resenas:
          a.p_estrellas === 3
            ? [resena({ id: 'tres', estrellas: 3, autor: 'Luis T.' })]
            : // La última de la primera página llega otra vez.
              a.p_desde
              ? doce.slice(9)
              : doce.slice(0, 10),
      }),
    })
    const filtros = await screen.findByRole('group', { name: 'Filtrar reseñas' })
    expect(
      within(filtros)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Todas 13', '5 estrellas 12', '3 estrellas 1'])
    expect(screen.getByRole('listitem', { name: 'Puntualidad: 4.5 de 5' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ver más reseñas' }))
    expect(await screen.findByText('Cliente 11')).toBeVisible()
    expect(screen.getAllByText('Cliente 9')).toHaveLength(1)
    expect(rpc).toHaveBeenLastCalledWith(
      'resenas_negocio',
      expect.objectContaining({ p_desde: 10 }),
    )

    await userEvent.click(within(filtros).getByRole('button', { name: '3 estrellas 1' }))
    expect(await screen.findByText('Luis T.')).toBeVisible()
    expect(screen.queryByText('Cliente 0')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver más reseñas' })).not.toBeInTheDocument()
  })

  it('solo se reportan con cuenta, y nunca la propia', async () => {
    const datos = {
      ...resumen({ total: 2 }),
      resenas: [resena(), resena({ id: 'x2', autor: 'Yo M.', mia: true })],
    }
    const rpc = verNegocio({ resenas_negocio: datos, reportar_resena: null })
    const botones = await screen.findAllByRole('button', { name: 'Reportar' })
    expect(botones).toHaveLength(1)
    await userEvent.click(botones[0]!)
    await userEvent.click(screen.getByRole('radio', { name: /Es ofensiva/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Entendido' }))
    expect(await screen.findByText('La reportaste')).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('reportar_resena', {
      p_review: 'x1',
      p_motivo: 'ofensivo',
      p_nota: null,
    })
  })

  it('sin cuenta no sale el botón de reportar', async () => {
    verNegocio({ resenas_negocio: { ...resumen(), resenas: [resena()] } }, false)
    expect(await screen.findByText('Andrea M.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Reportar' })).not.toBeInTheDocument()
  })

  it('en la ficha enseña unas cuantas y lleva a todas', async () => {
    verNegocio(
      {
        resenas_negocio: {
          ...resumen({ total: 3 }),
          resenas: [resena(), resena({ id: 'x2' }), resena({ id: 'x3' })],
        },
      },
      true,
      2,
    )
    expect(await screen.findAllByText('Andrea M.')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Ver las 3 reseñas' })).toHaveAttribute('href', '/x')
  })

  it('si falla el internet se puede intentar de nuevo', async () => {
    let veces = 0
    verNegocio({
      resenas_negocio: () =>
        veces++ ? { ...resumen(), resenas: [resena()] } : new Error('sin red'),
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Intentar de nuevo' }))
    expect(await screen.findByText('Andrea M.')).toBeVisible()
  })
})

describe('Reseñas recibidas', () => {
  const negocio = {
    id: 'n1',
    name: 'Salón Uno',
    time_zone: 'America/Mazatlan',
    status: 'aprobado',
    categorias: ['salones'],
    person_type: 'fisica',
  }
  const recibida = (o: Partial<ResenaRecibida> = {}): ResenaRecibida => ({
    ...resena(),
    reserva: 'r1',
    respondida: null,
    ...o,
  })

  it('separa las que faltan por responder y responde una', async () => {
    const { rpc } = abrir('/proveedor/resenas', {
      mi_negocio: [negocio],
      resenas_recibidas: {
        ...resumen({ total: 2 }),
        resenas: [
          recibida(),
          recibida({
            id: 'x2',
            autor: 'Luis T.',
            respuesta: 'Gracias, Luis.',
            respondida: '2026-01-01T00:00:00Z',
          }),
        ],
      },
      responder_resena: {
        id: 'x1',
        respuesta: 'Gracias por venir.',
        respondida: new Date().toISOString(),
      },
    })
    expect(await screen.findByText('Luis T.')).toBeVisible()
    // Pasaron más de 24 horas: ya no se corrige.
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Sin responder/ }))
    expect(screen.queryByText('Luis T.')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Responder' }))
    await userEvent.type(screen.getByRole('textbox'), ' Gracias por venir. ')
    await userEvent.click(screen.getByRole('button', { name: 'Publicar respuesta' }))
    expect(await screen.findByText('Ya respondiste todas tus reseñas.')).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('responder_resena', {
      p_review: 'x1',
      p_texto: 'Gracias por venir.',
    })
    await userEvent.click(screen.getByRole('button', { name: /Respondidas/ }))
    expect(screen.getByText('Gracias por venir.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Editar' })).toBeVisible()
  })
})

describe('Tu reputación (RF-120)', () => {
  it('el cliente ve su promedio, sus eventos y desde cuándo está', async () => {
    abrir('/cuenta', {
      mi_reputacion: {
        desde: '2027-03-10T18:00:00Z',
        eventos: 2,
        promedio: 4.5,
        calificaciones: 2,
        temas: { pagos: 5, trato: 4, acuerdos: 4.5 },
      },
    })
    const caja = await screen.findByRole('region', { name: 'Tu reputación' })
    expect(within(caja).getByText('4.5 de 5')).toBeVisible()
    expect(within(caja).getByText('marzo 2027')).toBeVisible()
  })
})

describe('Avisos', () => {
  it.each([
    ['califica_proveedor', { negocio: 'Salón Uno' }, '/reservas/r1/calificar'],
    ['califica_cliente', { cliente: 'Ana G.' }, '/proveedor/reservas/r1/calificar'],
    ['resena_nueva', { cliente: 'Ana G.' }, '/proveedor/resenas'],
    ['te_calificaron', { negocio: 'Salón Uno' }, '/cuenta'],
  ])('%s lleva a donde se resuelve', (type, data, enlace) => {
    const p = presentar({ type, data: { ...data, reserva: 'r1' } })
    expect(p.enlace).toBe(enlace)
    expect(p.titulo).toContain(Object.values(data)[0])
  })
})
