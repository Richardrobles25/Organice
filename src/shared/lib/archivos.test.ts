import { describe, expect, it } from 'vitest'
import { errorDeArchivo, MAX_BYTES, medidasReducidas, rutaNueva } from './archivos'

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
