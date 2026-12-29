import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import type { TurnoDia } from './api'
import { avisoSinAbrir, estadoPorDia } from './estados'

const DIA = '2031-03-10'
const turno = (day: string, id: string, state: TurnoDia['state']): TurnoDia => ({
  day,
  shift_id: id,
  shift_name: id === 'm' ? 'Matutino' : 'Vespertino',
  start_time: id === 'm' ? '10:00:00' : '18:00:00',
  end_time: id === 'm' ? '15:00:00' : '01:00:00',
  state,
})

const negocio = {
  id: 'p1',
  owner_id: 'otro',
  name: 'Salón Uno',
  description: 'Un salón con jardín.',
  colonia: 'Centro',
  time_zone: 'America/Mazatlan',
  rating_avg: '4.80',
  premium_badge: false,
  deposit_pct: 30,
  requires_deposit_to_book: true,
  cancellation_policy: null,
}
const servicio = {
  id: 's1',
  name: 'Renta del salón',
  description: null,
  kind: 'principal',
  capacity_max: 250,
  duration_min: 360,
  included_items: ['Mesas y sillas'],
  deposit_pct: null,
  requires_deposit: null,
  categories: { slug: 'salones' },
  prices: [
    { amount: '14000', unit: 'fijo' },
    {
      amount: '18000',
      unit: 'fijo',
      season_name: 'Navidad',
      season_start: '2030-12-25',
      season_end: '2030-12-25',
      season_yearly: true,
    },
  ],
  service_addons: [],
}

function abrir(
  ruta: string,
  datos: {
    providers: unknown
    turnos?: TurnoDia[]
    esperas?: string[]
    sesion?: boolean
    fotos?: string
    direccion?: string
    servicio?: Record<string, unknown>
  },
) {
  const filas: Record<string, unknown> = {
    providers: datos.providers,
    services: [{ ...servicio, ...datos.servicio }],
    date_waits: (datos.esperas ?? []).map((day) => ({ day })),
    media: [
      {
        id: 'f1',
        url: 'https://fotos.test/1.jpg',
        service_id: 's1',
        moderation_status: datos.fotos ?? 'aprobado',
      },
    ],
  }
  const rpc = vi.fn((nombre: string, args?: { p_wait?: boolean }) =>
    Promise.resolve({
      data:
        nombre === 'service_calendar'
          ? (datos.turnos ?? [turno(DIA, 'm', 'ocupado'), turno(DIA, 'v', 'libre')])
          : nombre === 'wait_date'
            ? args?.p_wait
            : nombre === 'direccion_salon'
              ? (datos.direccion ?? null)
              : nombre === 'opciones_renta'
                ? OPCIONES
                : [],
      error: null,
    }),
  )
  const from = vi.fn((tabla: string) => {
    const consulta: Record<string, unknown> = {
      then: (listo: (r: unknown) => unknown) => listo({ data: filas[tabla], error: null }),
      maybeSingle: () => Promise.resolve({ data: filas[tabla], error: null }),
    }
    for (const m of ['select', 'eq', 'in', 'order']) consulta[m] = () => consulta
    return consulta
  })
  const client = {
    rpc,
    from,
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: datos.sesion ? { user: { id: 'u1', user_metadata: {} } } : null },
      }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return Object.assign(rpc, { router })
}

describe('RF-021 · color de cada día', () => {
  it('distingue libre, un turno, apartado y no disponible', () => {
    expect(
      estadoPorDia([
        turno('a', 'm', 'libre'),
        turno('a', 'v', 'libre'),
        turno('b', 'm', 'libre'),
        turno('b', 'v', 'ocupado'),
        turno('c', 'm', 'ocupado'),
        turno('c', 'v', 'cerrado'),
        turno('d', 'm', 'pasado'),
      ]),
    ).toEqual({ a: 'available', b: 'partial', c: 'busy', d: 'unavailable' })
  })

  it('una fecha que el proveedor no abre no sale como ocupada, y se explica', () => {
    const turnos = [turno('2031-03-10', 'm', 'ocupado'), turno('2031-03-11', 'm', 'sin_abrir')]
    expect(estadoPorDia(turnos)).toEqual({ '2031-03-10': 'busy', '2031-03-11': 'unopened' })
    expect(avisoSinAbrir(turnos)).toBe('Este proveedor todavía no abre algunas de estas fechas.')
    expect(avisoSinAbrir(turnos.slice(1))).toBe('Este proveedor todavía no abre estas fechas.')
    expect(avisoSinAbrir(turnos.slice(0, 1))).toBeUndefined()
  })
})

