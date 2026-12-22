/**
 * RF-127 · Dirección del perfil de un negocio: la de su ficha, sin servicio ni categoría. Conserva la
 * fecha y los invitados que se buscaban y, desde el Armador, la fiesta.
 */
export function aPerfil(
  slug: string,
  datos: { fecha?: string; invitados?: number | null; evento?: string | null } = {},
): string {
  const p = new URLSearchParams()
  if (datos.fecha) p.set('fecha', datos.fecha)
  if (datos.invitados) p.set('invitados', String(datos.invitados))
  if (datos.evento) p.set('evento', datos.evento)
  return `/negocio/${slug}${p.size ? `?${p}` : ''}`
}
