import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/features/auth'
import { CargaArchivos } from './CargaArchivos'
import { imagenesArrastradas, NO_SE_PUDO_TRAER } from './arrastrarDesdeWeb'
import {
  direccionPublica,
  ipInterna,
  tipoDeImagen,
} from '../../../supabase/functions/traer-imagen/revisar'

function abrir(onSubido = vi.fn(), extra: Partial<ComponentProps<typeof CargaArchivos>> = {}) {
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
      <CargaArchivos
        cubeta="publico"
        carpeta="usuarios/u1"
        tipo="foto"
        onSubido={onSubido}
        {...extra}
      />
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

  it('con un máximo, solo sube las que caben y avisa de las demás', async () => {
    const { client } = abrir(vi.fn(), { multiple: true, restantes: 1 })
    const pesada = () =>
      new File([new Uint8Array(11 * 1024 * 1024)], 'salon.png', { type: 'image/png' })
    const entrada = document.querySelector('input[type="file"]') as HTMLInputElement
    await userEvent.upload(entrada, [pesada(), pesada(), pesada()])
    const avisos = await screen.findAllByRole('alert')
    expect(avisos.map((a) => a.textContent).join(' ')).toMatch(/Solo caben 1 más/)
    // Solo una pasó a revisarse (y se detuvo por el peso).
    expect(avisos.filter((a) => /máximo es 10 MB/.test(a.textContent ?? ''))).toHaveLength(1)
    expect(client.storage.from).not.toHaveBeenCalled()
  })

  it('una imagen arrastrada desde otra página se descarga y pasa por las mismas revisiones', async () => {
    const { client } = abrir()
    const pesada = new Uint8Array(11 * 1024 * 1024)
    const descarga = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(pesada, { headers: { 'Content-Type': 'image/jpeg' } }))
    fireEvent.drop(screen.getByText(/Arrastra el archivo/).parentElement as HTMLElement, {
      dataTransfer: soltado({ 'text/html': '<img src="https://ejemplo.test/fotos/salon.jpg">' }),
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('máximo es 10 MB')
    expect(descarga).toHaveBeenCalledWith('https://ejemplo.test/fotos/salon.jpg')
    expect(screen.getByText(/salon\.jpg/)).toBeInTheDocument()
    expect(client.storage.from).not.toHaveBeenCalled()
    descarga.mockRestore()
  })

  it('si la página no deja descargarla, la trae el servidor', async () => {
    const { client } = abrir()
    const pesada = new Uint8Array(11 * 1024 * 1024)
    pesada.set([0xff, 0xd8, 0xff])
    const invoke = vi.fn().mockResolvedValue({ data: new Blob([pesada]), error: null })
    Object.assign(client, { functions: { invoke } })
    const descarga = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('CORS'))
    fireEvent.drop(screen.getByText(/Arrastra el archivo/).parentElement as HTMLElement, {
      dataTransfer: soltado({ 'text/html': '<img src="https://ejemplo.test/fotos/salon.jpg">' }),
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('máximo es 10 MB')
    expect(invoke).toHaveBeenCalledWith('traer-imagen', {
      body: { direccion: 'https://ejemplo.test/fotos/salon.jpg' },
    })
    descarga.mockRestore()
  })

  it('una foto copiada se pega en la zona donde está el mouse', async () => {
    abrir()
    const foto = new File([new Uint8Array(11 * 1024 * 1024)], 'image.png', { type: 'image/png' })
    const zona = screen.getByText(/Arrastra el archivo/).parentElement as HTMLElement
    fireEvent.paste(document.body, { clipboardData: { files: [foto] } })
    expect(screen.queryByText(/image\.png/)).not.toBeInTheDocument()
    fireEvent.mouseEnter(zona)
    fireEvent.paste(document.body, { clipboardData: { files: [foto] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('máximo es 10 MB')
  })

  it('el botón compacto con vista acepta un archivo soltado sobre la imagen', async () => {
    const { client } = abrir(vi.fn(), { compacto: true, vista: <span>Foto de portada</span> })
    const pesada = new File([new Uint8Array(11 * 1024 * 1024)], 'portada.png', {
      type: 'image/png',
    })
    fireEvent.drop(screen.getByText('Foto de portada'), { dataTransfer: { files: [pesada] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('máximo es 10 MB')
    expect(client.storage.from).not.toHaveBeenCalled()
  })

  it('en una zona de documentos, un PDF soltado se sube y otro tipo de archivo avisa', async () => {
    const { client } = abrir(vi.fn(), {
      compacto: true,
      tipo: 'documento',
      vista: <p>Arrastra aquí el documento</p>,
    })
    const zona = screen.getByText('Arrastra aquí el documento')
    const word = new File(['x'], 'licencia.docx', { type: 'application/msword' })
    fireEvent.drop(zona, { dataTransfer: { files: [word] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Usa un PDF o una foto')
    expect(client.storage.from).not.toHaveBeenCalled()

    const pdf = new File(['x'], 'licencia.pdf', { type: 'application/pdf' })
    fireEvent.drop(zona, { dataTransfer: { files: [pdf] } })
    expect(screen.getByText(/licencia\.pdf/)).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('un archivo soltado fuera de la zona no se abre en el navegador', () => {
    abrir()
    const archivo = { types: ['Files'], files: [], dropEffect: 'copy' }
    // `fireEvent` devuelve false cuando se evitó lo que hace el navegador.
    expect(fireEvent.drop(document.body, { dataTransfer: archivo })).toBe(false)
    expect(fireEvent.drop(document.body, { dataTransfer: { types: ['text/plain'] } })).toBe(true)
  })

  it('si la otra página no deja copiar la imagen, avisa una sola vez y el aviso se quita solo', async () => {
    abrir(vi.fn(), { multiple: true })
    vi.useFakeTimers()
    const descarga = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('CORS'))
    try {
      fireEvent.drop(screen.getByText(/Arrastra tus archivos/).parentElement as HTMLElement, {
        dataTransfer: soltado({
          'text/uri-list': 'https://ejemplo.test/salon.png\nhttps://ejemplo.test/jardin.png',
        }),
      })
      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(screen.getAllByText(NO_SE_PUDO_TRAER)).toHaveLength(1)
      expect(screen.getByRole('status')).toHaveTextContent('Copiar imagen')
      expect(screen.queryByRole('button', { name: 'Quitar' })).not.toBeInTheDocument()

      await act(() => vi.advanceTimersByTimeAsync(7000))
      expect(screen.getByText(NO_SE_PUDO_TRAER)).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(1000))
      await act(() => vi.advanceTimersByTimeAsync(500))
      expect(screen.queryByText(NO_SE_PUDO_TRAER)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
      descarga.mockRestore()
    }
  })
})

function soltado(datos: Record<string, string>) {
  return { files: [] as unknown as FileList, getData: (tipo: string) => datos[tipo] ?? '' }
}

describe('imagenesArrastradas', () => {
  it('toma la imagen del HTML antes que el enlace a la página (Google Imágenes)', () => {
    const datos = soltado({
      'text/html':
        '<a href="https://www.google.com/imgres?x"><img src="data:image/jpeg;base64,AAA"></a>',
      'text/uri-list': 'https://www.google.com/imgres?x',
    })
    expect(imagenesArrastradas(datos)).toEqual([['data:image/jpeg;base64,AAA']])
  })

  it('sin HTML, solo acepta enlaces que son imágenes', () => {
    const datos = soltado({
      'text/uri-list': '# comentario\nhttps://ejemplo.test/pagina\nhttps://ejemplo.test/a.webp?v=2',
    })
    expect(imagenesArrastradas(datos)).toEqual([['https://ejemplo.test/a.webp?v=2']])
  })

  it('en Google prefiere la foto original y deja la miniatura de respaldo', () => {
    const grande = 'https://ejemplo.test/salon-grande.jpg'
    const enlace = `https://www.google.com/imgres?imgurl=${encodeURIComponent(grande)}&w=2000`
    const datos = soltado({
      'text/html': `<a href="${enlace.replaceAll('&', '&amp;')}"><img src="data:image/jpeg;base64,AAA"></a>`,
      'text/uri-list': enlace,
    })
    expect(imagenesArrastradas(datos)).toEqual([[grande, 'data:image/jpeg;base64,AAA']])
  })
})

describe('traer-imagen (servidor)', () => {
  it('solo visita direcciones públicas', () => {
    expect(direccionPublica('https://images.example.com/a.jpg?x=1')?.hostname).toBe(
      'images.example.com',
    )
    for (const mala of [
      'file:///etc/passwd',
      'http://localhost/a.jpg',
      'http://127.0.0.1/a.jpg',
      'http://2130706433/a.jpg',
      'http://0x7f.1/a.jpg',
      'http://[::1]/a.jpg',
      'http://db.internal/a.jpg',
      'http://metadata.google.internal/',
      'https://ejemplo.com:5432/a.jpg',
      'https://yo:clave@ejemplo.com/a.jpg',
      'no es una dirección',
    ])
      expect(direccionPublica(mala), mala).toBeNull()
  })

  it('reconoce las redes internas', () => {
    for (const ip of [
      '10.0.0.1',
      '127.0.0.1',
      '169.254.169.254',
      '172.20.0.3',
      '192.168.1.1',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::ffff:127.0.0.1',
      'fd00::1',
      'fe80::1',
      '64:ff9b::7f00:1',
      '2002:7f00:1::',
      '2001:db8::1',
      '2001::1',
    ])
      expect(ipInterna(ip), ip).toBe(true)
    for (const ip of ['8.8.8.8', '172.217.0.1', '2607:f8b0:4005::200e', '2001:4860:4860::8888'])
      expect(ipInterna(ip), ip).toBe(false)
  })

  it('distingue una foto por su contenido', () => {
    const bytes = (t: string) => Uint8Array.from(t, (c) => c.charCodeAt(0))
    expect(tipoDeImagen(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg')
    expect(tipoDeImagen(bytes('RIFF1234WEBPVP8 '))).toBe('image/webp')
    expect(tipoDeImagen(bytes('<svg xmlns="x"></svg>'))).toBeNull()
    expect(tipoDeImagen(bytes('<!doctype html>'))).toBeNull()
  })
})
