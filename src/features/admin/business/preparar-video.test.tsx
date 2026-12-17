import { render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { DocumentoAdmin } from './api'
import { usePrepararVideo } from './preparar-video'
import { VistaVideo } from './VideoRostro'

const client = vi.hoisted(() => {
  const download = vi.fn(async () => ({
    data: new Blob(['x'], { type: 'video/mp4;codecs=avc1' }),
    error: null,
  }))
  return {
    download,
    storage: { from: () => ({ download }) },
    rpc: async () => ({ data: { movimientos: [], borrado: false }, error: null }),
  }
})
vi.mock('@/features/auth', () => ({ useAuth: () => ({ client }) }))
vi.mock('./cuadros-video', () => ({ arreglarVideo: async (b: Blob) => b }))

const DOCUMENTOS = [{ id: 'v', tipo: 'video_rostro', ruta: 'n/v.mp4' }] as DocumentoAdmin[]

function Negocio({ viendo }: { viendo: boolean }) {
  usePrepararVideo(DOCUMENTOS)
  return viendo ? <VistaVideo ruta="n/v.mp4" /> : null
}

it('RF-085 · el video se baja al abrir el negocio y una sola vez', async () => {
  URL.createObjectURL = vi.fn(() => 'blob:video')
  URL.revokeObjectURL = vi.fn()
  const { rerender, unmount } = render(<Negocio viendo={false} />)
  await waitFor(() => expect(client.download).toHaveBeenCalledTimes(1))
  rerender(<Negocio viendo />)
  expect(await screen.findByLabelText('Video del rostro')).toHaveAttribute('src', 'blob:video')
  expect(client.download).toHaveBeenCalledTimes(1)
  // Al salir se suelta: si el video ya se borró, no se vuelve a ver desde la memoria.
  unmount()
  render(<Negocio viendo />)
  await waitFor(() => expect(client.download).toHaveBeenCalledTimes(2))
})
