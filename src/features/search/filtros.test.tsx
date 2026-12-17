import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import type { Resultado } from './api'
import { sumarDias } from './busqueda'
import {
  aplicarFiltros,
  conFiltros,
  cuantosFiltros,
  leerFiltros,
  opcionesDe,
  SIN_FILTROS,
} from './filtros'

const DIA = '2031-03-10'

function salon(n: number, datos: Partial<Resultado>): Resultado {
  return {
    service_id: `s${n}`,
    business: `Negocio ${n}`,
    provider_id: String(n),
    slug: `salon-${n}`,
    name: `Salón ${n}`,
    colonia: 'Centro',
    rating_avg: '4.50',
    premium: false,
    capacity_max: 150,
    price_from: '15000.00',
    price_unit: 'fijo',
    included_items: [],
    bookings_count: 0,
    lat: null,
    lng: null,
    ...datos,
  }
}

const LISTA = [
  salon(1, { price_from: '20000', rating_avg: '4.90', included_items: ['Alberca', 'Sonido'] }),
  salon(2, { price_from: '9500', rating_avg: '3.40', colonia: 'Lindavista', capacity_max: 80 }),
  salon(3, {
    price_from: '14000',
    rating_avg: null,
    colonia: 'Lindavista',
    capacity_max: 300,
    included_items: ['Alberca'],
    bookings_count: 7,
    lat: 21.51,
    lng: -104.89,
  }),
  salon(4, { price_from: null, capacity_max: null, lat: 21.6, lng: -104.8 }),
]
const nombres = (lista: Resultado[]) => lista.map((p) => p.name)

describe('RF-016 · filtros', () => {
  it('viajan en la dirección sin tocar la búsqueda', () => {
    const filtros = {
      precioMin: 10000,
      precioMax: 30000,
      zonas: ['Centro', 'Lindavista'],
      calificacion: 4,
      capacidad: 150,
      incluye: ['Alberca'],
      orden: 'precio_asc' as const,
    }
    const p = conFiltros(new URLSearchParams({ categoria: 'salones', fecha: DIA }), filtros)
    expect(p.get('categoria')).toBe('salones')
    expect(leerFiltros(p)).toEqual(filtros)
    expect(cuantosFiltros(filtros)).toBe(5)
    expect(conFiltros(p, SIN_FILTROS).toString()).toBe(`categoria=salones&fecha=${DIA}`)
  })

  it('ignora lo que no es válido', () => {
    const p = new URLSearchParams('precio_min=-5&calificacion=2&capacidad=abc&orden=raro')
    expect(leerFiltros(p)).toEqual(SIN_FILTROS)
  })

  it('cada filtro deja solo a quien cumple, y se combinan', () => {
    const con = (f: Partial<typeof SIN_FILTROS>) =>
      nombres(aplicarFiltros(LISTA, { ...SIN_FILTROS, ...f }))

    expect(con({})).toEqual(['Salón 1', 'Salón 2', 'Salón 3', 'Salón 4'])
    // Sin precio publicado no entra en un rango de precio.
    expect(con({ precioMin: 10000, precioMax: 20000 })).toEqual(['Salón 1', 'Salón 3'])
    expect(con({ zonas: ['Lindavista'] })).toEqual(['Salón 2', 'Salón 3'])
    // Sin calificación todavía no cuenta como "4 o más".
    expect(con({ calificacion: 4 })).toEqual(['Salón 1', 'Salón 4'])
    expect(con({ calificacion: 3 })).toEqual(['Salón 1', 'Salón 2', 'Salón 4'])
    // Sin capacidad máxima es que no tiene límite.
    expect(con({ capacidad: 150 })).toEqual(['Salón 1', 'Salón 3', 'Salón 4'])
    expect(con({ incluye: ['Alberca'] })).toEqual(['Salón 1', 'Salón 3'])
    expect(con({ incluye: ['Alberca', 'Sonido'] })).toEqual(['Salón 1'])
    expect(con({ zonas: ['Lindavista'], incluye: ['Alberca'], precioMax: 14000 })).toEqual([
      'Salón 3',
    ])
  })

  it('ofrece solo lo que hay ese día', () => {
    expect(opcionesDe(LISTA)).toEqual({
      precio: { minimo: 9500, maximo: 20000, paso: 500 },
      zonas: ['Centro', 'Lindavista'],
      incluye: ['Alberca', 'Sonido'],
      hayCapacidad: true,
    })
  })
})

