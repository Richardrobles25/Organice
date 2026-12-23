import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { leerElegidos, leerOpciones } from './api'

// Regla P05 · El Armador enseña lo mismo que cobra la base: si ya pasó el plazo del saldo, el total.

function cliente(dia: string, filas: unknown[]) {
  const datos: Record<string, unknown[]> = {
    services: [
      { id: 's1', balance_due_days: 3, providers: { time_zone: 'America/Mazatlan' } },
      { id: 's2', balance_due_days: 1, providers: { time_zone: 'America/Mazatlan' } },
    ],
    shifts: [{ id: 't1', start_time: '18:00:00' }],
  }
  return {
    rpc: vi.fn().mockResolvedValue({ data: filas, error: null }),
    from: (tabla: string) => {
      const q: Record<string, unknown> = {
        maybeSingle: () => Promise.resolve({ data: { date: dia }, error: null }),
        then: (listo: (r: unknown) => unknown) => listo({ data: datos[tabla], error: null }),
      }
      for (const m of ['select', 'eq', 'in']) q[m] = () => q
      return q
    },
  } as unknown as SupabaseClient
}
const fila = (service_id: string, mas = {}) => ({
  service_id,
  shift_id: 't1',
  total: 10000,
  deposit: 3000,
  booking_id: null,
  ...mas,
})

describe('Armador · anticipo o total', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-23T19:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('en una fecha cercana cada servicio usa su propio plazo', async () => {
    const r = await leerElegidos(cliente('2026-12-25', [fila('s1'), fila('s2')]), 'ev')
    expect(r.map((x) => x.deposit)).toEqual([10000, 3000])
  })

  it('en una fecha lejana queda el anticipo', async () => {
    const r = await leerElegidos(cliente('2027-02-14', [fila('s1')]), 'ev')
    expect(r[0].deposit).toBe(3000)
  })

  it('lo que ya está apartado no cambia', async () => {
    const r = await leerElegidos(cliente('2026-12-25', [fila('s1', { booking_id: 'b1' })]), 'ev')
    expect(r[0].deposit).toBe(3000)
  })

  it('las opciones para elegir también', async () => {
    const c = cliente('2026-12-25', [fila('s1', { start_time: '18:00' })])
    const r = await leerOpciones(c, 'ev', 'salones')
    expect(r[0].deposit).toBe(10000)
  })
})
