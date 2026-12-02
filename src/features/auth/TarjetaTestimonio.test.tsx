import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LECTURA_MS, MS_POR_LETRA, TarjetaTestimonio } from './TarjetaTestimonio'
import { ILUSTRATIVOS, type Testimonio } from './testimonios'

vi.mock('./AuthProvider', () => ({ useAuth: () => ({ client: {} }) }))

const REALES: Testimonio[] = [
  {
    id: 'a',
    rating: 5,
    texto: 'Muy bien todo.',
    autor: 'Ana R.',
    detalle: 'Boda · enero 2027',
    verificada: true,
  },
  {
    id: 'b',
    rating: 4,
    texto: 'Puntuales.',
    autor: 'Luis L.',
    detalle: 'XV años · marzo 2027',
    verificada: true,
  },
]

async function montar(lista: Testimonio[]) {
  render(<TarjetaTestimonio cargar={() => Promise.resolve(lista)} />)
  await act(async () => {})
}

/** Espera a que termine de escribirse la reseña actual. */
function escribir(texto: string) {
  act(() => vi.advanceTimersByTime(900))
  for (let i = 0; i < texto.length; i++) act(() => vi.advanceTimersByTime(MS_POR_LETRA))
}

describe('TarjetaTestimonio', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('escribe la reseña letra por letra y los lectores de pantalla la reciben completa', async () => {
    await montar(REALES)
    const cita = screen.getByRole('blockquote')
    expect(cita).toHaveTextContent('“Muy bien todo.”') // texto para lectores de pantalla
    escribir('Muy bien')
    expect(cita.textContent).toContain('“Muy bien t')
  })

  it('pasa a la siguiente reseña después del tiempo de lectura', async () => {
    await montar(REALES)
    escribir(REALES[0].texto)
    expect(screen.getByText('Ana R.')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(LECTURA_MS))
    expect(screen.getByText('Luis L.')).toBeInTheDocument()
  })

  it('con el botón de pausa no cambia de reseña', async () => {
    await montar(REALES)
    escribir(REALES[0].texto)
    fireEvent.click(screen.getByRole('button', { name: 'Pausar reseñas' }))
    act(() => vi.advanceTimersByTime(LECTURA_MS * 3))
    expect(screen.getByText('Ana R.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reanudar reseñas' }))
    act(() => vi.advanceTimersByTime(LECTURA_MS))
    expect(screen.getByText('Luis L.')).toBeInTheDocument()
  })

  it('las reales llevan el sello y las ilustrativas no', async () => {
    await montar(REALES)
    expect(screen.getByText('Reserva verificada')).toBeInTheDocument()
  })

  it('las ilustrativas dicen "Reseña ilustrativa" y nunca "Reserva verificada"', async () => {
    await montar(ILUSTRATIVOS)
    expect(screen.getByText('Reseña ilustrativa')).toBeInTheDocument()
    expect(screen.queryByText('Reserva verificada')).not.toBeInTheDocument()
  })

  it('el tiempo de lectura solo empieza cuando la reseña terminó de escribirse', async () => {
    const { container } = render(<TarjetaTestimonio cargar={() => Promise.resolve(REALES)} />)
    await act(async () => {})
    const barra = () => container.querySelector('[class*="puntoTiempo"]')
    act(() => vi.advanceTimersByTime(900 + MS_POR_LETRA * 3))
    expect(barra()).toBeNull()
    escribir(REALES[0].texto)
    expect(barra()).not.toBeNull()
    act(() => vi.advanceTimersByTime(LECTURA_MS - 100))
    expect(screen.getByText('Ana R.')).toBeInTheDocument()
  })

  it('muestra la foto de perfil de cada reseña', async () => {
    const { container } = render(<TarjetaTestimonio cargar={() => Promise.resolve(ILUSTRATIVOS)} />)
    await act(async () => {})
    expect(container.querySelector('img[class*="foto"]')?.getAttribute('src')).toBe(
      ILUSTRATIVOS[0].foto,
    )
  })

  it('cada reseña recibe su tiempo de lectura completo, no solo la primera', async () => {
    const tres: Testimonio[] = [
      ...REALES,
      { ...REALES[0], id: 'c', autor: 'Eva T.', texto: 'Excelente servicio.' },
    ]
    await montar(tres)
    for (const [actual, siguiente] of [
      [tres[0], 'Luis L.'],
      [tres[1], 'Eva T.'],
      [tres[2], 'Ana R.'],
    ] as const) {
      escribir(actual.texto)
      act(() => vi.advanceTimersByTime(LECTURA_MS - 100))
      expect(screen.getByText(actual.autor)).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(100))
      expect(screen.getByText(siguiente)).toBeInTheDocument()
    }
  })

  it('el cursor se queda al terminar de escribir', async () => {
    const { container } = render(<TarjetaTestimonio cargar={() => Promise.resolve(REALES)} />)
    await act(async () => {})
    const cursor = () => container.querySelector('[class*="cursor"]')
    expect(cursor()).not.toHaveAttribute('data-esperando')
    escribir(REALES[0].texto)
    expect(cursor()).toHaveAttribute('data-esperando')
  })
})
