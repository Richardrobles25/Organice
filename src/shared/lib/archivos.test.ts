import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  errorDeArchivo,
  fotoChica,
  MAX_BYTES,
  MAX_FOTO_PUBLICA,
  medidasReducidas,
  prepararFoto,
  rutaNueva,
  rutasDeFoto,
  subirArchivo,
} from './archivos'

const archivo = (tipo: string, bytes: number) =>
  new File([new Uint8Array(bytes)], 'prueba', { type: tipo })

describe('carga de archivos', () => {
  it('acepta fotos JPG, PNG y WebP de hasta 10 MB', () => {
    expect(errorDeArchivo(archivo('image/jpeg', 1000), 'foto')).toBeNull()
    expect(errorDeArchivo(archivo('image/webp', MAX_BYTES), 'foto')).toBeNull()
  })

  it('un PDF sirve como documento, no como foto', () => {
    expect(errorDeArchivo(archivo('application/pdf', 1000), 'documento')).toBeNull()
    expect(errorDeArchivo(archivo('application/pdf', 1000), 'foto')).toMatch(/no es una foto/)
  })

  it('dice cuánto pesa un archivo de más de 10 MB', () => {
    expect(errorDeArchivo(archivo('image/png', 14 * 1024 * 1024), 'foto')).toBe(
      'El archivo pesa 14.0 MB y el máximo es 10 MB. Comprímelo o súbelo en otro formato.',
    )
  })

  it('achica el lado más largo a 2000 px sin deformar; las chicas no se agrandan', () => {
    expect(medidasReducidas(4000, 3000)).toEqual({ ancho: 2000, alto: 1500 })
    expect(medidasReducidas(1200, 4800)).toEqual({ ancho: 500, alto: 2000 })
    expect(medidasReducidas(800, 600)).toEqual({ ancho: 800, alto: 600 })
  })

  it('guarda con un nombre que no se adivina, dentro de la carpeta pedida', () => {
    const ruta = rutaNueva('proveedores/abc/', new Blob([], { type: 'image/webp' }))
    expect(ruta).toMatch(/^proveedores\/abc\/[0-9a-f-]{36}\.webp$/)
    expect(rutaNueva('x', new Blob([], { type: 'application/pdf' }))).toMatch(/\.pdf$/)
  })
})

/** Navegador de mentira: foto de `ancho` x `alto`, con o sin WebP, y cuánto pesa cada formato. */
function navegador({ ancho = 4000, alto = 3000, webp = true, png = 5_000_000 } = {}) {
  vi.stubGlobal('createImageBitmap', async () => ({ width: ancho, height: alto, close() {} }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage() {},
    fillRect() {},
  } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    listo,
    pedido,
  ) {
    const tipo = pedido === 'image/webp' && !webp ? 'image/png' : pedido!
    const bytes = tipo === 'image/png' ? png : this.width * 100
    listo(new Blob([new Uint8Array(bytes)], { type: tipo }))
  })
}

function nube(falla = false) {
  const cubeta = {
    upload: vi.fn(async () => ({ error: falla ? new Error('no') : null })),
    remove: vi.fn(async () => ({})),
    createSignedUploadUrl: vi.fn(async () => ({ data: { signedUrl: 'x' }, error: null })),
  }
  return { cubeta, client: { storage: { from: () => cubeta } } as unknown as SupabaseClient }
}

function red(status = 200) {
  const cabeceras: Record<string, string> = {}
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      status = status
      upload = {}
      onload = () => {}
      open() {}
      abort() {}
      setRequestHeader(k: string, v: string) {
        cabeceras[k] = v
      }
      send() {
        this.onload()
      }
    },
  )
  return cabeceras
}

