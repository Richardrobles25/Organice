// Bloque B1 · RF-056 · Datos y reglas del paso 1 del registro de proveedor.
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

export function validarNegocio(n: Negocio): Errores {
  const e: Errores = {}
  const nombre = n.nombre.trim()
  if (nombre.length < 2) e.nombre = 'Escribe el nombre de tu negocio.'
  else if (nombre.length > 80) e.nombre = 'Usa máximo 80 caracteres.'
  if (n.categorias.length === 0) e.categorias = 'Elige al menos una categoría.'
  if (!n.municipio.trim()) e.municipio = 'Escribe el municipio.'
  const digitos = n.whatsapp.replace(/\D/g, '').replace(/^52(?=\d{10}$)/, '')
  if (digitos.length !== 10) e.whatsapp = 'Escribe los 10 dígitos de tu WhatsApp.'
  if (n.descripcion.length > MAX_DESCRIPCION)
    e.descripcion = `Usa máximo ${MAX_DESCRIPCION} caracteres.`
  return e
}
