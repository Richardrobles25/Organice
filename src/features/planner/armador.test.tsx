import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { cuentas, revisar, type Elegido } from './armador'
import { PanelFiesta } from './PanelFiesta'

const EVENTO = {
  id: 'ev-1',
  type: 'xv',
  name: 'XV años',
  date: '2031-03-10',
  guest_count: 150,
  budget: 40000,
  day_part: 'noche',
  wizard_step: 2,
  status: 'borrador',
}

function elegido(n: number, datos: Partial<Elegido>): Elegido {
  return {
    item_id: `item-${n}`,
    service_id: `servicio-${n}`,
    service_name: 'Renta',
    provider_slug: `negocio-${n}`,
    provider_name: `Negocio ${n}`,
    category_slug: 'salones',
    category_name: 'Salones',
    shift_id: 'turno-1',
    shift_name: 'Noche',
    total: 18000,
    deposit: 5400,
    fee: 0,
    requires_deposit: false,
    available: true,
    booking_id: null,
    booking_status: null,
    photo: null,
    ...datos,
  }
}

const OPCIONES = [
  {
    service_id: 'servicio-1',
    service_name: 'Salón Las Jacarandas',
    provider_id: 'p1',
    provider_slug: 'negocio-1',
    provider_name: 'Eventos Uno',
    colonia: 'Centro',
    rating_avg: null,
    capacity_max: 200,
    shift_id: 'turno-1',
    shift_name: 'Noche',
    start_time: '18:00',
    end_time: '02:00',
    unit: 'fijo',
    unit_amount: 18000,
    total: 18000,
    deposit: 5400,
    photo: null,
  },
  {
    service_id: 'servicio-2',
    service_name: 'Taquizas Don Beto',
    provider_id: 'p2',
    provider_slug: 'negocio-2',
    provider_name: 'Don Beto',
    colonia: null,
    rating_avg: null,
    capacity_max: null,
    shift_id: 'turno-2',
    shift_name: 'Noche',
    start_time: '18:00',
    end_time: '02:00',
    unit: 'persona',
    unit_amount: 185,
    total: 27750,
    deposit: 8325,
    photo: null,
  },
]

let elegidos: Elegido[]
let eventos: (typeof EVENTO)[]
let rpc: ReturnType<typeof vi.fn>
let escrituras: { tabla: string; accion: string; datos?: unknown }[]