describe('RF-020 · ficha', () => {
  it('enseña el negocio y deja elegir un turno libre de la fecha buscada', async () => {
    const rpc = abrir(`/negocio/salon-uno?categoria=salones&fecha=${DIA}`, { providers: negocio })

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Renta del salón')
    // El nombre del negocio lleva a su perfil, con la fecha (RF-127).
    expect(screen.getByRole('link', { name: 'Salón Uno' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/negocio\/salon-uno(\?fecha=|$)/),
    )
    expect(screen.getByText('Mesas y sillas')).toBeInTheDocument()
    expect(screen.getAllByText('$14,000', { selector: 'strong' }).length).toBeGreaterThan(0)
    // Los precios de otras fechas se ven antes de elegir una; el 10 de marzo cuesta lo normal.
    const navidad = screen.getByText('Navidad').closest('li')
    expect(navidad).toHaveTextContent('el 25 de diciembre')
    expect(navidad).toHaveTextContent('$18,000')
    expect(screen.queryByText(/tiene otro precio/)).not.toBeInTheDocument()
    expect(screen.getByText(/anticipo del 30 %/)).toBeInTheDocument()
    // Anticipo y saldo salen del precio real.
    expect(screen.getByText('$4,200')).toBeInTheDocument()
    expect(screen.getByText('$9,800')).toBeInTheDocument()
    // Las reseñas ya son las de verdad.
    expect(await screen.findByText(/Todavía no hay reseñas\./)).toBeInTheDocument()
    // El calendario se pide un instante después de pintar la ficha.
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('service_calendar', {
        p_service: 's1',
        p_from: '2031-03-01',
        p_to: '2031-04-30',
      }),
    )

    expect(await screen.findByRole('button', { name: /Matutino.*Apartado/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /Vespertino.*Libre/ }))
    expect(screen.getByRole('link', { name: /10\/03\/2031 · vespertino/ })).toBeInTheDocument()
  })

  it('RF-031 · "Apartar fecha" lleva a apartar con el servicio, turno, fecha e invitados', async () => {
    abrir(`/negocio/salon-uno?categoria=salones&fecha=${DIA}&invitados=120`, { providers: negocio })
    const enlace = () => screen.getByRole('link', { name: 'Apartar fecha' })

    // Sin turno todavía: avisa qué falta y no sale de la ficha.
    await userEvent.click(await screen.findByRole('button', { name: 'Apartar fecha' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Elige un turno en el calendario')
    expect(enlace()).toHaveAttribute('href', '#disponibilidad')

    await userEvent.click(await screen.findByRole('button', { name: /Vespertino.*Libre/ }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(enlace()).toHaveAttribute(
      'href',
      `/reservar?servicio=s1&turno=v&fecha=${DIA}&invitados=120`,
    )

    // El botón va a la misma dirección; sin sesión, reservas manda a iniciar sesión.
    await userEvent.click(screen.getByRole('button', { name: 'Apartar fecha' }))
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
  })

  it('en la app publicada no enseña datos inventados', async () => {
    vi.stubEnv('DEV', false)
    try {
      abrir('/negocio/salon-uno?servicio=s1', { providers: negocio })
      expect(await screen.findByText(/Todavía no hay reseñas\./)).toBeInTheDocument()
      expect(screen.queryByText('Ejemplo')).not.toBeInTheDocument()
      expect(screen.queryByText(/58 eventos/)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Tour virtual 360°' })).not.toBeInTheDocument()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('abre las fotos en grande', async () => {
    abrir('/negocio/salon-uno?servicio=s1', { providers: negocio })
    await userEvent.click(await screen.findByRole('button', { name: 'Ver foto 1 de 1' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('RF-031 · en tu propio servicio no se puede apartar, y ves tus fotos en revisión', async () => {
    abrir(`/negocio/salon-uno?categoria=salones&fecha=${DIA}`, {
      providers: { ...negocio, owner_id: 'u1' },
      sesion: true,
      fotos: 'pendiente',
    })
    expect(
      await screen.findByRole('heading', { name: 'Este servicio es tuyo' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apartar fecha' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Apartar fecha' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Agendar una visita' })).toBeNull()
    for (const enlace of screen.getAllByRole('link', { name: 'Editar servicio' }))
      expect(enlace).toHaveAttribute('href', '/proveedor/servicios/s1')
    expect(screen.getByText(/Tienes 1 foto en revisión/)).toBeInTheDocument()
  })

  it('un salón enseña su dirección completa y cómo llegar', async () => {
    const direccion = 'Insurgentes 120, Col. Bellavista, C.P. 63000, Tepic, Nayarit'
    abrir('/negocio/salon-uno?servicio=s1', { providers: negocio, direccion })
    expect(await screen.findByText(direccion)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute(
      'href',
      expect.stringContaining(encodeURIComponent(direccion)),
    )
  })

  it('avisa si el negocio no está publicado', async () => {
    abrir('/negocio/nadie?servicio=s1', { providers: null })
    expect(
      await screen.findByRole('heading', { name: 'Este negocio no está disponible' }),
    ).toBeInTheDocument()
  })
})

const OPCIONES = [1, 2, 3].map((dias) => ({
  dias,
  hasta: `2031-03-${9 + dias}`,
  libre: true,
  subtotal: String(14000 * dias),
  descuento_pct: dias >= 3 ? 10 : 0,
  total: String(dias >= 3 ? 14000 * dias * 0.9 : 14000 * dias),
  anticipo: String(dias >= 3 ? 14000 * dias * 0.9 * 0.3 : 14000 * dias * 0.3),
}))

describe('RF-126 · rentar varios días seguidos', () => {
  it('elige el último día, ve el total con descuento y aparta una sola renta', async () => {
    const rpc = abrir(`/negocio/salon-uno?categoria=salones&fecha=${DIA}&invitados=120`, {
      providers: negocio,
      servicio: { multi_day_max: 3, multi_day_discount_pct: 10, multi_day_discount_from: 3 },
    })
    expect(
      await screen.findByText(/hasta 3 días seguidos, con 10 % menos desde 3 días/),
    ).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: /Vespertino.*Libre/ }))
    expect(rpc).toHaveBeenCalledWith('opciones_renta', {
      p_service: 's1',
      p_from: DIA,
      p_shift: 'v',
      p_guests: 120,
    })
    await userEvent.click(await screen.findByRole('combobox', { name: 'Último día' }))
    await userEvent.click(screen.getByRole('option', { name: /12\/03\/2031 · 3 días/ }))
    expect(screen.getByText('Descuento por 3 días (10 %)')).toBeInTheDocument()
    expect(screen.getAllByText('$37,800').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /10\/03\/2031 a 12\/03\/2031/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Apartar fecha' })).toHaveAttribute(
      'href',
      `/reservar?servicio=s1&turno=v&fecha=${DIA}&invitados=120&dias=3`,
    )
  })
})

describe('RF-126 · elegir los días en el calendario', () => {
  const dia = (n: number) => `2031-03-${n}`
  const conDias = (max: number) => ({
    providers: negocio,
    servicio: { multi_day_max: max, multi_day_discount_pct: null, multi_day_discount_from: null },
    turnos: [10, 11, 12, 13, 14].map((n) => turno(dia(n), 'v', 'libre')),
  })
  const tocar = async (n: number) =>
    userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${n} de marzo`) }))
  const marcados = () =>
    screen
      .getAllByRole('button', { pressed: true })
      .map((b) => b.textContent)
      .filter((t) => /^\d+$/.test(t ?? ''))
  const ruta = `/negocio/salon-uno?categoria=salones&fecha=${DIA}&invitados=120`

  it('se toca el primer día y luego el último, y con el turno se apartan todos', async () => {
    abrir(ruta, conDias(3))
    expect(await screen.findByText(/Toca también el último, hasta el 12 de marzo/)).toBeVisible()
    await tocar(12)
    expect(marcados()).toEqual(['10', '11', '12'])
    expect(screen.getByText('3 días: del 10 de marzo al 12 de marzo.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Vespertino.*Libre/ }))
    expect(await screen.findByRole('link', { name: 'Apartar fecha' })).toHaveAttribute(
      'href',
      expect.stringContaining('&dias=3'),
    )
    // Otro toque empieza de nuevo.
    await tocar(11)
    expect(marcados()).toEqual(['11'])
  })

  it('un día más lejos de lo que permite, o antes, empieza de nuevo', async () => {
    abrir(ruta, conDias(3))
    await tocar(14)
    expect(marcados()).toEqual(['14'])
    await tocar(13)
    expect(marcados()).toEqual(['13'])
  })

  it('si solo se renta por día, cada toque cambia la fecha', async () => {
    abrir(ruta, conDias(1))
    await tocar(11)
    expect(marcados()).toEqual(['11'])
    expect(screen.queryByText('¿Varios días?')).not.toBeInTheDocument()
  })
})

describe('RF-062 y RF-063 · precio de la fecha y extras', () => {
  const NAVIDAD = '2030-12-25'
  const ruta = `/negocio/salon-uno?categoria=salones&fecha=${NAVIDAD}`
  const datos = {
    providers: negocio,
    turnos: [turno(NAVIDAD, 'm', 'libre')],
    servicio: {
      service_addons: [
        { id: 'x1', name: 'Hora extra', price: '1000', max_quantity: 1 },
        { id: 'x2', name: 'Mesero', price: '500', max_quantity: 2 },
      ],
    },
  }

  it('dice por qué sube el precio, suma los extras y los lleva a apartar', async () => {
    const rpc = abrir(ruta, { ...datos, sesion: true })
    expect(await screen.findByText('Esta fecha tiene otro precio: Navidad')).toBeInTheDocument()
    expect(screen.getByText(/Su precio normal es \$14,000\./)).toBeInTheDocument()
    expect(screen.getByText('+$4,000')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Agregar Hora extra' }))
    await userEvent.click(screen.getByRole('button', { name: 'Agregar Mesero' }))
    await userEvent.click(screen.getByRole('button', { name: 'Uno más de Mesero' }))
    expect(screen.getByRole('button', { name: 'Uno más de Mesero' })).toBeDisabled()
    expect(screen.getAllByText('$20,000').length).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Hora extra' }))
    expect(screen.getAllByText('$19,000').length).toBeGreaterThan(0)

    await userEvent.click(await screen.findByRole('button', { name: /Matutino/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Apartar fecha' }))
    expect(rpc.router.state.location.pathname).toBe('/reservar')
    const p = new URLSearchParams(rpc.router.state.location.search)
    expect(p.get('fecha')).toBe(NAVIDAD)
    expect(p.get('extras')).toBe('x2:2')
  })

  it('en tu propio servicio los extras se ven sin botón', async () => {
    abrir(ruta, { ...datos, providers: { ...negocio, owner_id: 'u1' }, sesion: true })
    expect(await screen.findByText('Tus clientes los agregan al apartar.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Agregar Hora extra/ })).not.toBeInTheDocument()
  })
})

describe('RF-064 · "Avísame cuando abra"', () => {
  const cerrado = [turno(DIA, 'm', 'sin_abrir'), turno('2031-03-11', 'm', 'sin_abrir')]
  const ruta = `/negocio/salon-uno?categoria=salones&fecha=${DIA}`

  it('pide el aviso y lo quita con el mismo botón', async () => {
    const rpc = abrir(ruta, { providers: negocio, turnos: cerrado, sesion: true })
    const boton = await screen.findByRole('button', { name: 'Avísame cuando abra' })
    await waitFor(() => expect(boton).toBeEnabled())
    expect(screen.getByText(/todavía no abre el 10 de marzo/)).toBeInTheDocument()
    expect(screen.queryByText('Turnos del 10 de marzo')).not.toBeInTheDocument()
    await userEvent.click(boton)
    expect(rpc).toHaveBeenCalledWith('wait_date', { p_service: 's1', p_day: DIA, p_wait: true })
    expect(await screen.findByText(/Te avisaremos cuando abra el 10 de marzo/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ya no me avises' }))
    expect(rpc).toHaveBeenCalledWith('wait_date', { p_service: 's1', p_day: DIA, p_wait: false })
    expect(await screen.findByRole('button', { name: 'Avísame cuando abra' })).toBeEnabled()
  })

  it('recuerda las que ya esperaba y deja elegir otro día sin abrir', async () => {
    abrir(ruta, { providers: negocio, turnos: cerrado, sesion: true, esperas: [DIA] })
    expect(await screen.findByRole('button', { name: 'Ya no me avises' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /11 de marzo.*Todavía no abre/ }))
    expect(screen.getByText(/11\/03\/2031 · todavía no abre/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Avísame cuando abra' })).toBeInTheDocument()
  })

  it('sin sesión, lleva a iniciarla y guarda a dónde volver', async () => {
    const rpc = abrir(ruta, { providers: negocio, turnos: cerrado })
    await userEvent.click(await screen.findByRole('button', { name: 'Avísame cuando abra' }))
    expect(rpc.router.state.location.pathname).toBe('/iniciar-sesion')
    expect(rpc.router.state.location.state).toEqual({ desde: `${ruta}&servicio=s1` })
    expect(rpc).not.toHaveBeenCalledWith('wait_date', expect.anything())
  })
})
