import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/features/auth'
import { SaludNegocio } from '../business/SaludNegocio'
import { NotasInternas } from './NotasInternas'

// Pieza 1.11 · Notas internas y salud del negocio.

function cliente(respuestas: Record<string, unknown>) {
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve({ data: respuestas[nombre] ?? null, error: null }),
  )
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    rpc,
  } as unknown as SupabaseClient
  return { client, rpc }
}

describe('Notas internas', () => {
  it('muestra las notas con quién las escribió y guarda una nueva', async () => {
    const { client, rpc } = cliente({
      notas_internas: [
        {
          id: 'n1',
          autor: 'Laura Pérez',
          roles: ['soporte'],
          texto: 'Cierra en enero.',
          creada: '2026-12-03T20:10:00Z',
        },
      ],
    })
    render(
      <AuthProvider client={client}>
        <NotasInternas entidad="provider" id="p1" />
      </AuthProvider>,
    )
    expect(await screen.findByText('Laura Pérez · Soporte')).toBeVisible()
    expect(screen.getByText('Cierra en enero.')).toBeVisible()
    const guardar = screen.getByRole('button', { name: 'Guardar nota' })
    expect(guardar).toBeDisabled()
    await userEvent.type(screen.getByRole('textbox', { name: 'Nueva nota' }), 'Ya pagó la multa.')
    await userEvent.click(guardar)
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('agregar_nota', {
        p_entidad: 'provider',
        p_id: 'p1',
        p_texto: 'Ya pagó la multa.',
      }),
    )
  })
})

describe('Salud del negocio', () => {
  const base = {
    reservas: 25,
    canceladas: 1,
    tasa_cancelacion: 0.04,
    calificacion: 4.8,
    resenas: 9,
    respuesta_horas: 2,
    quejas: 1,
    multas: 0,
    limite_cancelacion: 0.1,
    limite_respuesta_horas: 24,
  }

  it('muestra sus números sin avisos si está dentro de los límites', async () => {
    const { client } = cliente({ negocio_salud: base })
    render(
      <AuthProvider client={client}>
        <SaludNegocio negocio="p1" />
      </AuthProvider>,
    )
    expect(await screen.findByText('4 % · 1 de 25 reservas')).toBeVisible()
    expect(screen.getByText('4.8 de 5 · 9 reseñas')).toBeVisible()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('avisa en beige si cancela más que el límite', async () => {
    const { client } = cliente({
      negocio_salud: { ...base, canceladas: 3, tasa_cancelacion: 0.12 },
    })
    render(
      <AuthProvider client={client}>
        <SaludNegocio negocio="p1" />
      </AuthProvider>,
    )
    expect(await screen.findByRole('note')).toHaveTextContent('Cancela más que el límite')
  })
})
