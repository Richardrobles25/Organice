import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { borrarBorrador, haceCuanto, leerBorrador, useBorradorAutomatico } from './borrador'
import { servicioNuevo } from './servicio'

// Bloque B1 · RF-062 · Borrador automático del servicio en el navegador.

const base = servicioNuevo('salones', { pct: 30, exige: true })

describe('borrador automático', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('guarda lo que cambió medio segundo después y lo borra si vuelve a ser igual', () => {
    const editado = { ...base, nombre: 'Salón Jardín' }
    const { rerender } = renderHook(({ s }) => useBorradorAutomatico('c1', 's1', s, base), {
      initialProps: { s: editado },
    })
    expect(leerBorrador('c1', 's1')).toBeNull()
    vi.advanceTimersByTime(500)
    expect(leerBorrador('c1', 's1')?.s.nombre).toBe('Salón Jardín')

    rerender({ s: base })
    vi.advanceTimersByTime(500)
    expect(leerBorrador('c1', 's1')).toBeNull()
  })

  it('cada servicio y cada cuenta tienen su propio borrador', () => {
    renderHook(() => useBorradorAutomatico('c1', null, { ...base, nombre: 'Nuevo' }, base))
    vi.advanceTimersByTime(500)
    expect(leerBorrador('c1', null)?.s.nombre).toBe('Nuevo')
    expect(leerBorrador('c2', null)).toBeNull()
    borrarBorrador('c1', null)
    expect(leerBorrador('c1', null)).toBeNull()
  })

  it('dice hace cuánto se guardó', () => {
    const ahora = Date.UTC(2026, 11, 2, 18)
    expect(haceCuanto(ahora - 20_000, ahora)).toBe('hace un momento')
    expect(haceCuanto(ahora - 5 * 60_000, ahora)).toBe('hace 5 minutos')
    expect(haceCuanto(ahora - 2 * 3_600_000, ahora)).toBe('hace 2 horas')
  })
})
