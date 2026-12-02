// Testimonios de la tarjeta de registro (RF-043): reseñas reales y publicadas de 4 o 5 estrellas,
// de la función `testimonios` (migración 20261201000003_testimonios.sql).
import type { SupabaseClient } from '@supabase/supabase-js'
import { formatMonthYear } from '@/shared/lib/formato'

export type Testimonio = {
  id: string
  rating: number
  texto: string
  autor: string
  /** "XV años · enero 2027" */
  detalle: string
  /** `true` si viene de una reserva real hecha en la app; las ilustrativas nunca llevan el sello. */
  verificada: boolean
}

/**
 * Mientras no haya reseñas reales publicadas (beta cerrada), la tarjeta muestra estas. Son
 * inventadas: por eso no llevan el sello "Reserva verificada" y dicen "Reseña ilustrativa"; en
 * cuanto exista una reseña real, se muestran solo las reales.
 */
export const ILUSTRATIVOS: Testimonio[] = [
  {
    id: 'ilustrativo-1',
    rating: 5,
    texto:
      'Todo salió como lo acordamos. El jardín se vio hermoso y el equipo estuvo al pendiente toda la noche.',
    autor: 'Andrea M.',
    detalle: 'XV años · enero 2027',
    verificada: false,
  },
  {
    id: 'ilustrativo-2',
    rating: 5,
    texto:
      'Apartamos salón, banquete y fotógrafo el mismo día. Ver solo lo disponible para nuestra fecha nos ahorró semanas de llamadas.',
    autor: 'Luis R.',
    detalle: 'Boda · febrero 2027',
    verificada: false,
  },
  {
    id: 'ilustrativo-3',
    rating: 4,
    texto:
      'El pastel llegó a tiempo y tal cual la foto. Pagar el anticipo por OXXO fue muy fácil y todo quedó en la app.',
    autor: 'Mariana G.',
    detalle: 'Cumpleaños · marzo 2027',
    verificada: false,
  },
  {
    id: 'ilustrativo-4',
    rating: 5,
    texto:
      'El mobiliario y la decoración quedaron preciosos. Por el chat resolvimos cada detalle sin salir de casa.',
    autor: 'Jorge P.',
    detalle: 'Bautizo · abril 2027',
    verificada: false,
  },
]

type Fila = {
  id: string
  rating: number
  comment: string
  author: string
  event_type: string | null
  event_date: string | null
}

/** Reseñas reales; si no hay ninguna o falla la consulta, las ilustrativas. */
export async function cargarTestimonios(client: SupabaseClient): Promise<Testimonio[]> {
  let filas: Fila[] = []
  try {
    const { data, error } = await client.rpc('testimonios', { p_limite: 6 })
    if (error) return ILUSTRATIVOS
    filas = (data ?? []) as Fila[]
  } catch {
    return ILUSTRATIVOS
  }
  if (filas.length === 0) return ILUSTRATIVOS
  return filas.map((f) => ({
    id: f.id,
    rating: f.rating,
    texto: f.comment.trim(),
    autor: f.author,
    detalle: [f.event_type, f.event_date && formatMonthYear(f.event_date)]
      .filter(Boolean)
      .join(' · '),
    verificada: true,
  }))
}
