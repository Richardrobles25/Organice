// Revisiones de `traer-imagen`, sin nada de Deno para poder probarlas con el resto de la app.

export const MAX_BYTES = 10 * 1024 * 1024

/** La dirección, si es una página pública de internet; null si no se debe visitar. */
export function direccionPublica(texto: string): URL | null {
  if (texto.length > 4000) return null
  let url: URL
  try {
    url = new URL(texto)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.port || url.username || url.password) return null
  const sitio = url.hostname.toLowerCase()
  // Solo nombres de dominio: una IP escrita (también 0x7f.1 o [::1]) nunca hace falta.
  if (!/^[a-z0-9.-]+\.[a-z][a-z0-9-]*$/.test(sitio)) return null
  if (/(^|\.)(localhost|local|internal|lan|home|corp|intranet|arpa|test)$/.test(sitio)) return null
  return url
}

/** Si la IP es de una red interna o reservada; ante la duda, sí. */
export function ipInterna(ip: string): boolean {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i.exec(ip)
  if (v4) {
    const [a, b, c] = v4.slice(1).map(Number)
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    )
  }
  // En IPv6 solo 2000::/3 es internet público; 2002 (6to4), 2001:0 y 2001:db8 esconden otras redes.
  const primero = parseInt(ip.split(':')[0], 16)
  if (!(primero >= 0x2000 && primero <= 0x3fff)) return true
  return primero === 0x2002 || /^2001:(0*:|0{0,3}:|0*db8:)/i.test(ip)
}

/** Qué imagen es según su contenido, no según lo que diga la página; null si no es una foto. */
export function tipoDeImagen(b: Uint8Array): string | null {
  const texto = (de: number, a: number) => String.fromCharCode(...b.subarray(de, a))
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b[0] === 0x89 && texto(1, 4) === 'PNG') return 'image/png'
  if (texto(0, 4) === 'RIFF' && texto(8, 12) === 'WEBP') return 'image/webp'
  if (texto(4, 8) === 'ftyp' && /avif|avis/.test(texto(8, 32))) return 'image/avif'
  if (texto(0, 4) === 'GIF8') return 'image/gif'
  return null
}