describe('fotos en dos tamaños', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('las tarjetas piden la versión chica; las fotos de antes se usan tal cual', () => {
    expect(fotoChica('https://x/publico/a/123_g.webp')).toBe('https://x/publico/a/123_c.webp')
    expect(fotoChica('https://x/publico/a/123.webp')).toBe('https://x/publico/a/123.webp')
    expect(rutasDeFoto('a/123_g.jpeg')).toEqual(['a/123_g.jpeg', 'a/123_c.jpeg'])
    expect(rutasDeFoto('a/123.webp')).toEqual(['a/123.webp'])
  })

  it('en Safari, que no crea WebP, una foto PNG pesada queda en JPG', async () => {
    navegador({ webp: false })
    const { grande, chica } = await prepararFoto(archivo('image/png', 6_000_000))
    expect(grande.type).toBe('image/jpeg')
    expect(grande.size).toBeLessThan(300_000)
    expect(chica?.type).toBe('image/jpeg')
  })

  it('una foto pública que no cabe en 1 MB baja de calidad hasta caber', async () => {
    navegador()
    const pesos = [3_000_000, 1_500_000, 700_000, 90_000]
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((listo, tipo) =>
      listo(new Blob([new Uint8Array(pesos.shift()!)], { type: tipo })),
    )
    const { grande } = await prepararFoto(archivo('image/jpeg', 9_000_000), MAX_FOTO_PUBLICA)
    expect(grande.size).toBe(700_000)
  })

  it('si de plano no cabe, no se sube y lo dice', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no se lee')))
    const { client, cubeta } = nube()
    await expect(
      subirArchivo({
        client,
        cubeta: 'publico',
        carpeta: 'p',
        archivo: archivo('image/jpeg', 3_000_000),
        tipo: 'foto',
      }),
    ).rejects.toThrow(/menos de 1 MB/)
    expect(cubeta.createSignedUploadUrl).not.toHaveBeenCalled()
  })

  it('en Safari, un logo PNG ligero conserva su transparencia', async () => {
    navegador({ webp: false, png: 20_000, ancho: 600, alto: 600 })
    const { grande, chica } = await prepararFoto(archivo('image/png', 50_000))
    expect(grande.type).toBe('image/png')
    expect(chica).toBeNull()
  })

  it('sube las dos y pide guardarlas un año en el navegador', async () => {
    navegador()
    const cabeceras = red()
    const { client, cubeta } = nube()
    const ruta = await subirArchivo({
      client,
      cubeta: 'publico',
      carpeta: 'p',
      archivo: archivo('image/jpeg', 6_000_000),
      tipo: 'foto',
    })
    expect(ruta).toMatch(/_g\.webp$/)
    expect(cubeta.upload).toHaveBeenCalledWith(
      fotoChica(ruta),
      expect.any(Blob),
      expect.objectContaining({ cacheControl: '31536000' }),
    )
    expect(cabeceras['cache-control']).toBe('max-age=31536000')
  })

  it('si la chica no se puede subir, la foto se guarda sin la marca', async () => {
    navegador()
    red()
    const ruta = await subirArchivo({
      client: nube(true).client,
      cubeta: 'publico',
      carpeta: 'p',
      archivo: archivo('image/jpeg', 6_000_000),
      tipo: 'foto',
    })
    expect(ruta).not.toContain('_g')
  })

  it('si la grande falla, borra la chica', async () => {
    navegador()
    red(500)
    const { client, cubeta } = nube()
    await expect(
      subirArchivo({
        client,
        cubeta: 'publico',
        carpeta: 'p',
        archivo: archivo('image/jpeg', 6_000_000),
        tipo: 'foto',
      }),
    ).rejects.toThrow(/No pudimos subir/)
    expect(cubeta.remove).toHaveBeenCalledWith([expect.stringMatching(/_c\.webp$/)])
  })

  it('un documento privado ni se duplica ni se queda en el navegador', async () => {
    navegador()
    const cabeceras = red()
    const { client, cubeta } = nube()
    await subirArchivo({
      client,
      cubeta: 'privado',
      carpeta: 'p',
      archivo: archivo('image/jpeg', 6_000_000),
      tipo: 'documento',
    })
    expect(cubeta.upload).not.toHaveBeenCalled()
    expect(cabeceras['cache-control']).toBeUndefined()
  })
})
