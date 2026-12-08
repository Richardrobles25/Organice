import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import type { Favorito } from './api'

const DIA = '2031-03-10'
const USUARIO = 'usuario-1'

function favorito(n: number, datos: Partial<Favorito> = {}): Favorito {
  return {
    provider_id: `p${n}`,
    slug: `negocio-${n}`,
    name: `Negocio ${n}`,
    colonia: 'Centro',
    category_slug: 'salones',
    category_name: 'Salones',
    capacity_max: 200,
    price_from: '15000',
    price_unit: 'fijo',
    rating_avg: null,
    premium: false,
    photo: null,
    is_free: null,
    saved_at: '2031-01-01T00:00:00Z',
    ...datos,
  }
}

const SALON = {
  provider_id: 'p1',
  slug: 'negocio-1',
  name: 'Negocio 1',
  colonia: 'Centro',
  rating_avg: null,
  premium: false,
  capacity_max: 200,
  price_from: '15000',
  price_unit: 'fijo',
}

let guardados: string[]
let lista: Favorito[]
let rpc: ReturnType<typeof vi.fn>
let escrituras: string[]
let fallaAlGuardar: boolean

/** Cliente de mentira: recuerda qué se guarda y se quita en `favorites`. */
function abrir(ruta: string, conSesion = true) {
  const from = vi.fn((tabla: string) => {
    let quitar = false
    const consulta: Record<string, unknown> = {
      then: (listo: (r: unknown) => unknown) =>
        listo(
          tabla === 'favorites'
            ? { data: guardados.map((provider_id) => ({ provider_id })), error: null }
            : { data: [], error: null },
        ),
      upsert: (fila: { provider_id: string }) => {
        escrituras.push(`guardar ${fila.provider_id}`)
        if (fallaAlGuardar) return Promise.resolve({ error: new Error('sin red') })
        guardados.push(fila.provider_id)
        return Promise.resolve({ error: null })
      },
      delete: () => {
        quitar = true
        return consulta
      },
    }
    for (const metodo of ['select', 'in', 'order']) consulta[metodo] = () => consulta
    consulta.eq = (columna: string, valor: string) => {
      if (quitar && columna === 'provider_id') {
        escrituras.push(`quitar ${valor}`)
        guardados = guardados.filter((id) => id !== valor)
      }
      return consulta
    }
    return consulta
  })
  const sesion = conSesion
    ? { user: { id: USUARIO, email: 'ana@ejemplo.test', user_metadata: {} } }
    : null
  const client = {
    rpc,
    from,
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: sesion } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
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
  sessionStorage.clear()
  guardados = []
  escrituras = []
  fallaAlGuardar = false
  lista = [favorito(1), favorito(2, { category_slug: 'catering', category_name: 'Catering' })]
  rpc = vi.fn((nombre: string) =>
    Promise.resolve({
      data:
        nombre === 'search_providers'
          ? [SALON]
          : nombre === 'my_favorites' || nombre === 'shared_favorites'
            ? lista
            : nombre === 'share_favorites'
              ? 'codigo-de-prueba-0123456789abcdef'
              : nombre === 'search_nearby_dates'
                ? []
                : [],
      error: null,
    }),
  )
})

const RESULTADOS = `/buscar?categoria=salones&fecha=${DIA}`
const corazon = () => screen.findByRole('button', { name: 'Guardar Negocio 1 en favoritos' })

