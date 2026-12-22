// Bloque B1 · RF-059 y RF-060: perfil del negocio (la marca) y galería de sus servicios. Cada
// campo es una columna existente (tabla campo → columna en la especificación, RF-059):
// providers (nombre, descripción, historia, año, ubicación), provider_contacts (WhatsApp,
// teléfono, correo, redes) y media (logo y portada con `section`; fotos de cada servicio).
import type { SupabaseClient } from '@supabase/supabase-js'
import { urlPublica } from '@/shared/lib/archivos'

export type Redes = { instagram?: string; facebook?: string; tiktok?: string }

export type Perfil = {
  nombre: string
  descripcion: string
  historia: string
  anio: string
  estado: string
  municipio: string
  colonia: string
  /** Radio de servicio en kilómetros (para quien va al evento: taquizas, mobiliario…). */
  cobertura: string
  whatsapp: string
  telefono: string
  correo: string
  redes: Redes
}

export type ImagenNegocio = { id: string; url: string }

export async function leerPerfil(client: SupabaseClient, negocio: string) {
  const [p, c, m] = await Promise.all([
    client
      .from('providers')
      .select(
        'slug, name, description, history, founded_year, state, municipality, colonia, coverage_km',
      )
      .eq('id', negocio)
      .single(),
    client
      .from('provider_contacts')
      .select('whatsapp, phone, email, social')
      .eq('provider_id', negocio)
      .maybeSingle(),
    client
      .from('media')
      .select('id, url, section')
      .eq('provider_id', negocio)
      .is('service_id', null)
      .in('section', ['logo', 'portada']),
  ])
  if (p.error) throw p.error
  const social = (c.data?.social ?? {}) as Redes
  const perfil: Perfil = {
    nombre: p.data.name ?? '',
    descripcion: p.data.description ?? '',
    historia: p.data.history ?? '',
    anio: p.data.founded_year ? String(p.data.founded_year) : '',
    estado: p.data.state ?? '',
    municipio: p.data.municipality ?? '',
    colonia: p.data.colonia ?? '',
    cobertura: p.data.coverage_km ? String(p.data.coverage_km) : '',
    whatsapp: c.data?.whatsapp ?? '',
    telefono: c.data?.phone ?? '',
    correo: c.data?.email ?? '',
    redes: social,
  }
  const img = (seccion: string) => {
    const x = (m.data ?? []).find((f) => f.section === seccion)
    return x ? { id: x.id as string, url: x.url as string } : null
  }
  return { perfil, slug: p.data.slug as string, logo: img('logo'), portada: img('portada') }
}

export async function guardarPerfil(client: SupabaseClient, negocio: string, p: Perfil) {
  const anio = p.anio ? Number(p.anio) : null
  const { error } = await client
    .from('providers')
    .update({
      name: p.nombre.trim(),
      description: p.descripcion.trim() || null,
      history: p.historia.trim() || null,
      founded_year: anio,
      colonia: p.colonia.trim() || null,
      coverage_km: p.cobertura ? Number(p.cobertura) : null,
    })
    .eq('id', negocio)
  if (error) throw error
  const redes = Object.fromEntries(
    Object.entries(p.redes).filter(([, v]) => v && v.trim()),
  ) as Redes
  const contacto = {
    whatsapp: p.whatsapp || null,
    phone: p.telefono.trim() || null,
    email: p.correo.trim() || null,
    social: redes,
  }
  // Actualizar la fila que creó el registro; insertarla solo si no existe (sin tocar provider_id).
  const { data: hecho, error: e2 } = await client
    .from('provider_contacts')
    .update(contacto)
    .eq('provider_id', negocio)
    .select('provider_id')
  if (e2) throw e2
  if (!hecho?.length) {
    const { error: e3 } = await client
      .from('provider_contacts')
      .insert({ provider_id: negocio, ...contacto })
    if (e3) throw e3
  }
}

/** Pone el logo o la portada (reemplaza el anterior). */
export async function ponerImagen(
  client: SupabaseClient,
  negocio: string,
  seccion: 'logo' | 'portada',
  url: string,
) {
  await client
    .from('media')
    .delete()
    .eq('provider_id', negocio)
    .is('service_id', null)
    .eq('section', seccion)
  const { error } = await client.from('media').insert({
    provider_id: negocio,
    type: 'foto',
    url,
    section: seccion,
    is_main: true,
    position: 0,
  })
  if (error) throw error
}

/**
 * Quita el logo o la portada. El archivo se queda: la portada puede ser la foto de un servicio, y así
 * se puede deshacer.
 */
export async function quitarImagen(
  client: SupabaseClient,
  negocio: string,
  seccion: 'logo' | 'portada',
) {
  const { error } = await client
    .from('media')
    .delete()
    .eq('provider_id', negocio)
    .is('service_id', null)
    .eq('section', seccion)
  if (error) throw error
}

export const urlDe = urlPublica

// ============================================================ galería (fotos de los servicios)
export type FotoDeServicio = { id: string; url: string; principal: boolean }
export type GrupoGaleria = { servicio: string; nombre: string; fotos: FotoDeServicio[] }

export async function leerGaleria(
  client: SupabaseClient,
  negocio: string,
): Promise<GrupoGaleria[]> {
  const [s, m] = await Promise.all([
    client
      .from('services')
      .select('id, name, created_at')
      .eq('provider_id', negocio)
      .order('created_at'),
    client
      .from('media')
      .select('id, url, is_main, service_id, position')
      .eq('provider_id', negocio)
      .eq('type', 'foto')
      .not('service_id', 'is', null)
      .order('position'),
  ])
  if (s.error) throw s.error
  if (m.error) throw m.error
  return (s.data ?? []).map((x) => ({
    servicio: x.id as string,
    nombre: x.name as string,
    fotos: (m.data ?? [])
      .filter((f) => f.service_id === x.id)
      .map((f) => ({ id: f.id as string, url: f.url as string, principal: !!f.is_main })),
  }))
}
