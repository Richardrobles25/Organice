import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { cargarGaleria, fotosDe, type Perfil } from './api'
import { aPerfil } from './enlace'

const DIA = '2031-03-10'
const base: Perfil = {
  id: 'p1',
  slug: 'dona-chuy',
  nombre: 'Banquetes Doña Chuy',
  descripcion: 'Comida casera para toda la fiesta.',
  historia: 'Empezamos en la cocina de la casa.',
  anio: 2014,
  municipio: 'Tepic',
  estado: 'Nayarit',
  cobertura_km: 30,
  premium: false,
  calificacion: null,
  mio: false,
  publico: true,
  logo: null,
  portada: null,
  servicios: [
    {
      id: 's1',
      nombre: 'Paquete básico',
      categoria: 'catering',
      categoria_nombre: 'Catering',
      capacidad: 300,
      desde: '120.00',
      unidad: 'persona',
      foto: 'https://fotos.test/plato.jpg',
      libre: null,
    },
    {
      id: 's2',
      nombre: 'Paquete completo',
      categoria: 'catering',
      categoria_nombre: 'Catering',
      capacidad: null,
      desde: null,
      unidad: null,
      foto: null,
      libre: null,
    },
  ],
  total_resenas: 0,
  resenas: [],
}

const RESENAS = {
  total: 1,
  promedio: 5,
  estrellas: [1, 0, 0, 0, 0],
  con_fotos: 0,
  temas: { puntualidad: 5, calidad: 5, atencion: 5, precio: 5 },
  resenas: [
    {
      id: 'r1',
      estrellas: 5,
      comentario: 'Todo llegó caliente y a tiempo.',
      fotos: [],
      respuesta: 'Gracias por la confianza.',
      publicada: '2026-12-01T18:00:00Z',
      autor: 'Andrea M.',
      servicio: 'Paquete completo',
      evento: 'boda',
      fecha: '2026-11-20T18:00:00Z',
      mia: false,
      reportada: false,
    },
  ],
}

function abrir(ruta: string, perfil: Partial<Perfil> | null, error: unknown = null) {
  const rpc = vi.fn((nombre: string, args: { p_date?: string | null }) =>
    Promise.resolve(
      nombre === 'resenas_negocio'
        ? { data: perfil?.total_resenas ? RESENAS : null, error: null }
        : nombre !== 'provider_profile'
          ? { data: [], error: null }
          : {
              data: perfil && {
                ...base,
                ...perfil,
                servicios: (perfil.servicios ?? base.servicios).map((x, i) => ({
                  ...x,
                  libre: args.p_date ? i === 0 : null,
                })),
              },
              error,
            },
    ),
  )
  const consulta: Record<string, unknown> = {
    then: (listo: (r: unknown) => unknown) => listo({ data: [], error: null }),
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
  }
  for (const m of ['select', 'eq', 'in', 'order']) consulta[m] = () => consulta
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
  return { rpc, router }
}

afterEach(() => vi.unstubAllGlobals())