describe('RF-017 · orden', () => {
  const por = (orden: (typeof SIN_FILTROS)['orden'], posicion?: { lat: number; lng: number }) =>
    nombres(aplicarFiltros(LISTA, { ...SIN_FILTROS, orden }, posicion))

  it('ordena y deja al final a quien no tiene el dato', () => {
    expect(por('precio_asc')).toEqual(['Salón 2', 'Salón 3', 'Salón 1', 'Salón 4'])
    expect(por('precio_desc')).toEqual(['Salón 1', 'Salón 3', 'Salón 2', 'Salón 4'])
    expect(por('calificacion')).toEqual(['Salón 1', 'Salón 4', 'Salón 2', 'Salón 3'])
    expect(por('reservados')[0]).toBe('Salón 3')
  })

  it('"más cercanos" usa la ubicación; sin ella deja el orden de relevancia', () => {
    expect(por('cercanos')).toEqual(['Salón 1', 'Salón 2', 'Salón 3', 'Salón 4'])
    expect(por('cercanos', { lat: 21.6, lng: -104.8 })).toEqual([
      'Salón 4',
      'Salón 3',
      'Salón 1',
      'Salón 2',
    ])
  })
})

describe('RF-016 y RF-017 · en la pantalla de resultados', () => {
  function abrir(ruta: string) {
    const consulta: Record<string, unknown> = {
      then: (listo: (r: unknown) => unknown) => listo({ data: [], error: null }),
    }
    for (const metodo of ['select', 'eq', 'in', 'order']) consulta[metodo] = () => consulta
    const rpc = vi.fn((nombre: string) =>
      Promise.resolve({
        data:
          nombre === 'search_services'
            ? LISTA
            : [-2, -1, 0, 1, 2].map((n) => ({ day: sumarDias(DIA, n), free_count: 4 })),
        error: null,
      }),
    )
    const client = {
      rpc,
      from: vi.fn(() => consulta),
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      },
    } as unknown as SupabaseClient
    const router = createMemoryRouter(routes, { initialEntries: [ruta] })
    render(
      <AuthProvider client={client}>
        <RouterProvider router={router} />
      </AuthProvider>,
    )
    return { router, rpc }
  }
  const tarjetas = () =>
    screen
      .getAllByRole('article')
      .map((a) => within(a).getByRole('heading', { level: 3 }).textContent)

  it('filtrar por zona cambia la lista, el contador y la dirección, sin volver a buscar', async () => {
    const { router, rpc } = abrir(`/buscar?categoria=salones&fecha=${DIA}`)
    await screen.findByRole('link', { name: 'Salón 1' })
    expect(screen.getByText('4 resultados')).toBeInTheDocument()
    const llamadas = rpc.mock.calls.length

    await userEvent.click(screen.getByRole('button', { name: 'Zona' }))
    const cuadro = screen.getByRole('dialog', { name: 'Zona' })
    await userEvent.click(within(cuadro).getByRole('checkbox', { name: 'Lindavista' }))
    await userEvent.click(within(cuadro).getByRole('button', { name: 'Mostrar 2 resultados' }))

    expect(tarjetas()).toEqual(['Salón 2', 'Salón 3'])
    expect(screen.getByText('2 resultados')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.search).toContain('zona=Lindavista')
    expect(rpc.mock.calls.length).toBe(llamadas)

    await userEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))
    expect(tarjetas()).toHaveLength(4)
  })

  it('ordenar por precio se aplica al elegirlo', async () => {
    const { router } = abrir(`/buscar?categoria=salones&fecha=${DIA}`)
    await screen.findByRole('link', { name: 'Salón 1' })

    await userEvent.click(screen.getByRole('button', { name: /Ordenar: Relevancia/ }))
    await userEvent.click(screen.getByRole('radio', { name: 'Precio: menor a mayor' }))

    expect(tarjetas()).toEqual(['Salón 2', 'Salón 3', 'Salón 1', 'Salón 4'])
    expect(router.state.location.search).toContain('orden=precio_asc')
    expect(screen.getByRole('button', { name: /Ordenar: Precio: menor a mayor/ })).toBeVisible()
  })

  it('lee los filtros de la dirección y avisa si no queda nada', async () => {
    abrir(`/buscar?categoria=salones&fecha=${DIA}&incluye=Alberca&calificacion=4`)
    await screen.findByRole('link', { name: 'Salón 1' })
    expect(tarjetas()).toEqual(['Salón 1'])
    expect(screen.getByRole('button', { name: '4+ estrellas' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Alberca' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sonido' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar 1 resultado' }))
    await userEvent.click(screen.getByRole('button', { name: /Capacidad/ }))
    await userEvent.click(screen.getByRole('radio', { name: '300 personas o más' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar 0 resultados' }))

    expect(screen.getByRole('heading', { name: 'Ningún resultado con esos filtros' })).toBeVisible()
    expect(screen.getByText(/Hay 4 libres ese día/)).toBeInTheDocument()
  })

  it('las fechas cercanas conservan los filtros', async () => {
    abrir(`/buscar?categoria=salones&fecha=${DIA}&capacidad=150`)
    await screen.findByRole('link', { name: 'Salón 1' })
    const fechas = screen.getByRole('navigation', { name: 'Fechas cercanas' })
    expect(within(fechas).getAllByRole('link')[0].getAttribute('href')).toContain('capacidad=150')
  })
})
