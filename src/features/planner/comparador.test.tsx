import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import type { Servicio } from '@/features/catalog/api'
import { grupos, leerLista, soloDiferencias, turnosPorApartar, type Columna } from './comparador'

const DIA = '2031-03-10'

function columna(n: number, datos: Partial<Columna> = {}, servicio: Partial<Servicio> = {}) {
  return {
    id: `p${n}`,
    slug: `negocio-${n}`,
    nombre: `Negocio ${n}`,
    foto: null,
    colonia: 'Centro',
    rating: 4.5,
    politica: null,
    total: 18000,
    anticipo: 5400,
    turnos: [{ id: 't1', nombre: 'Noche', libre: true, total: 18000 }],
    servicio: {
      id: `s${n}`,
      name: 'Renta',
      description: null,
      kind: 'principal',
      categoria: 'salones',
      capacityMax: 200,
      durationMin: null,
      incluye: ['Montaje'],
      extras: [],
      precio: { amount: 18000, unit: 'fijo' },
      tarifas: [],
      saldoDias: 3,
      anticipoPct: 30,
      pideAnticipo: true,
      ...servicio,
    },
    ...datos,
  } as Columna
}

const fila = (lista: ReturnType<typeof grupos>, nombre: string) =>
  lista.flatMap((g) => g.filas).find((f) => f.nombre === nombre)

describe('RF-025 · filas de la comparación', () => {
  const con = { conFecha: true, invitados: 150 }

  it('marca el mejor, y a nadie si todos empatan', () => {
    const l = grupos([columna(1), columna(2, { total: 14000 })], con)
    expect(fila(l, 'Precio')!.celdas.map((c) => c.mejor)).toEqual([undefined, true])
    expect(fila(l, 'Calificación')!.celdas.some((c) => c.mejor)).toBe(false)
  })

  it('junta lo que incluyen sin repetir por acentos o mayúsculas, y separa lo que es extra', () => {
    const l = grupos(
      [
        columna(1, {}, { incluye: ['Mantelería'] }),
        columna(
          2,
          {},
          {
            incluye: ['manteleria '],
            extras: [{ id: 'x1', nombre: 'DJ', precio: 5500, maximo: 1 }],
          },
        ),
      ],
      con,
    )
    expect(l.find((g) => g.nombre === 'Qué incluye')!.filas.map((f) => f.nombre)).toEqual([
      'Mantelería',
      'DJ',
    ])
    expect(fila(l, 'DJ')!.celdas.map((c) => c.texto)).toEqual(['No incluido', 'Extra: $5,500'])
  })

  it('no enseña filas sin datos y puede dejar solo las diferencias', () => {
    const l = grupos([columna(1), columna(2, { colonia: 'Lindavista' })], con)
    expect(fila(l, 'Duración')).toBeUndefined()
    expect(fila(l, 'Cancelación')).toBeUndefined()
    expect(soloDiferencias(l).flatMap((g) => g.filas.map((f) => f.nombre))).toEqual(['Zona'])
  })

  it('sin fecha no compara precios de unidades distintas', () => {
    const l = grupos([columna(1), columna(2, {}, { precio: { amount: 185, unit: 'persona' } })], {
      conFecha: false,
      invitados: null,
    })
    expect(fila(l, 'Precio desde')!.celdas).toEqual([
      { texto: '$18,000 / evento' },
      { texto: '$185 / persona' },
    ])
    expect(fila(l, 'Estado')).toBeUndefined()
  })

  it('en categorías sin cupo no habla de capacidad', () => {
    const sin = [1, 2].map((n) => columna(n, {}, { categoria: 'catering', capacityMax: null }))
    const nombres = grupos(sin, con).map((g) => g.nombre)
    expect(nombres).toContain('Detalles del servicio')
    expect(nombres).not.toContain('Capacidad y espacio')
  })

  it('si no caben los invitados lo dice y no deja apartar', () => {
    const c = columna(1, {}, { capacityMax: 100 })
    expect(fila(grupos([c], con), 'Invitados')!.celdas[0].texto).toBe('Hasta 100 · no caben 150')
    expect(turnosPorApartar(c, 150)).toEqual([])
    expect(turnosPorApartar(c, 80)).toHaveLength(1)
  })
})