describe('Perfil del negocio (RF-127)', () => {
  it('arma la dirección con lo que se buscaba', () => {
    expect(aPerfil('uno')).toBe('/negocio/uno')
    expect(aPerfil('uno', { fecha: DIA, invitados: 80, evento: 'e1' })).toBe(
      `/negocio/uno?fecha=${DIA}&invitados=80&evento=e1`,
    )
  })

  it('enseña quién es y sus servicios, y dice que es nuevo en vez de cero reseñas', async () => {
    abrir('/negocio/dona-chuy', {})
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(base.nombre)
    expect(screen.getByText('Catering · Tepic, Nayarit')).toBeVisible()
    expect(screen.getByText('Negocio verificado')).toBeVisible()
    expect(screen.getByText('Desde 2014')).toBeVisible()
    expect(screen.getByText('Nuevo en ORGANICE')).toBeVisible()
    expect(screen.getByText('BD')).toBeInTheDocument()
    expect(screen.getByText('Va a eventos hasta a 30 km de su zona.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Paquete básico' })).toHaveAttribute(
      'href',
      '/negocio/dona-chuy?categoria=catering&servicio=s1',
    )
    expect(screen.queryByText(/ese día/)).not.toBeInTheDocument()
  })

  it('con la fecha que se buscaba dice cuáles están libres y la lleva a cada servicio', async () => {
    const { rpc, router } = abrir(`/negocio/dona-chuy?fecha=${DIA}&invitados=80&evento=e1`, {})
    expect(await screen.findByText('Libre ese día')).toBeVisible()
    expect(screen.getByText('Ocupado ese día')).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('provider_profile', {
      p_slug: 'dona-chuy',
      p_date: DIA,
      p_guests: 80,
    })
    expect(screen.getByRole('link', { name: 'Paquete básico' })).toHaveAttribute(
      'href',
      `/negocio/dona-chuy?categoria=catering&fecha=${DIA}&invitados=80&servicio=s1&evento=e1`,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Quitar fecha' }))
    expect(await screen.findByText('¿Ya tienes fecha?')).toBeVisible()
    expect(router.state.location.search).toBe('?invitados=80&evento=e1')
  })

  it('arriba van la portada y las fotos que no salen ya junto a cada servicio', () => {
    const foto = (id: string, url: string) => ({ id, url, seccion: 'Paquete básico' })
    const plato = foto('f1', 'https://fotos.test/plato.jpg')
    const mesa = foto('f2', 'https://fotos.test/mesa.jpg')
    // Con una sola foto, que ya sale en su servicio, no se repite arriba.
    expect(fotosDe(base, { fotos: [plato], textos: {} }).arriba).toEqual([])
    expect(fotosDe(base, { fotos: [plato, mesa], textos: {} })).toEqual({
      arriba: [mesa],
      todas: [plato, mesa],
    })
    const conPortada = { ...base, portada: { url: mesa.url, pendiente: false } }
    const { arriba, todas } = fotosDe(conPortada, { fotos: [plato, mesa], textos: {} })
    expect(arriba.map((f) => f.url)).toEqual([mesa.url])
    expect(todas.map((f) => f.url)).toEqual([mesa.url, plato.url])
  })

  it('si las fotos no cargan, el perfil se ve sin ellas', async () => {
    const consulta: Record<string, unknown> = {
      then: (listo: (r: unknown) => unknown) =>
        listo({ data: null, error: { message: 'sin red' } }),
    }
    for (const m of ['select', 'eq', 'order']) consulta[m] = () => consulta
    const client = { from: () => consulta } as unknown as SupabaseClient
    expect(await cargarGaleria(client, 'dona-chuy')).toEqual({ fotos: [], textos: {} })
  })

  it('junta las reseñas y dice de qué servicio es cada una', async () => {
    const { rpc } = abrir('/negocio/dona-chuy', { calificacion: '5.00', total_resenas: 1 })
    const caja = (await screen.findByText('Andrea M.')).closest('li')!
    expect(within(caja).getByText('Boda · noviembre 2026 · Paquete completo')).toBeVisible()
    expect(within(caja).getByText('Respuesta de Banquetes Doña Chuy')).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('resenas_negocio', {
      p_provider: 'p1',
      p_estrellas: null,
      p_con_fotos: false,
      p_desde: 0,
    })
    expect(screen.queryByText('Nuevo en ORGANICE')).not.toBeInTheDocument()
  })

  it('a su dueño le dice si todavía no es público', async () => {
    abrir('/negocio/dona-chuy', { mio: true, publico: false, servicios: [] })
    expect(await screen.findByText(/Todavía no lo ven tus clientes/)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Editar mi perfil' })).toHaveAttribute(
      'href',
      '/proveedor/negocio',
    )
    expect(screen.queryByText('Negocio verificado')).not.toBeInTheDocument()
  })

  it('uno que no es público no está disponible, y un fallo de internet se avisa', async () => {
    abrir('/negocio/nadie', null)
    expect(await screen.findByText('Este negocio no está disponible')).toBeVisible()
    abrir('/negocio/dona-chuy', null, { message: 'sin red' })
    expect(await screen.findByText('No pudimos cargar este negocio')).toBeVisible()
  })

  it('en el teléfono, la fecha se elige en una hoja', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    abrir(`/negocio/dona-chuy?fecha=${DIA}`, {})
    expect(await screen.findByRole('link', { name: /Paquete básico/ })).toHaveTextContent(
      'Desde $120 por personaLibre ese día',
    )
    await userEvent.click(screen.getByRole('button', { name: /Para el 10\/03\/2031/ }))
    const hoja = screen.getByRole('dialog', { name: '¿Qué día es tu fiesta?' })
    await userEvent.click(within(hoja).getByRole('button', { name: 'Quitar la fecha' }))
    expect(await screen.findByRole('button', { name: /¿Ya tienes fecha\?/ })).toBeVisible()
  })
})
