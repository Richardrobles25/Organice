// Bloque B1 · RF-056: de dónde es el negocio y qué zona horaria usa su agenda (regla de CLAUDE.md:
// la agenda del proveedor usa la zona de su negocio, `providers.time_zone`).
import type { MexicoTimeZone } from '@/shared/lib/formato'

/** Los 32 estados con la zona horaria de la mayor parte de su territorio. */
export const ESTADOS: { nombre: string; zona: MexicoTimeZone }[] = [
  { nombre: 'Aguascalientes', zona: 'America/Mexico_City' },
  { nombre: 'Baja California', zona: 'America/Tijuana' },
  { nombre: 'Baja California Sur', zona: 'America/Mazatlan' },
  { nombre: 'Campeche', zona: 'America/Merida' },
  { nombre: 'Chiapas', zona: 'America/Mexico_City' },
  { nombre: 'Chihuahua', zona: 'America/Chihuahua' },
  { nombre: 'Ciudad de México', zona: 'America/Mexico_City' },
  { nombre: 'Coahuila', zona: 'America/Monterrey' },
  { nombre: 'Colima', zona: 'America/Mexico_City' },
  { nombre: 'Durango', zona: 'America/Monterrey' },
  { nombre: 'Estado de México', zona: 'America/Mexico_City' },
  { nombre: 'Guanajuato', zona: 'America/Mexico_City' },
  { nombre: 'Guerrero', zona: 'America/Mexico_City' },
  { nombre: 'Hidalgo', zona: 'America/Mexico_City' },
  { nombre: 'Jalisco', zona: 'America/Mexico_City' },
  { nombre: 'Michoacán', zona: 'America/Mexico_City' },
  { nombre: 'Morelos', zona: 'America/Mexico_City' },
  { nombre: 'Nayarit', zona: 'America/Mazatlan' },
  { nombre: 'Nuevo León', zona: 'America/Monterrey' },
  { nombre: 'Oaxaca', zona: 'America/Mexico_City' },
  { nombre: 'Puebla', zona: 'America/Mexico_City' },
  { nombre: 'Querétaro', zona: 'America/Mexico_City' },
  { nombre: 'Quintana Roo', zona: 'America/Cancun' },
  { nombre: 'San Luis Potosí', zona: 'America/Mexico_City' },
  { nombre: 'Sinaloa', zona: 'America/Mazatlan' },
  { nombre: 'Sonora', zona: 'America/Hermosillo' },
  { nombre: 'Tabasco', zona: 'America/Mexico_City' },
  { nombre: 'Tamaulipas', zona: 'America/Monterrey' },
  { nombre: 'Tlaxcala', zona: 'America/Mexico_City' },
  { nombre: 'Veracruz', zona: 'America/Mexico_City' },
  { nombre: 'Yucatán', zona: 'America/Merida' },
  { nombre: 'Zacatecas', zona: 'America/Mexico_City' },
]

/**
 * Municipios con otra hora que el resto de su estado. Si la app se equivoca, el proveedor la cambia
 * a mano en el mismo formulario.
 */
const EXCEPCIONES: Record<string, Record<string, MexicoTimeZone>> = {
  nayarit: { 'bahia de banderas': 'America/Bahia_Banderas' },
  chihuahua: {
    juarez: 'America/Ciudad_Juarez',
    'ciudad juarez': 'America/Ciudad_Juarez',
    guadalupe: 'America/Ciudad_Juarez',
    'praxedis g. guerrero': 'America/Ciudad_Juarez',
    ojinaga: 'America/Ojinaga',
    'manuel benavides': 'America/Ojinaga',
    'coyame del sotol': 'America/Ojinaga',
  },
  tamaulipas: {
    matamoros: 'America/Matamoros',
    'nuevo laredo': 'America/Matamoros',
    reynosa: 'America/Matamoros',
    'rio bravo': 'America/Matamoros',
    'valle hermoso': 'America/Matamoros',
    camargo: 'America/Matamoros',
    mier: 'America/Matamoros',
    'miguel aleman': 'America/Matamoros',
    'gustavo diaz ordaz': 'America/Matamoros',
    guerrero: 'America/Matamoros',
  },
  coahuila: {
    acuna: 'America/Matamoros',
    'piedras negras': 'America/Matamoros',
  },
}

const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')

/** Zona horaria del negocio según su estado y municipio. */
export function zonaHoraria(estado: string, municipio: string): MexicoTimeZone {
  const clave = normalizar(estado)
  const excepcion = EXCEPCIONES[clave]?.[normalizar(municipio)]
  if (excepcion) return excepcion
  return ESTADOS.find((e) => normalizar(e.nombre) === clave)?.zona ?? 'America/Mexico_City'
}
