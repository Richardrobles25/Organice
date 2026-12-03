// Bloque B1 · RF-056 · Datos y reglas del paso 1 del registro de proveedor.
import { leerTelefono, numeroCompleto } from '@/shared/lib/telefono'
import type { Negocio } from './api'

export const CATEGORIAS = [
  { slug: 'salones', nombre: 'Salones' },
  { slug: 'catering', nombre: 'Catering' },
  { slug: 'espectaculos', nombre: 'Espectáculos' },
  { slug: 'mobiliario', nombre: 'Mobiliario' },
  { slug: 'decoracion', nombre: 'Decoración' },
  { slug: 'fotografia', nombre: 'Fotografía' },
  { slug: 'pasteleria', nombre: 'Pastelería' },
]

export const MAX_DESCRIPCION = 200

export const VACIO: Negocio = {
  tipoPersona: 'fisica',
  nombre: '',
  categorias: [],
  estado: 'Nayarit',
  municipio: '',
  colonia: '',
  zonaHoraria: 'America/Mazatlan',
  whatsapp: '',
  descripcion: '',
}

export type Errores = Partial<
  Record<'nombre' | 'categorias' | 'municipio' | 'whatsapp' | 'descripcion', string>
>

/** Para "Guardar y salir" basta el nombre; para "Continuar", el negocio completo. */
export function validarNegocio(n: Negocio, completo = true): Errores {
  const e: Errores = {}
  const nombre = n.nombre.trim()
  if (nombre.length < 2) e.nombre = 'Escribe el nombre de tu negocio.'
  else if (nombre.length > 80) e.nombre = 'Usa máximo 80 caracteres.'
  if (!completo) return e
  if (n.categorias.length === 0) e.categorias = 'Elige al menos un tipo de servicio.'
  if (!n.municipio.trim()) e.municipio = 'Escribe el municipio.'
  const tel = leerTelefono(n.whatsapp)
  if (!tel.numero) e.whatsapp = 'Escribe el WhatsApp de tu negocio.'
  else if (!numeroCompleto(tel))
    e.whatsapp = `El número de ${tel.pais.nombre} lleva ${tel.pais.digitos} dígitos.`
  if (n.descripcion.length > MAX_DESCRIPCION)
    e.descripcion = `Usa máximo ${MAX_DESCRIPCION} caracteres.`
  return e
}

/** "¿Cómo ofreces tus servicios?" (Figma · D04 · paso 1). En los dos casos, uno o varios servicios. */
export const TIPOS_PERSONA = [
  {
    valor: 'fisica',
    titulo: 'Por mi cuenta',
    detalle: 'Persona física. Con tu propio RFC; puedes ofrecer uno o varios servicios.',
  },
  {
    valor: 'moral',
    titulo: 'Como empresa',
    detalle:
      'Persona moral. Con acta constitutiva y un representante; también uno o varios servicios.',
  },
] as const
