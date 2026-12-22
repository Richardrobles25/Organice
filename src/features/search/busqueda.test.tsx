import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { todayIn } from '@/shared/lib/formato'
import { aDireccion, leerBusqueda, sumarDias, ultimaBusqueda } from './busqueda'
import { diaDeInicio } from './dia'

const DIA = '2031-03-10'
const salon = {
  service_id: 's1',
  business: 'Eventos Uno',
  provider_id: '1',
  slug: 'salon-uno',
  name: 'Salón Uno',
  colonia: 'Centro',
  rating_avg: '4.80',
  premium: true,
  capacity_max: 250,
  price_from: '18000.00',
  price_unit: 'fijo',
}

let rpc: ReturnType<typeof vi.fn>
let fotos: { provider_id: string; url: string }[]
let filtros: unknown[][]

/** La consulta de fotos: encadena filtros y al esperarla devuelve `fotos`. */
function consultaFotos() {
  const consulta: Record<string, unknown> = {
    then: (listo: (r: unknown) => unknown) => listo({ data: fotos, error: null }),
  }
  for (const metodo of ['select', 'eq', 'in', 'order']) {
    consulta[metodo] = (...args: unknown[]) => {
      if (metodo === 'eq') filtros.push(args)
      return consulta
    }
  }
  return consulta
}

function responder(proveedores: unknown[]) {
  rpc.mockImplementation((nombre: string) => {
    if (nombre === 'category_overview') {
      return Promise.resolve({
        data: [
          {
            slug: 'salones',
            name: 'Salones',
            free_count: proveedores.length,
            price_from: '14000',
            price_unit: 'fijo',
          },
          {
            slug: 'espectaculos',
            name: 'Espectáculos',
            free_count: 2,
            price_from: '3500',
            price_unit: 'fijo',
          },
        ],
        error: null,
      })
    }
    return Promise.resolve({
      data:
        nombre === 'search_services'
          ? proveedores
          : [-2, -1, 0, 1, 2].map((n) => ({
              day: sumarDias(DIA, n),
              free_count: n === 0 ? proveedores.length : 3,
            })),
      error: null,
    })
  })
}

function abrir(ruta: string) {
  const client = {
    rpc,
    from: vi.fn(consultaFotos),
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
  rpc = vi.fn()
  fotos = []
  filtros = []
  sessionStorage.clear()
})

describe('la búsqueda en la dirección', () => {
  it('descarta fechas pasadas o inexistentes e invitados fuera de rango', () => {
    for (const fecha of ['2020-01-01', '2031-02-30', 'mañana']) {
      expect(leerBusqueda(new URLSearchParams({ fecha })).fecha).toBe('')
    }
    for (const invitados of ['0', '-3', '2.5', '999999']) {
      expect(leerBusqueda(new URLSearchParams({ invitados })).invitados).toBeNull()
    }
    expect(leerBusqueda(new URLSearchParams({ categoria: 'otra' })).categoria).toBe('salones')
    expect(leerBusqueda(new URLSearchParams({ fecha: todayIn() })).fecha).toBe(todayIn())
  })

  it('ida y vuelta', () => {
    const b = { categoria: 'catering' as const, fecha: DIA, invitados: 120 }
    expect(leerBusqueda(new URLSearchParams(aDireccion(b).split('?')[1]))).toEqual(b)
  })
})

