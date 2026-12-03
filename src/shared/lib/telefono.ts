// Teléfonos con clave de país. Se guardan en formato internacional (E.164): "+523115550198".
// México va primero y es el de siempre; los demás cubren clientes y proveedores de fuera.

export type Pais = {
  /** Código ISO del país. */
  id: string
  nombre: string
  bandera: string
  /** Clave de país sin "+": 52, 1… */
  clave: string
  /** Dígitos del número sin la clave. */
  digitos: number
  /** Cómo se agrupan los dígitos al escribirlos: [3, 3, 4] → 311 555 0198. */
  grupos: number[]
}

export const PAISES: Pais[] = [
  { id: 'MX', nombre: 'México', bandera: '🇲🇽', clave: '52', digitos: 10, grupos: [3, 3, 4] },
  {
    id: 'US',
    nombre: 'Estados Unidos y Canadá',
    bandera: '🇺🇸',
    clave: '1',
    digitos: 10,
    grupos: [3, 3, 4],
  },
  { id: 'GT', nombre: 'Guatemala', bandera: '🇬🇹', clave: '502', digitos: 8, grupos: [4, 4] },
  { id: 'BZ', nombre: 'Belice', bandera: '🇧🇿', clave: '501', digitos: 7, grupos: [3, 4] },
  { id: 'CO', nombre: 'Colombia', bandera: '🇨🇴', clave: '57', digitos: 10, grupos: [3, 3, 4] },
  { id: 'AR', nombre: 'Argentina', bandera: '🇦🇷', clave: '54', digitos: 10, grupos: [2, 4, 4] },
  { id: 'ES', nombre: 'España', bandera: '🇪🇸', clave: '34', digitos: 9, grupos: [3, 3, 3] },
]

export const MEXICO = PAISES[0]

export type Telefono = { pais: Pais; numero: string }

/** Solo los dígitos, y como máximo los que lleva el país. */
export function limpiarNumero(texto: string, pais: Pais): string {
  return texto.replace(/\D/g, '').slice(0, pais.digitos)
}

/** "3115550198" → "311 555 0198", según los grupos del país (también a medio escribir). */
export function formatearNumero(numero: string, pais: Pais): string {
  const partes: string[] = []
  let i = 0
  for (const largo of pais.grupos) {
    if (i >= numero.length) break
    partes.push(numero.slice(i, i + largo))
    i += largo
  }
  return partes.join(' ')
}

/** El número está completo para su país (y no son todos el mismo dígito, como 0000000000). */
export function numeroCompleto({ pais, numero }: Telefono): boolean {
  return numero.length === pais.digitos && !/^(\d)\1+$/.test(numero)
}

/** "+523115550198" */
export function aInternacional({ pais, numero }: Telefono): string {
  return `+${pais.clave}${numero}`
}

/**
 * Lee un teléfono guardado o pegado: "+52 311 555 0198", "+13055550123" o, sin clave, "311 555
 * 0198" (se toma como de México). Si no se reconoce la clave, queda en México con lo que quepa.
 */
export function leerTelefono(texto: string | null | undefined): Telefono {
  const valor = (texto ?? '').trim()
  const digitos = valor.replace(/\D/g, '')
  if (valor.startsWith('+')) {
    // La clave más larga primero: +502 no debe leerse como +50.
    const pais = [...PAISES]
      .sort((a, b) => b.clave.length - a.clave.length)
      .find((p) => digitos.startsWith(p.clave) && digitos.length - p.clave.length <= p.digitos)
    if (pais) return { pais, numero: digitos.slice(pais.clave.length) }
  }
  // Un número de México de 12 dígitos que empieza con 52 trae la clave sin "+".
  if (digitos.length === 12 && digitos.startsWith('52')) {
    return { pais: MEXICO, numero: digitos.slice(2) }
  }
  return { pais: MEXICO, numero: digitos.slice(0, MEXICO.digitos) }
}
