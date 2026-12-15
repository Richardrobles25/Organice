import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/features/auth'
import { Coordinacion } from './Coordinacion'

// RF-125 · El interruptor del cliente.

function abrir({ falla = false, lee = true, lento = false } = {}) {
  const update = vi.fn(() => ({
    eq: () => ({
      select: () => ({
        single: () =>
          lento
            ? new Promise(() => {})
            : Promise.resolve({ data: {}, error: falla ? { message: 'no', code: 'X' } : null }),
      }),
    }),
  }))
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () =>
            lee
              ? { data: { providers_coordinate: true }, error: null }
              : { data: null, error: { message: 'no', code: 'X' } },
        }),
      }),
      update,
    }),
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <Coordinacion evento="e1" />
    </AuthProvider>,
  )
  return update
}

describe('Coordinación entre proveedores (RF-125)', () => {
  it('el cliente la apaga y se guarda', async () => {
    const update = abrir()
    const boton = await screen.findByRole('switch', { name: /se coordinen entre ellos/ })
    expect(boton).toBeChecked()
    await userEvent.click(boton)
    expect(update).toHaveBeenCalledWith({ providers_coordinate: false })
    expect(boton).not.toBeChecked()
  })

  it('si no se guarda, el interruptor regresa y avisa', async () => {
    abrir({ falla: true })
    const boton = await screen.findByRole('switch')
    await userEvent.click(boton)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar')
    expect(boton).toBeChecked()
  })

  it('con toques seguidos manda un solo cambio a la vez y no pierde el foco', async () => {
    const update = abrir({ lento: true })
    const boton = await screen.findByRole('switch')
    boton.focus()
    await userEvent.keyboard(' ')
    await userEvent.keyboard(' ')
    await userEvent.keyboard(' ')
    expect(update).toHaveBeenCalledTimes(1)
    expect(boton).toHaveFocus()
    expect(boton).not.toBeChecked()
  })

  it('si no se sabe cómo está, no se enseña', async () => {
    abrir({ lee: false })
    await act(async () => {})
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })
})