describe('RF-013 · resultados', () => {
  it('pide a la base solo lo libre ese día y muestra las tarjetas', async () => {
    responder([salon])
    abrir(`/buscar?categoria=salones&fecha=${DIA}&invitados=150`)

    expect(await screen.findByRole('link', { name: 'Salón Uno' })).toHaveAttribute(
      'href',
      `/negocio/salon-uno?categoria=salones&fecha=${DIA}&invitados=150&servicio=s1`,
    )
    expect(rpc).toHaveBeenCalledWith('search_services', {
      p_date: DIA,
      p_guests: 150,
      p_category: 'salones',
    })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Salones libres el 10 de marzo',
    )
    expect(screen.getByText('1 resultado')).toBeInTheDocument()
    expect(screen.getByText('Hasta 250 invitados · Centro')).toBeInTheDocument()
    expect(screen.getByText('$18,000')).toBeInTheDocument()
    // La búsqueda queda guardada para volver a ella.
    expect(ultimaBusqueda()).toEqual({ categoria: 'salones', fecha: DIA, invitados: 150 })
  })

  it('un negocio con dos salones sale dos veces, cada uno con su nombre y su foto', async () => {
    responder([
      { ...salon, photo: 'https://fotos.test/uno.jpg' },
      { ...salon, service_id: 's2', name: 'Terraza Uno', photo: null },
    ])
    abrir(`/buscar?categoria=salones&fecha=${DIA}&invitados=150`)
    const tarjeta = (await screen.findByRole('link', { name: 'Salón Uno' })).closest('article')!
    expect(tarjeta.querySelector('img')).toHaveAttribute('src', 'https://fotos.test/uno.jpg')
    expect(screen.getByRole('link', { name: 'Terraza Uno' })).toHaveAttribute(
      'href',
      expect.stringContaining('servicio=s2'),
    )
    expect(screen.getAllByText('De Eventos Uno')).toHaveLength(2)
  })

  it('sin disponibilidad ofrece las fechas cercanas', async () => {
    responder([])
    const router = abrir(`/buscar?categoria=salones&fecha=${DIA}&invitados=150`)

    expect(await screen.findByText(/hay opciones cerca/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: '11/03/2031, 3 libres' }))
    expect(router.state.location.search).toContain('fecha=2031-03-11')
  })

  it('avisa si falla y deja reintentar', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'sin red' } })
    abrir(`/buscar?categoria=salones&fecha=${DIA}&invitados=150`)
    expect(await screen.findByText('No pudimos buscar')).toBeInTheDocument()
    responder([salon])
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('link', { name: 'Salón Uno' })).toBeInTheDocument()
  })

  it('sin fecha no consulta nada', () => {
    abrir('/buscar')
    expect(screen.getByText(/Elige la fecha y el número de invitados/)).toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('Inicio', () => {
  it('sin sesión enseña la portada, las 7 categorías y el acceso', async () => {
    responder([salon])
    abrir('/')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('libre en tu fecha')
    expect(await screen.findByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/iniciar-sesion',
    )
    expect(screen.getByRole('link', { name: 'Registrarse' })).toHaveAttribute('href', '/registro')
    const categorias = within(screen.getByRole('navigation', { name: 'Categorías' }))
    for (const nombre of [
      'Salones',
      'Catering',
      'Espectáculos',
      'Mobiliario',
      'Decoración',
      'Fotografía',
      'Pastelería',
    ]) {
      expect(categorias.getByRole('button', { name: new RegExp(`^${nombre}`) })).toBeInTheDocument()
    }
    // El proveedor de ejemplo sale en la fila de libres y en "desde" de los servicios sueltos.
    expect((await screen.findAllByRole('link', { name: 'Salón Uno' }))[0]).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /DJ y sonido.*desde \$3,500/ })).toHaveAttribute(
      'href',
      '/buscar?categoria=espectaculos',
    )
  })

  it('elegir una categoría cambia la fila de proveedores libres', async () => {
    responder([salon])
    abrir('/')
    await screen.findAllByRole('link', { name: 'Salón Uno' })
    // Las filas del inicio son siempre las de mañana.
    expect(rpc).toHaveBeenCalledWith(
      'search_services',
      expect.objectContaining({ p_date: diaDeInicio() }),
    )
    expect(rpc).toHaveBeenCalledWith('category_overview', { p_date: diaDeInicio() })
    await userEvent.click(screen.getByRole('button', { name: /^Catering/ }))
    expect(rpc).toHaveBeenCalledWith(
      'search_services',
      expect.objectContaining({ p_category: 'catering', p_guests: null }),
    )
    expect(
      await screen.findByRole('heading', { name: /Catering libre mañana/ }),
    ).toBeInTheDocument()
  })

  it('con sesión, el menú de cuenta deja cerrar la sesión', async () => {
    responder([])
    const signOut = vi.fn().mockResolvedValue({ error: null })
    const client = {
      rpc,
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: {
            session: {
              user: { email: 'ana@ejemplo.test', user_metadata: { full_name: 'Ana Ramírez' } },
            },
          },
        }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        signOut,
      },
    } as unknown as SupabaseClient
    const router = createMemoryRouter(routes, { initialEntries: ['/'] })
    render(
      <AuthProvider client={client}>
        <RouterProvider router={router} />
      </AuthProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Mi cuenta' }))
    expect(screen.getByText('Ana Ramírez')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }))
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
})