function abrir(ruta: string, panel = false) {
  const tabla = (nombre: string) => {
    let accion = 'select'
    let datos: unknown
    const consulta: Record<string, unknown> = {
      insert: (d: unknown) => ((accion = 'insert'), (datos = d), consulta),
      update: (d: unknown) => ((accion = 'update'), (datos = d), consulta),
      delete: () => ((accion = 'delete'), consulta),
      then: (listo: (r: unknown) => unknown) => {
        if (accion !== 'select') escrituras.push({ tabla: nombre, accion, datos })
        if (nombre === 'event_items' && accion === 'insert') {
          const d = datos as { service_id: string }
          elegidos = [...elegidos, elegido(elegidos.length + 1, { service_id: d.service_id })]
        }
        if (nombre === 'event_items' && accion === 'delete') elegidos = elegidos.slice(0, -1)
        return listo({ data: nombre === 'events' ? eventos : [], error: null })
      },
    }
    for (const m of ['select', 'eq', 'in', 'is', 'order']) consulta[m] = () => consulta
    consulta.maybeSingle = () => Promise.resolve({ data: eventos[0] ?? null, error: null })
    consulta.single = () => {
      escrituras.push({ tabla: nombre, accion, datos })
      return Promise.resolve({ data: { id: 'ev-1' }, error: null })
    }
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
  const router = createMemoryRouter(
    panel
      ? [
          {
            path: '/negocio/:slug',
            element: (
              <PanelFiesta
                evento="ev-1"
                servicio={{ id: 'servicio-2', name: 'Taquiza', categoria: 'catering' }}
              />
            ),
          },
          { path: '*', element: <p>otra pantalla</p> },
        ]
      : routes,
    { initialEntries: [ruta] },
  )
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

const abrirPanel = () => abrir('/negocio/negocio-2?evento=ev-1', true)

beforeEach(() => {
  elegidos = []
  eventos = [EVENTO]
  escrituras = []
  rpc = vi.fn((nombre: string) =>
    Promise.resolve(
      nombre === 'armador_opciones'
        ? { data: OPCIONES, error: null }
        : nombre === 'armador_resumen'
          ? { data: elegidos, error: null }
          : nombre === 'armador_apartar'
            ? { data: { eventId: 'ev-1', bookings: [], total: 0, depositTotal: 0 }, error: null }
            : { data: [], error: null },
    ),
  )
})

describe('RF-027 · datos del evento', () => {
  const base = {
    tipo: 'boda',
    fecha: '2031-03-10',
    invitados: '150',
    presupuesto: '',
    momento: 'noche' as const,
  }

  it('revisa fecha, invitados y presupuesto', () => {
    expect(revisar({ ...base, fecha: '' }, '2031-01-01')).toBe('Elige la fecha de tu fiesta.')
    expect(revisar({ ...base, fecha: '2031-01-01' }, '2031-01-01')).toMatch(/a partir de mañana/)
    expect(revisar({ ...base, invitados: '0' }, '2031-01-01')).toMatch(/invitados/)
    expect(revisar({ ...base, presupuesto: '$120,000' }, '2031-01-01')).toEqual({
      tipo: 'boda',
      nombre: 'Boda',
      fecha: '2031-03-10',
      invitados: 150,
      presupuesto: 120000,
      momento: 'noche',
    })
  })
})

describe('RF-029 · cuentas del presupuesto', () => {
  it('suma, desglosa por categoría y avisa si se pasa', () => {
    const lista = [
      elegido(1, {}),
      elegido(2, {
        category_slug: 'catering',
        category_name: 'Catering',
        total: 27750,
        deposit: 8325,
      }),
      elegido(3, { available: false, total: 9000 }),
      elegido(4, { booking_id: 'r1', booking_status: 'confirmada', total: 5000, deposit: 1500 }),
    ]
    const c = cuentas(lista, 40000)
    expect(c.total).toBe(50750)
    expect(c.porCategoria).toEqual([
      { slug: 'salones', nombre: 'Salones', total: 23000 },
      { slug: 'catering', nombre: 'Catering', total: 27750 },
    ])
    // Lo ya apartado no se vuelve a cobrar; lo que ya no está libre no cuenta.
    expect(c.anticipo).toBe(13725)
    expect(c.yaNoLibres).toHaveLength(1)
    expect(c.excedente).toBe(10750)
    expect(c.masCara).toBe('catering')
    expect(cuentas(lista, null).excedente).toBe(0)
  })
})

describe('RF-027 · pantallas del armador', () => {
  it('paso 1: pide lo que falta y crea el borrador', async () => {
    eventos = []
    const router = abrir('/armar')
    await screen.findByRole('heading', { level: 1, name: 'Arma tu fiesta' })
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')

    await userEvent.click(screen.getByRole('button', { name: 'Ver servicios libres' }))
    expect(await screen.findByText('Elige la fecha de tu fiesta.')).toBeVisible()

    // El calendario es el de ORGANICE: se abre, se pasa al mes siguiente y se elige un día.
    await userEvent.click(screen.getByRole('button', { name: /Fecha/ }))
    const calendario = screen.getByRole('dialog', { name: 'Elegir fecha' })
    await userEvent.click(within(calendario).getByRole('button', { name: 'Mes siguiente' }))
    await userEvent.click(within(calendario).getByRole('button', { name: /^15 de / }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Fecha 15\// })).toBeVisible()
    await userEvent.type(screen.getByLabelText('Invitados'), '150')
    await userEvent.type(screen.getByLabelText(/Presupuesto/), '40000')
    await userEvent.click(screen.getByRole('button', { name: 'Tarde' }))
    eventos = [EVENTO]
    await userEvent.click(screen.getByRole('button', { name: 'Ver servicios libres' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Elige tus servicios' }),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe('/armar/ev-1')
    expect(escrituras[0]).toMatchObject({
      tabla: 'events',
      accion: 'insert',
      datos: {
        user_id: 'yo',
        status: 'borrador',
        guest_count: 150,
        budget: 40000,
        day_part: 'tarde',
      },
    })
  })

  it('paso 2: enseña lo libre como tarjetas que abren la ficha del proveedor', async () => {
    elegidos = [elegido(1, {})]
    abrir('/armar/ev-1?paso=2')
    const enlace = await screen.findByRole('link', { name: 'Taquizas Don Beto' })
    expect(enlace).toHaveAttribute(
      'href',
      '/negocio/negocio-2?evento=ev-1&categoria=salones&servicio=servicio-2',
    )
    expect(enlace.closest('article')).toHaveTextContent('Desde $27,750 / tu fiesta')
    expect(rpc).toHaveBeenCalledWith('armador_opciones', { p_event: 'ev-1', p_category: 'salones' })

    // Lo que ya está en la fiesta se marca en su tarjeta, en su categoría y en el presupuesto.
    const puesto = screen.getByRole('link', { name: 'Salón Las Jacarandas' }).closest('article')!
    expect(puesto).toHaveTextContent('✓ En tu fiesta')
    expect(screen.getByText('Llevas $18,000')).toBeInTheDocument()
    expect(
      within(screen.getByRole('navigation', { name: 'Categorías' })).getByLabelText(
        'con servicio elegido',
      ),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Catering' }))
    expect(rpc).toHaveBeenLastCalledWith('armador_opciones', {
      p_event: 'ev-1',
      p_category: 'catering',
    })
  })

  it('en la ficha, el panel de la fiesta da el precio y agrega el servicio', async () => {
    const router = abrirPanel()
    const panel = await screen.findByRole('region', { name: 'Para tu fiesta' })
    expect(await within(panel).findByText('XV años')).toBeVisible()
    expect(panel).toHaveTextContent('10/03/2031 · 150 invitados')
    expect(panel).toHaveTextContent('Taquiza · turno noche$27,750')
    expect(panel).toHaveTextContent('Anticipo para apartar$8,325')

    await userEvent.click(within(panel).getByRole('button', { name: 'Agregar a mi fiesta' }))
    expect(escrituras.at(-1)).toMatchObject({
      tabla: 'event_items',
      accion: 'insert',
      datos: { event_id: 'ev-1', service_id: 'servicio-2', shift_id: 'turno-2' },
    })
    expect(router.state.location.pathname + router.state.location.search).toBe(
      '/armar/ev-1?paso=2&categoria=catering',
    )
    expect(router.state.location.state).toMatchObject({
      cambio: { tipo: 'agregado', negocio: 'Taquizas Don Beto' },
    })
  })

  it('al volver de la ficha avisa que se agregó, se puede deshacer y no se repite', async () => {
    const router = abrir('/armar/ev-1?paso=2&categoria=catering')
    await screen.findByRole('heading', { name: 'Elige tus servicios' })
    expect(screen.queryByText('Se agregó a tu fiesta')).not.toBeInTheDocument()

    elegidos = [elegido(2, { service_id: 'servicio-2' })]
    await act(() => router.navigate('/armar'))
    await act(() =>
      router.navigate('/armar/ev-1?paso=2&categoria=catering', {
        state: {
          cambio: {
            tipo: 'agregado',
            negocio: 'Taquizas Don Beto',
            foto: null,
            opcion: OPCIONES[1],
          },
        },
      }),
    )
    const aviso = (await screen.findByText('Se agregó a tu fiesta')).closest('[role=status]')!
    expect(aviso).toHaveTextContent('Taquizas Don Beto')
    // Recargar o regresar no lo repite.
    expect(router.state.location.state).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await screen.findByText('Se quitó de tu fiesta')).toBeVisible()
    expect(escrituras.at(-1)).toMatchObject({ tabla: 'event_items', accion: 'delete' })
  })

  it('en la ficha, si ya está en la fiesta se puede quitar; si no está libre, lo dice', async () => {
    elegidos = [elegido(2, { service_id: 'servicio-2' })]
    abrirPanel()
    expect(await screen.findByText('✓ Ya está en tu fiesta.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Quitar de mi fiesta' })).toBeVisible()
  })

  it('paso 3: resume, avisa lo que ya no está libre y aparta todo junto', async () => {
    elegidos = [
      elegido(1, { service_name: 'Salón Las Jacarandas' }),
      elegido(2, { service_name: 'DJ Marea', available: false, category_name: 'Espectáculos' }),
    ]
    const router = abrir('/armar/ev-1?paso=3')
    expect(await screen.findByText('Un servicio que guardaste ya no está libre')).toBeVisible()
    expect(screen.getByRole('button', { name: /Apartar y pagar/ })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Quitar DJ Marea' }))
    elegidos = [elegido(1, { service_name: 'Salón Las Jacarandas' })]
    const apartar = await screen.findByRole('button', { name: 'Apartar y pagar $5,400' })
    expect(screen.getByText('Saldo después').nextElementSibling).toHaveTextContent('$12,600')

    await userEvent.click(screen.getByRole('radio', { name: /Apartar sin pagar todavía/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Apartar sin pagar' }))
    expect(apartar).not.toBeInTheDocument()
    expect(rpc).toHaveBeenCalledWith('armador_apartar', { p_event: 'ev-1', p_payment_method: null })
    expect(router.state.location.pathname).toBe('/eventos/ev-1')
  })

  it('RF-030 · al volver enseña las fiestas guardadas para seguir armando', async () => {
    abrir('/armar')
    const guardadas = await screen.findByRole('region', { name: 'Tus fiestas guardadas' })
    expect(within(guardadas).getByRole('link', { name: 'Seguir armando' })).toHaveAttribute(
      'href',
      '/armar/ev-1',
    )
  })

  describe('agregar servicios dentro del evento', () => {
    it('lista lo libre para el evento y al agregar regresa ahí mismo', async () => {
      const router = abrir('/eventos/ev-1/servicios?categoria=catering')
      expect(
        await screen.findByRole('heading', { name: 'Agrega servicios a XV años' }),
      ).toBeVisible()
      const ruta = screen.getByRole('navigation', { name: 'Ruta' })
      expect(within(ruta).getByRole('link', { name: 'XV años' })).toHaveAttribute(
        'href',
        '/eventos/ev-1',
      )
      expect(rpc).toHaveBeenCalledWith('armador_opciones', {
        p_event: 'ev-1',
        p_category: 'catering',
      })
      expect(await screen.findByRole('link', { name: /Taquizas Don Beto/ })).toHaveAttribute(
        'href',
        '/negocio/negocio-2?evento=ev-1&categoria=catering&servicio=servicio-2&desde=evento',
      )
      expect(screen.queryByRole('region', { name: 'Por apartar' })).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Salones' }))
      expect(router.state.location.pathname + router.state.location.search).toBe(
        '/eventos/ev-1/servicios?categoria=salones',
      )
    })

    it('la ficha abierta desde el evento regresa al evento', async () => {
      const router = abrir('/negocio/negocio-2?evento=ev-1&desde=evento', true)
      await userEvent.click(await screen.findByRole('button', { name: 'Agregar a mi fiesta' }))
      expect(router.state.location.pathname + router.state.location.search).toBe(
        '/eventos/ev-1/servicios?categoria=catering',
      )
    })

    it('se revisa y aparta sin salir del evento', async () => {
      elegidos = [elegido(1, { service_name: 'Salón Las Jacarandas' })]
      const router = abrir('/eventos/ev-1/servicios')
      const barra = await screen.findByRole('region', { name: 'Por apartar' })
      expect(barra).toHaveTextContent('1 por apartar$18,000')
      await userEvent.click(within(barra).getByRole('button', { name: 'Revisar y apartar' }))
      expect(await screen.findByRole('heading', { name: 'Aparta tus servicios' })).toBeVisible()
      expect(screen.getByRole('link', { name: 'Volver a mi evento' })).toHaveAttribute(
        'href',
        '/eventos/ev-1',
      )
      await userEvent.click(screen.getByRole('button', { name: 'Apartar y pagar $5,400' }))
      expect(router.state.location.pathname).toBe('/eventos/ev-1')
    })

    it('si faltan los invitados los pide, y si ya pasó no deja agregar', async () => {
      eventos = [{ ...EVENTO, guest_count: null as unknown as number }]
      abrir('/eventos/ev-1/servicios')
      expect(await screen.findByText(/Completa estos datos/)).toBeVisible()
      cleanup()

      eventos = [{ ...EVENTO, date: '2020-01-01' }]
      abrir('/eventos/ev-1/servicios')
      expect(await screen.findByText(/Este evento ya pasó/)).toBeVisible()
    })
  })
})
