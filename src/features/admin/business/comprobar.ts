// Bloque B1 · RF-085 · Comprobaciones gratis de los documentos: nombre, enlace del QR y RFC. Ayudan a
// encontrar lo que no cuadra; ninguna prueba que un documento sea auténtico.

/** Documentos del negocio que tienen algo que comprobar. */
export const SE_COMPRUEBA = ['identificacion', 'constancia_fiscal', 'comprobante_domicilio']

/** Sin acentos ni mayúsculas, para buscar y comparar. */
export const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const IGNORAR = new Set('de del la las el los y sa cv sc sapi rl s a c v r l'.split(' '))

const palabras = (t: string) =>
  normalizar(t)
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !IGNORAR.has(p))

/**
 * ¿Es el mismo nombre, aunque uno venga más completo? "Carmen López" y "LÓPEZ GARCÍA CARMEN" sí;
 * una sola palabra en común no basta.
 */
export function mismoNombre(a: string, b: string): boolean {
  const [corto, largo] = [palabras(a), palabras(b)].sort((x, y) => x.length - y.length)
  if (!corto.length || (corto.length === 1 && largo.length > 1)) return false
  return corto.every((p) => largo.includes(p))
}

/** Cuántas letras cambian de una palabra a otra. */
function distancia(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i]
    for (let j = 1; j <= b.length; j++)
      nueva[j] = Math.min(
        nueva[j - 1] + 1,
        fila[j] + 1,
        fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    fila = nueva
  }
  return fila[b.length]
}

/**
 * Como `mismoNombre`, para un nombre leído de una foto: perdona una letra mal leída por palabra (dos
 * en las largas).
 */
export function casiMismoNombre(leido: string, b: string): boolean {
  const suyas = palabras(b)
  const corregido = palabras(leido).map(
    (p) => suyas.find((x) => distancia(p, x) <= (x.length >= 7 ? 2 : x.length >= 4 ? 1 : 0)) ?? p,
  )
  return mismoNombre(corregido.join(' '), b)
}

export type EnlaceQr =
  | { tipo: 'oficial'; sitio: string; url: string }
  | { tipo: 'ajeno'; sitio: string }
  | { tipo: 'texto'; texto: string }

/** A dónde lleva un QR. Oficial = https en gob.mx (SAT, COFEPRIS, estados, municipios) o ine.mx. */
export function leerEnlace(contenido: string): EnlaceQr {
  const texto = contenido.trim()
  let url: URL
  try {
    url = new URL(/^www\./i.test(texto) ? `https://${texto}` : texto)
  } catch {
    return { tipo: 'texto', texto }
  }
  if (!/^https?:$/.test(url.protocol)) return { tipo: 'texto', texto }
  const sitio = url.hostname.toLowerCase()
  const oficial =
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.port &&
    /(^|\.)(gob|ine)\.mx$/.test(sitio)
  return oficial ? { tipo: 'oficial', sitio, url: url.href } : { tipo: 'ajeno', sitio }
}

const VALORES = '0123456789ABCDEFGHIJKLMN&OPQRSTUVWXYZ Ñ'

/** Revisa cómo está escrito un RFC (letras, fecha y dígito final). No dice si existe en el SAT. */
export function revisarRfc(entrada: string, persona: 'fisica' | 'moral'): string | null {
  const rfc = entrada.toUpperCase().replace(/[\s-]/g, '')
  const largo = persona === 'moral' ? 12 : 13
  if (rfc.length !== largo)
    return `El RFC de una ${persona === 'moral' ? 'empresa' : 'persona física'} lleva ${largo} caracteres; este tiene ${rfc.length}.`
  const partes = /^([A-ZÑ&]{3,4})(\d{2})(\d{2})(\d{2})[A-Z\d]{2}[\dA]$/.exec(rfc)
  if (!partes) return 'No tiene la forma de un RFC. Revisa que esté completo.'
  const [mes, dia] = [Number(partes[3]), Number(partes[4])]
  // 2000 es bisiesto: acepta 29 de febrero, que es lo único que cambia con el año.
  if (mes < 1 || mes > 12 || dia < 1 || dia > new Date(Date.UTC(2000, mes, 0)).getUTCDate())
    return 'La fecha dentro del RFC no existe.'
  const suma = [...rfc.slice(0, -1).padStart(12, ' ')].reduce(
    (t, letra, i) => t + VALORES.indexOf(letra) * (13 - i),
    0,
  )
  const resto = 11 - (suma % 11)
  const digito = resto === 11 ? '0' : resto === 10 ? 'A' : String(resto)
  return digito === rfc.at(-1)
    ? null
    : 'El último carácter no cuadra con los demás. Puede ser un error al copiarlo.'
}

/** El mismo día de hace `meses` meses (`AAAA-MM-DD`); si no existe, el último de ese mes. */
export function haceMeses(hoy: string, meses: number): string {
  const [y, m, d] = hoy.split('-').map(Number)
  const ultimo = new Date(Date.UTC(y, m - meses, 0))
  ultimo.setUTCDate(Math.min(d, ultimo.getUTCDate()))
  return ultimo.toISOString().slice(0, 10)
}

/** ¿El QR es el de una constancia de situación fiscal? El servidor lo vuelve a revisar completo. */
export const esConstanciaSat = (url: string) =>
  url.startsWith('https://siat.sat.gob.mx/app/qr/') && /[?&]D1=10&D2=1&D3=/.test(url)

/** La misma dirección que lleva el QR, armada con los dos datos impresos en la constancia. */
export const direccionConstancia = (idCif: string, rfc: string) =>
  `https://siat.sat.gob.mx/app/qr/faces/pages/mobile/validadorqr.jsf?D1=10&D2=1&D3=${idCif}_${encodeURIComponent(rfc)}`
