import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { sumarDias } from './busqueda'
import {
  guardarReciente,
  leerRecientes,
  resaltar,
  type Hallazgo,
  type NegocioHallado,
} from './texto'

const DIA = '2031-03-10'

function hallazgo(n: number, datos: Partial<Hallazgo>): Hallazgo {
  return {
    service_id: `s${n}`,
    business: `Marca ${n}`,
    provider_id: String(n),
    slug: `negocio-${n}`,
    name: `Negocio ${n}`,
    colonia: 'Centro',
    category_slug: 'salones',
    category_name: 'Salones',
    capacity_max: 250,
    price_from: '18000.00',
    price_unit: 'fijo',
    rating_avg: null,
    premium: false,
    photo: null,
    is_free: null,
    total: 3,
    ...datos,
  }
}

const HALLAZGOS = [
  hallazgo(1, { name: 'Salón Las Jacarandas', colonia: 'Las Jacarandas', is_free: true }),
  hallazgo(2, { name: 'Hacienda Jacaranda Real', is_free: false }),
  hallazgo(3, {
    name: 'Banquetes Jacal',
    category_slug: 'catering',
    category_name: 'Catering',
    capacity_max: null,
    price_from: '190',
    price_unit: 'persona',
  }),
]

const NEGOCIO: NegocioHallado = {
  slug: 'marca-jaca',
  name: 'Jacarandas Eventos',
  municipality: 'Tepic',
  state: 'Nayarit',
  services: 3,
  logo: null,
  rating_avg: null,
}

let rpc: ReturnType<typeof vi.fn>
let negocios: { data: NegocioHallado[] | null; error: unknown }

function abrir(ruta: string) {
  const consulta: Record<string, unknown> = {
    then: (listo: (r: unknown) => unknown) => listo({ data: [], error: null }),
  }
  for (const metodo of ['select', 'eq', 'in', 'order']) consulta[metodo] = () => consulta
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
  return router
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  negocios = { data: [], error: null }
  rpc = vi.fn((nombre: string, args: { p_query?: string }) => {
    if (nombre === 'search_businesses') return Promise.resolve(negocios)
    return Promise.resolve({
      data:
        nombre === 'search_services_text'
          ? args.p_query === 'nada'
            ? []
            : HALLAZGOS
          : nombre === 'search_services'
            ? []
            : [-2, -1, 0, 1, 2].map((n) => ({ day: sumarDias(DIA, n), free_count: 0 })),
      error: null,
    })
  })
})

describe('RF-015 · piezas', () => {
  it('resalta lo buscado sin fijarse en acentos ni mayúsculas', () => {
    expect(resaltar('Salón Las Jacarandas', 'JACA')).toEqual([
      { texto: 'Salón Las ', fuerte: false },
      { texto: 'Jaca', fuerte: true },
      { texto: 'randas', fuerte: false },
    ])
    expect(resaltar('Salón Uno', 'salon')[0]).toEqual({ texto: 'Salón', fuerte: true })
    expect(resaltar('Otro', 'jaca')).toEqual([{ texto: 'Otro', fuerte: false }])
  })

  it('guarda las 5 búsquedas más recientes, sin repetir', () => {
    for (const texto of ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', '  DOS ', 'x']) {
      guardarReciente(texto)
    }
    expect(leerRecientes()).toEqual(['DOS', 'seis', 'cinco', 'cuatro', 'tres'])
  })
})