// ------------------------------------------------------------ Pantalla
const NEGOCIOS = [1, 2, 3].map((n) => ({
  id: `p${n}`,
  slug: `negocio-${n}`,
  name: ['Salón Las Jacarandas', 'Terraza Edison', 'Quinta Los Naranjos'][n - 1],
  description: null,
  colonia: 'Centro',
  time_zone: 'America/Mazatlan',
  rating_avg: 4 + n / 10,
  premium_badge: false,
  deposit_pct: 30,
  requires_deposit_to_book: true,
  cancellation_policy: null,
}))
const precioDe = (n: number) => 10000 + n * 2000
const servicioDe = (n: number) => ({
  id: `s${n}`,
  name: NEGOCIOS[n - 1].name,
  description: null,
  kind: 'principal',
  capacity_max: 100 + n * 50,
  duration_min: null,
  included_items: ['Montaje'],
  deposit_pct: null,
  requires_deposit: null,
  balance_due_days: null,
  categories: { slug: 'salones', name: 'Salones' },
  prices: [{ amount: precioDe(n), unit: 'fijo' }],
  service_addons: [],
  media: [],
  providers: NEGOCIOS[n - 1],
})

let escrituras: { tabla: string; datos: unknown }[]
let elegidos: unknown[]

function abrir(ruta: string) {
  const from = vi.fn((tabla: string) => {
    const filtros: Record<string, unknown> = {}
    let escrito: unknown
    const filas = () => {
      if (tabla === 'services')
        return [1, 2, 3]
          .filter((n) => !filtros.provider_id || filtros.provider_id === `p${n}`)
          .filter((n) => !filtros.id || filtros.id === `s${n}`)
          .map(servicioDe)
      if (tabla === 'providers') return NEGOCIOS.filter((p) => p.slug === filtros.slug)
      if (tabla === 'shifts')
        return [{ id: 't1', name: 'Noche', start_time: '18:00:00', end_time: '01:00:00' }]
      if (tabla === 'events')
        return [
          {
            id: 'ev-1',
            type: 'xv',
            name: 'XV años',
            date: DIA,
            guest_count: 150,
            budget: null,
            day_part: 'noche',
            wizard_step: 2,
            status: 'activo',
          },
        ]
      return []
    }
    const consulta: Record<string, unknown> = {
      eq: (campo: string, valor: unknown) => ((filtros[campo] = valor), consulta),
      insert: (d: unknown) => ((escrito = d), consulta),
      then: (listo: (r: unknown) => unknown) => {
        if (escrito) escrituras.push({ tabla, datos: escrito })
        return listo({ data: filas(), error: null })
      },
      maybeSingle: () => Promise.resolve({ data: filas()[0] ?? null, error: null }),
    }
    for (const m of ['select', 'in', 'is', 'order', 'limit']) consulta[m] = () => consulta
    return consulta
  })
  const opcion = (n: number) => ({
    service_id: `s${n}`,
    service_name: 'Renta del lugar',
    provider_id: `p${n}`,
    provider_slug: `negocio-${n}`,
    provider_name: NEGOCIOS[n - 1].name,
    shift_id: 't1',
    shift_name: 'Noche',
    total: precioDe(n),
    deposit: 4000,
    photo: null,
  })
  const rpc = vi.fn((nombre: string, p: Record<string, string>) => {
    const datos: Record<string, unknown> = {
      // Quinta Los Naranjos (3) está ocupada ese día.
      service_calendar: [
        {
          day: DIA,
          shift_id: 't1',
          shift_name: 'Noche',
          start_time: '18:00:00',
          end_time: '01:00:00',
          state: p?.p_service === 's3' ? 'ocupado' : 'libre',
        },
      ],
      precio_de_fecha: [{ monto: precioDe(Number(p?.p_servicio?.slice(1))), unidad: 'fijo' }],
      search_services: [1, 2].map((n) => ({
        provider_id: `p${n}`,
        slug: `negocio-${n}`,
        name: `Negocio ${n}`,
        colonia: null,
        rating_avg: null,
        capacity_max: null,
        price_from: null,
        price_unit: null,
      })),
      armador_opciones: [1, 2].map(opcion),
      armador_resumen: elegidos,
    }
    return Promise.resolve({ data: datos[nombre] ?? [], error: null })
  })
  const session = { user: { id: 'yo', email: 'ana@ejemplo.test', user_metadata: {} } } as Session
  const client = {
    rpc,
    from,
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

beforeEach(() => {
  escrituras = []
  elegidos = []
  sessionStorage.clear()
})

const celdas = async (nombre: string) =>
  within((await screen.findByRole('rowheader', { name: nombre })).closest('tr')!)
    .getAllByRole('cell')
    .map((c) => c.textContent)

describe('RF-025 · pantalla', () => {
  it('compara en la fecha y deja apartar solo lo libre', async () => {
    abrir(`/comparar?categoria=salones&fecha=${DIA}&invitados=150&n=negocio-1,negocio-2,negocio-3`)
    expect(await celdas('Precio')).toEqual(['$12,000Mejor', '$14,000', '$16,000'])
    expect(await celdas('Estado')).toEqual(['Libre: noche', 'Libre: noche', 'No está libre'])
    const apartar = screen.getAllByRole('link', { name: /^Apartar turno Noche/ })
    expect(apartar).toHaveLength(2)
    expect(apartar[0]).toHaveAttribute(
      'href',
      `/reservar?servicio=s1&turno=t1&fecha=${DIA}&invitados=150`,
    )
  })

  it('agrega otro desde la ventana, lo quita y recuerda la lista', async () => {
    const router = abrir(`/comparar?categoria=salones&fecha=${DIA}&n=negocio-1`)
    await userEvent.click(await screen.findByRole('button', { name: /Agregar otro/ }))
    const ventana = screen.getByRole('dialog', { name: 'Elige salones para comparar' })
    // El ocupado no sale mientras esté puesto "Libres"; al quitarlo se ve, pero no se elige.
    expect(await within(ventana).findByRole('checkbox', { name: /Terraza Edison/ })).toBeEnabled()
    expect(within(ventana).queryByText('Quinta Los Naranjos')).not.toBeInTheDocument()
    await userEvent.click(within(ventana).getByRole('button', { name: /Libres el/ }))
    expect(within(ventana).getByRole('checkbox', { name: /Quinta Los Naranjos/ })).toBeDisabled()

    await userEvent.click(within(ventana).getByRole('checkbox', { name: /Terraza Edison/ }))
    await userEvent.click(within(ventana).getByRole('button', { name: 'Agregar' }))
    expect(await screen.findByRole('columnheader', { name: 'Terraza Edison' })).toBeVisible()
    expect(new URLSearchParams(router.state.location.search).get('n')).toBe('negocio-1,negocio-2')
    expect(leerLista('salones')).toEqual(['negocio-1', 'negocio-2'])

    await userEvent.click(screen.getByRole('button', { name: 'Quitar Salón Las Jacarandas' }))
    expect(
      screen.queryByRole('columnheader', { name: 'Salón Las Jacarandas' }),
    ).not.toBeInTheDocument()
  })

  it('para una fiesta agrega el elegido y regresa a ella', async () => {
    const router = abrir(
      '/comparar?categoria=salones&evento=ev-1&desde=evento&n=negocio-1,negocio-2',
    )
    const botones = await screen.findAllByRole('button', { name: 'Agregar a mi fiesta' })
    await userEvent.click(botones[1])
    expect(escrituras).toEqual([
      {
        tabla: 'event_items',
        datos: { event_id: 'ev-1', service_id: 's2', shift_id: 't1', estimated_price: 14000 },
      },
    ])
    expect(router.state.location.pathname).toBe('/eventos/ev-1/servicios')
    expect(await screen.findByText('Se agregó a tu fiesta')).toBeVisible()
  })

  it('desde la ficha se abre encima, con el negocio que se ve primero, y no te saca de ahí', async () => {
    sessionStorage.setItem('organice:comparar:salones', 'negocio-1')
    const router = abrir(`/negocio/negocio-2?categoria=salones&fecha=${DIA}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Comparar este negocio' }))
    const ventana = screen.getByRole('dialog', { name: 'Comparar' })
    const nombres = await within(ventana).findAllByRole('columnheader', { name: /Salón|Terraza/ })
    expect(nombres.map((n) => n.textContent)).toEqual(['Terraza Edison', 'Salón Las Jacarandas'])
    // El que se está viendo no se quita ni se cambia.
    expect(within(ventana).getByText('Estás viendo este')).toBeVisible()
    expect(within(ventana).getAllByRole('button', { name: /^Quitar/ })).toHaveLength(1)

    // Elegir otro sucede en la misma ventana; Escape regresa a la tabla, no cierra todo.
    await userEvent.click(within(ventana).getByRole('button', { name: /Agregar otro/ }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await userEvent.keyboard('{Escape}')
    expect(await within(ventana).findByRole('switch')).toBeVisible()

    await userEvent.click(within(ventana).getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(router.state.location.pathname + router.state.location.search).toBe(
      `/negocio/negocio-2?categoria=salones&fecha=${DIA}`,
    )
  })

  it('"atrás" cierra la ventana sin salir de la ficha', async () => {
    const router = abrir('/negocio/negocio-2?categoria=salones')
    const boton = await screen.findByRole('button', { name: 'Comparar este negocio' })
    const subir = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await userEvent.click(boton)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // La ficha de atrás se queda donde estaba.
    expect(subir).not.toHaveBeenCalled()
    subir.mockRestore()
    await act(() => router.navigate(-1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/negocio/negocio-2')
  })
})
