import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordarLogo, useLogo } from './logo'

const pedido = vi.hoisted(() => vi.fn())
const CLIENTE = vi.hoisted(() => {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'is', 'limit']) q[m] = () => q
  q.maybeSingle = pedido
  return { from: () => q }
})
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client: CLIENTE }) }))

function Encabezado({ negocio }: { negocio: string }) {
  return <p>{useLogo(negocio) ?? 'sin logo'}</p>
}

describe('Logo del negocio en el encabezado', () => {
  beforeEach(() => {
    pedido.mockReset()
  })

  it('lo lee de la base y cambia al momento al ponerlo o quitarlo', async () => {
    pedido.mockResolvedValue({ data: { url: 'uno.webp' }, error: null })
    render(<Encabezado negocio="p1" />)
    expect(await screen.findByText('uno.webp')).toBeVisible()
    act(() => recordarLogo('p1', 'dos.webp'))
    expect(screen.getByText('dos.webp')).toBeVisible()
    act(() => recordarLogo('p1', null))
    expect(screen.getByText('sin logo')).toBeVisible()
  })

  it('si falla la lectura, se queda sin logo', async () => {
    pedido.mockRejectedValue(new Error('red'))
    render(<Encabezado negocio="p2" />)
    await act(async () => {})
    expect(screen.getByText('sin logo')).toBeVisible()
  })
})