describe('RF-015 · buscador de la lupa', () => {
  async function abrirPanel(ruta = '/') {
    const router = abrir(ruta)
    // El encabezado cambia al saber que no hay sesión: se espera a que termine.
    await screen.findAllByRole('link', { name: 'Iniciar sesión' })
    await userEvent.click(screen.getAllByRole('link', { name: 'Buscar' })[0])
    return { router, panel: screen.getByRole('dialog', { name: 'Buscar un local o servicio' }) }
  }

  it('al abrir enseña las búsquedas populares y las recientes', async () => {
    guardarReciente('jardín con alberca')
    const { panel } = await abrirPanel()

    expect(within(panel).getByRole('searchbox')).toHaveFocus()
    expect(within(panel).getByRole('link', { name: 'Catering' })).toHaveAttribute(
      'href',
      expect.stringContaining('/buscar?categoria=catering&fecha='),
    )
    expect(within(panel).getByRole('link', { name: 'jardín con alberca' })).toHaveAttribute(
      'href',
      '/buscar?q=jard%C3%ADn+con+alberca',
    )
    expect(rpc).not.toHaveBeenCalledWith('search_services_text', expect.anything())
  })

  it('sugiere mientras se escribe, agrupado por categoría, y dice quién está libre', async () => {
    const { panel } = await abrirPanel(`/buscar?categoria=salones&fecha=${DIA}&invitados=100`)
    await userEvent.type(within(panel).getByRole('searchbox'), 'j')
    expect(rpc).not.toHaveBeenCalledWith('search_services_text', expect.anything())

    await userEvent.type(within(panel).getByRole('searchbox'), 'aca')
    const libre = await within(panel).findByRole('link', { name: /Salón Las Jacarandas/ })
    expect(rpc).toHaveBeenCalledWith('search_services_text', {
      p_query: 'jaca',
      p_date: DIA,
      p_limit: 6,
    })
    // Lleva a la ficha con la fecha que se venía buscando.
    expect(libre).toHaveAttribute(
      'href',
      `/negocio/negocio-1?categoria=salones&fecha=${DIA}&invitados=100&servicio=s1`,
    )
    expect(libre).toHaveTextContent('Hasta 250 invitados · Desde $18,000')
    expect(libre).toHaveTextContent('Libre 10/03')
    expect(
      within(panel).getByRole('link', { name: /Hacienda Jacaranda Real/ }),
    ).not.toHaveTextContent('Libre')
    expect(within(panel).getByRole('link', { name: /Banquetes Jacal/ })).toHaveTextContent(
      'Desde $190 por persona',
    )
    expect(within(panel).getByRole('heading', { name: 'Salones' })).toBeInTheDocument()
    expect(within(panel).getByRole('heading', { name: 'Catering' })).toBeInTheDocument()
    // La colonia que coincide se ofrece como zona, ya con el filtro puesto.
    expect(within(panel).getByRole('link', { name: /Zona Las Jacarandas/ })).toHaveAttribute(
      'href',
      expect.stringContaining('zona=Las+Jacarandas'),
    )
  })

  it('con Intro va a todos los resultados y recuerda la búsqueda', async () => {
    const { router, panel } = await abrirPanel()
    await userEvent.type(within(panel).getByRole('searchbox'), 'jaca{Enter}')

    expect(router.state.location.search).toBe('?q=jaca')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Resultados para “jaca”' }),
    ).toBeVisible()
    expect(screen.getByText('3 resultados')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(3)
    expect(rpc).toHaveBeenCalledWith('search_services_text', {
      p_query: 'jaca',
      p_date: null,
      p_limit: 60,
    })
    expect(leerRecientes()).toEqual(['jaca'])
  })

  it('avisa cuando no hay nada, y se cierra con Escape', async () => {
    const { panel } = await abrirPanel()
    await userEvent.type(within(panel).getByRole('searchbox'), 'nada')
    expect(await within(panel).findByText(/No encontramos nada con “nada”/)).toBeVisible()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('los negocios salen aparte, arriba de los servicios, y llevan a su perfil con la fecha', async () => {
    negocios = { data: [NEGOCIO], error: null }
    const { panel } = await abrirPanel(`/buscar?categoria=salones&fecha=${DIA}&invitados=100`)
    await userEvent.type(within(panel).getByRole('searchbox'), 'jaca')
    const enlace = await within(panel).findByRole('link', { name: /Jacarandas Eventos/ })
    expect(enlace).toHaveTextContent('3 servicios · Tepic')
    expect(enlace).toHaveAttribute('href', `/negocio/marca-jaca?fecha=${DIA}&invitados=100`)
    const titulos = within(panel)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(titulos[0]).toBe('Negocios')
    expect(rpc).toHaveBeenCalledWith('search_businesses', { p_query: 'jaca', p_limit: 3 })
  })
})

describe('RF-127 · negocios en el buscador', () => {
  it('también en la página de resultados', async () => {
    negocios = { data: [{ ...NEGOCIO, services: 1 }], error: null }
    abrir('/buscar?q=jaca')
    expect(await screen.findByRole('link', { name: /Jacarandas Eventos/ })).toHaveTextContent(
      '1 servicio · Tepic',
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Servicios' })).toBeVisible()
    expect(screen.getAllByRole('article')).toHaveLength(3)
  })

  it('si los negocios fallan, los servicios salen igual', async () => {
    negocios = { data: null, error: { message: 'no existe' } }
    abrir('/buscar?q=jaca')
    expect(await screen.findAllByRole('article')).toHaveLength(3)
    expect(screen.queryByRole('heading', { name: 'Negocios' })).not.toBeInTheDocument()
  })
})

describe('RF-015 · página de resultados por texto', () => {
  it('sin coincidencias lo dice claro', async () => {
    abrir('/buscar?q=nada')
    expect(
      await screen.findByRole('heading', { name: 'No encontramos nada con “nada”' }),
    ).toBeVisible()
  })

  it('con menos de 2 letras no busca', async () => {
    abrir('/buscar?q=a')
    expect(await screen.findByText('Escribe al menos 2 letras para buscar.')).toBeVisible()
    expect(rpc).not.toHaveBeenCalledWith('search_services_text', expect.anything())
  })
})
