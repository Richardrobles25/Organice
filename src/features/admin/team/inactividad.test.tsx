import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { LIMITE_INACTIVIDAD_MS, ultimaActividad, useCierrePorInactividad } from './inactividad'

// Pieza 1.11 · RF-122 · La sesión del equipo se cierra tras 1 hora sin uso.

const HORA = LIMITE_INACTIVIDAD_MS
const sesion = (entro: number) =>
  ({ user: { id: 'u1', last_sign_in_at: new Date(entro).toISOString() } }) as unknown as Session

function Panel({ client, session }: { client: SupabaseClient; session: Session }) {
  useCierrePorInactividad(client, session, true)
  return <p>Panel</p>
}
function Login() {
  const estado = useLocation().state as { aviso?: { titulo: string } } | null
  return <p>{estado?.aviso?.titulo}</p>
}
function montar(session: Session) {
  const signOut = vi.fn().mockResolvedValue({ error: null })
  const client = { auth: { signOut } } as unknown as SupabaseClient
  render(
    <MemoryRouter initialEntries={['/admin/inicio']}>
      <Routes>
        <Route path="/admin/inicio" element={<Panel client={client} session={session} />} />
        <Route path="/iniciar-sesion" element={<Login />} />
      </Routes>
    </MemoryRouter>,
  )
  return signOut
}

describe('cierre por inactividad del equipo', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
    localStorage.clear()
  })
  afterEach(() => vi.useRealTimers())

  it('iniciar sesión cuenta como actividad, aunque haya una marca vieja guardada', () => {
    const ahora = Date.now()
    expect(ultimaActividad(sesion(ahora), ahora - 5 * HORA)).toBe(ahora)
    expect(ultimaActividad(sesion(ahora - 5 * HORA), ahora - 10)).toBe(ahora - 10)
  })

  it('cierra la sesión después de una hora sin tocar nada y avisa por qué', async () => {
    const signOut = montar(sesion(Date.now()))
    await act(async () => vi.advanceTimersByTime(HORA - 60_000))
    expect(signOut).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTime(90_000))
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(screen.getByText('Cerramos tu sesión del equipo')).toBeInTheDocument()
  })

  it('moverse en el panel reinicia la hora', async () => {
    const signOut = montar(sesion(Date.now()))
    await act(async () => vi.advanceTimersByTime(50 * 60_000))
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })))
    await act(async () => vi.advanceTimersByTime(50 * 60_000))
    expect(signOut).not.toHaveBeenCalled()
  })

  it('la actividad en otra pestaña también cuenta', async () => {
    const signOut = montar(sesion(Date.now()))
    await act(async () => vi.advanceTimersByTime(50 * 60_000))
    localStorage.setItem('organice.equipo.actividad', String(Date.now()))
    await act(async () => vi.advanceTimersByTime(50 * 60_000))
    expect(signOut).not.toHaveBeenCalled()
  })

  it('al volver a abrir el panel después de más de una hora, cierra en cuanto carga', async () => {
    localStorage.setItem('organice.equipo.actividad', String(Date.now() - 2 * HORA))
    const signOut = montar(sesion(Date.now() - 3 * HORA))
    await act(async () => undefined)
    expect(signOut).toHaveBeenCalled()
  })
})