describe('RF-026 · el corazón de las tarjetas', () => {
  it('sin sesión invita a entrar y no guarda nada', async () => {
    abrir(RESULTADOS, false)
    await userEvent.click(await corazon())

    const ventana = screen.getByRole('dialog', { name: 'Inicia sesión para guardar tus favoritos' })
    expect(within(ventana).getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      `/iniciar-sesion?desde=${encodeURIComponent(RESULTADOS)}`,
    )
    expect(escrituras).toEqual([])

    await userEvent.click(within(ventana).getByRole('button', { name: 'Continuar sin cuenta' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await corazon()).toHaveAttribute('aria-pressed', 'false')
  })

  it('con sesión guarda, avisa y deja deshacer', async () => {
    abrir(RESULTADOS)
    await userEvent.click(await corazon())

    expect(await corazon()).toHaveAttribute('aria-pressed', 'true')
    expect(escrituras).toEqual(['guardar p1'])
    expect(screen.getByText('Guardado en Favoritos')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Ver favoritos' })).toHaveAttribute(
      'href',
      '/favoritos',
    )

    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await corazon()).toHaveAttribute('aria-pressed', 'false')
    expect(escrituras).toEqual(['guardar p1', 'quitar p1'])
    expect(screen.queryByText('Guardado en Favoritos')).not.toBeInTheDocument()
  })

  it('lo que ya estaba guardado sale marcado', async () => {
    guardados = ['p1']
    abrir(RESULTADOS)
    await waitFor(async () => expect(await corazon()).toHaveAttribute('aria-pressed', 'true'))
  })

  it('si la base falla, el corazón regresa y se avisa', async () => {
    fallaAlGuardar = true
    abrir(RESULTADOS)
    await userEvent.click(await corazon())

    expect(await screen.findByText('No se pudo guardar')).toBeVisible()
    expect(await corazon()).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('RF-026 · página de favoritos', () => {
  it('sin sesión pide entrar', async () => {
    abrir('/favoritos', false)
    expect(
      await screen.findByRole('heading', { name: 'Inicia sesión para ver tus favoritos' }),
    ).toBeVisible()
    expect(rpc).not.toHaveBeenCalledWith('my_favorites', expect.anything())
  })

  it('enseña lo guardado, con pestañas por categoría, y quitar lo saca de la lista', async () => {
    guardados = ['p1', 'p2']
    abrir('/favoritos')

    expect(await screen.findByRole('link', { name: 'Negocio 1' })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('my_favorites', { p_date: null })
    expect(screen.getAllByRole('article')).toHaveLength(2)

    await userEvent.click(screen.getByRole('button', { name: /Catering 1/ }))
    expect(screen.getAllByRole('article')).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: /Todos 2/ }))

    await userEvent.click(screen.getByRole('button', { name: 'Guardar Negocio 2 en favoritos' }))
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(escrituras).toEqual(['quitar p2'])
  })

  it('con una fecha buscada resalta quién está libre ese día', async () => {
    sessionStorage.setItem('organice:busqueda', `categoria=salones&fecha=${DIA}`)
    guardados = ['p1', 'p2']
    lista = [favorito(1, { is_free: true }), favorito(2, { is_free: false })]
    abrir('/favoritos')

    expect(await screen.findByText('Libre el 10/03')).toBeVisible()
    expect(screen.getByText('Ocupado el 10/03')).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('my_favorites', { p_date: DIA })

    await userEvent.click(screen.getByRole('switch', { name: /Resaltar los libres/ }))
    expect(screen.queryByText('Libre el 10/03')).not.toBeInTheDocument()
  })

  it('vacía invita a explorar', async () => {
    lista = []
    abrir('/favoritos')
    expect(await screen.findByRole('heading', { name: 'Todavía no guardas nada' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Compartir lista' })).not.toBeInTheDocument()
  })

  it('compartir copia el enlace de la lista', async () => {
    guardados = ['p1', 'p2']
    const escribir = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', {
      ...navigator,
      share: undefined,
      clipboard: { writeText: escribir },
    })
    abrir('/favoritos')

    await userEvent.click(await screen.findByRole('button', { name: 'Compartir lista' }))
    expect(await screen.findByText('Enlace copiado')).toBeVisible()
    expect(escribir).toHaveBeenCalledWith(
      `${location.origin}/favoritos/compartidos/codigo-de-prueba-0123456789abcdef`,
    )
    vi.unstubAllGlobals()
  })
})

describe('RF-026 · lista compartida', () => {
  it('se ve sin cuenta, con el nombre de quien comparte', async () => {
    lista = [favorito(1, { owner_name: 'Ana' })]
    abrir('/favoritos/compartidos/codigo-de-prueba-0123456789abcdef', false)

    expect(await screen.findByRole('heading', { name: 'Favoritos de Ana' })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('shared_favorites', {
      p_token: 'codigo-de-prueba-0123456789abcdef',
      p_date: null,
    })
    expect(screen.getByRole('link', { name: 'Negocio 1' })).toHaveAttribute(
      'href',
      '/negocio/negocio-1?categoria=salones',
    )
  })

  it('un enlace que ya no sirve lo dice', async () => {
    lista = []
    abrir('/favoritos/compartidos/otro', false)
    expect(
      await screen.findByRole('heading', { name: 'Esta lista está vacía o el enlace ya no sirve' }),
    ).toBeVisible()
  })
})
