// RF-085 · Qué se acepta del QR de una constancia fiscal y qué se toma de la página del SAT.

const PAGINA = 'https://siat.sat.gob.mx/app/qr/faces/pages/mobile/validadorqr.jsf'

/**
 * Dirección del SAT que corresponde al QR de una constancia, o null si no lo es. Se arma de nuevo con
 * los dos datos que lleva (folio y RFC): nunca se visita la dirección que venía en el documento.
 */
export function direccionSat(qr: string): string | null {
  let url: URL
  try {
    url = new URL(qr)
  } catch {
    return null
  }
  const p = url.searchParams
  const clave = (p.get('D3') ?? '').toUpperCase()
  if (
    url.origin !== 'https://siat.sat.gob.mx' ||
    url.pathname !== new URL(PAGINA).pathname ||
    p.get('D1') !== '10' ||
    p.get('D2') !== '1' ||
    !/^\d{5,15}_[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/.test(clave)
  )
    return null
  return `${PAGINA}?D1=10&D2=1&D3=${encodeURIComponent(clave)}`
}

export type DatosSat = { rfc: string; nombre: string; situacion: string }

const ENTIDADES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' }
const ACENTOS: Record<string, string> = { acute: '́', tilde: '̃', uml: '̈' }

const texto = (t: string) =>
  t
    .replace(/&#(x?)([\da-f]+);/gi, (_, hex, n) => String.fromCodePoint(parseInt(n, hex ? 16 : 10)))
    .replace(/&([a-z])(acute|tilde|uml);/gi, (_, letra, a) =>
      (letra + ACENTOS[a.toLowerCase()]).normalize('NFC'),
    )
    .replace(/&(amp|quot|apos|lt|gt);/g, (_, e) => ENTIDADES[e])
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Lee la página del SAT. Solo toma RFC, nombre y situación: la página trae también CURP, domicilio,
 * correo y fecha de nacimiento, que no hacen falta y no salen de aquí.
 */
export function leerPaginaSat(html: string): DatosSat | 'no_encontrada' | null {
  // Sus dos respuestas: "No se encontró información…" y "no se le ha emitido su Cédula…".
  if (/No se encontr\S+ informaci|no se le ha emitido/i.test(html)) return 'no_encontrada'
  const datos = new Map<string, string>()
  const renglon = /<span[^>]*>\s*([^<:]+):\s*<\/span>\s*<\/td>\s*<td[^>]*>([^<]*)<\/td>/g
  for (const [, dato, valor] of html.matchAll(renglon)) datos.set(texto(dato), texto(valor))

  const rfc = /El RFC:\s*([A-ZÑ&\d]{12,13})\b/.exec(texto(html.replace(/<[^>]*>/g, ' ')))?.[1]
  const nombre =
    datos.get('Denominación o Razón Social') ||
    ['Nombre', 'Apellido Paterno', 'Apellido Materno']
      .map((d) => datos.get(d))
      .filter(Boolean)
      .join(' ')
  const situacion = datos.get('Situación del contribuyente')
  return rfc && nombre && situacion ? { rfc, nombre, situacion } : null
}