describe('RF-013 · buscador del inicio', () => {
  it('pide la fecha y los invitados, y lleva a los resultados', async () => {
    responder([salon])
    const router = abrir('/')
    const buscar = screen.getByRole('button', { name: 'Buscar' })

    await userEvent.click(buscar)
    expect(screen.getByRole('alert')).toHaveTextContent('Elige la fecha')

    await userEvent.click(screen.getByRole('button', { name: /¿Cuándo/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    const dia = screen
      .getAllByRole('button', { name: /^15 de / })
      .find((b) => !b.hasAttribute('disabled'))!
    await userEvent.click(dia)
    // Se muestra como DD/MM/AAAA.
    expect(screen.getByRole('button', { name: /¿Cuándo/ })).toHaveTextContent(/^15\/\d{2}\/\d{4}$/)

    await userEvent.click(buscar)
    expect(screen.getByRole('alert')).toHaveTextContent('cuántos invitados')

    await userEvent.type(screen.getByRole('spinbutton'), '80')
    await userEvent.click(buscar)
    expect(router.state.location.pathname).toBe('/buscar')
    expect(router.state.location.search).toMatch(
      /categoria=salones&fecha=\d{4}-\d{2}-15&invitados=80/,
    )
  })
})

describe('RF-014 · Ver todas', () => {
  it('lista las 7 categorías con sus libres de mañana y lleva a sus resultados', async () => {
    responder([salon])
    const router = abrir('/categorias')

    const salones = await screen.findByRole('link', { name: /Salones.*1 libre el/ })
    expect(rpc).toHaveBeenCalledWith('category_overview', { p_date: diaDeInicio() })
    expect(within(screen.getByRole('main')).getAllByRole('listitem')).toHaveLength(7)
    await userEvent.click(salones)
    expect(router.state.location.search).toBe(`?categoria=salones&fecha=${diaDeInicio()}`)
    expect(await screen.findByRole('link', { name: 'Salón Uno' })).toBeInTheDocument()
  })

  it('usa la fecha que se venía buscando', async () => {
    sessionStorage.setItem('organice:busqueda', `categoria=salones&fecha=${DIA}`)
    responder([salon])
    abrir('/categorias')
    expect(await screen.findByRole('link', { name: /Salones.*libre el 10\/03/ })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('category_overview', { p_date: DIA })
  })

  it('filtra las categorías al escribir, sin importar acentos', async () => {
    responder([])
    abrir('/categorias')
    const campo = screen.getByRole('searchbox', { name: 'Buscar una categoría' })
    await userEvent.type(campo, 'musica')
    expect(screen.getByRole('link', { name: /Espectáculos/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Salones/ })).not.toBeInTheDocument()
    await userEvent.clear(campo)
    await userEvent.type(campo, 'xyz')
    expect(screen.getByText(/Ninguna categoría coincide/)).toBeInTheDocument()
  })
})
