import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { CATEGORIAS } from '../busqueda'
import { diaDeInicio } from '../dia'
import { categoriasDeFilas } from './filas'

const HOY = '2026-12-21'
const MANANA = '2026-12-22'
const TODAS = Object.fromEntries(CATEGORIAS.map((c) => [c.slug, 1]))
/** Una hora de Tepic (UTC-7) del 21 de diciembre. */
const aLas = (hora: string) => new Date(`2026-12-21T${hora}:00-07:00`)

const resumen = (libres: Record<string, number>) =>
  CATEGORIAS.map((c) => ({
    slug: c.slug,
    name: c.nombre,
    free_count: libres[c.slug] ?? 0,
    price_from: null,
    price_unit: null,
  }))

let rpc: ReturnType<typeof vi.fn>

function abrir(porDia: Record<string, Record<string, number>>, celular = false) {
  window.matchMedia = vi.fn().mockImplementation((consulta: string) => ({
    matches: celular && consulta.includes('width'),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
  rpc = vi.fn((nombre: string, p: { p_date: string; p_category: string }) => {
    const libres = porDia[p?.p_date] ?? {}
    if (nombre === 'category_overview')
      return Promise.resolve({ data: resumen(libres), error: null })
    return Promise.resolve({
      data: libres[p?.p_category]
        ? [
            {
              service_id: p.p_category,
              name: `Uno de ${p.p_category}`,
              provider_id: p.p_category,
              slug: p.p_category,
              business: 'Negocio',
              price_from: '100',
              price_unit: 'fijo',
              rating_avg: null,
            },
          ]
        : [],
      error: null,
    })
  })
  const client = {
    rpc,
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />
    </AuthProvider>,
  )
}

const titulos = () =>
  screen
    .getAllByRole('heading', { level: 2 })
    .map((h) => h.textContent ?? '')
    .filter((t) => / libres? /.test(t))

beforeEach(() => {
  sessionStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: aLas('12:00') })
})
afterEach(() => vi.useRealTimers())

describe('qué día enseña el inicio', () => {
  it('siempre el siguiente, a cualquier hora de Tepic', () => {
    for (const hora of ['00:00', '12:00', '19:00', '23:59'])
      expect(diaDeInicio(aLas(hora))).toBe(MANANA)
    // El último día del año pasa al año siguiente.
    expect(diaDeInicio(new Date('2026-12-31T20:00:00-07:00'))).toBe('2027-01-01')
  })

  it('las filas piden lo de mañana y sus tarjetas llevan esa fecha', async () => {
    abrir({ [MANANA]: TODAS })
    const enlace = await screen.findByRole('link', { name: 'Uno de salones' })
    expect(enlace).toHaveAttribute('href', expect.stringContaining(`fecha=${MANANA}`))
    expect(rpc).not.toHaveBeenCalledWith('category_overview', { p_date: HOY })
  })

  it('con la app abierta de un día a otro, al volver se mueve al nuevo mañana', async () => {
    abrir({ [MANANA]: TODAS, '2026-12-23': TODAS })
    await screen.findByRole('link', { name: 'Uno de salones' })
    vi.setSystemTime(new Date('2026-12-22T08:00:00-07:00'))
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => expect(titulos()[0]).toBe('Salones libres mañana, 23 de diciembre'))
  })
})

describe('las filas por categoría', () => {
  it('son 4: la elegida primero y luego las que sí tienen algo libre', () => {
    expect(categoriasDeFilas('salones', resumen(TODAS))).toEqual([
      'salones',
      'catering',
      'espectaculos',
      'mobiliario',
    ])
    expect(categoriasDeFilas('pasteleria', resumen({ salones: 2, fotografia: 1 }))).toEqual([
      'pasteleria',
      'salones',
      'fotografia',
    ])
  })

  it('elegir una categoría la sube a la primera fila', async () => {
    abrir({ [MANANA]: TODAS })
    await screen.findByRole('link', { name: 'Uno de mobiliario' })
    expect(titulos()).toEqual([
      'Salones libres mañana, 22 de diciembre',
      'Catering libre mañana',
      'Espectáculos libres mañana',
      'Mobiliario libre mañana',
    ])
    await userEvent.click(screen.getByRole('button', { name: /^Pastelería/ }))
    await waitFor(() => expect(titulos()[0]).toBe('Pastelería libre mañana, 22 de diciembre'))
    expect(titulos()).toHaveLength(4)
  })

  it('si la elegida no tiene nada mañana, lo dice y las demás filas siguen', async () => {
    abrir({ [MANANA]: { catering: 1 } })
    expect(await screen.findByText(/No hay salones libres mañana/)).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Uno de catering' })).toBeInTheDocument()
  })

  it('en celular salen las mismas filas', async () => {
    abrir({ [MANANA]: TODAS }, true)
    await screen.findByRole('link', { name: 'Uno de mobiliario' })
    expect(titulos()).toEqual([
      'Salones libres mañana',
      'Catering libre mañana',
      'Espectáculos libres mañana',
      'Mobiliario libre mañana',
    ])
  })
})
