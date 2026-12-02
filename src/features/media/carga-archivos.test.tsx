import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/features/auth'
import { CargaArchivos } from './CargaArchivos'

function abrir(onSubido = vi.fn()) {
  const client = {
    auth: {
      getSession: vi
        .fn()
        .mockResolvedValue({ data: { session: { user: { id: 'u1' } } as Session } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    storage: { from: vi.fn() },
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <CargaArchivos cubeta="publico" carpeta="usuarios/u1" tipo="foto" onSubido={onSubido} />
    </AuthProvider>,
  )
  return { client, onSubido }
}

describe('CargaArchivos', () => {
  it('un archivo muy pesado muestra qué hacer y no se sube', async () => {
    const { client, onSubido } = abrir()
    const pesado = new File([new Uint8Array(11 * 1024 * 1024)], 'salon.png', { type: 'image/png' })
    const entrada = document.querySelector('input[type="file"]') as HTMLInputElement
    await userEvent.upload(entrada, pesado)
    expect(await screen.findByRole('alert')).toHaveTextContent('máximo es 10 MB')
    expect(client.storage.from).not.toHaveBeenCalled()
    expect(onSubido).not.toHaveBeenCalled()
  })

  it('"Quitar" limpia el error', async () => {
    abrir()
    const pesado = new File([new Uint8Array(11 * 1024 * 1024)], 'salon.png', { type: 'image/png' })
    await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pesado)
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
