// Bloque B1 · RF-057, RF-062 y RF-063: funciones `mi_catalogo` y `guardar_servicio`
// (migraciones 20261203000001 y 20261203000005), fotos de cada servicio (tabla `media`) y permisos
// por categoría (`requisitos_servicio`, `guardar_permiso`, …).
import type { SupabaseClient } from '@supabase/supabase-js'
import { rutasDeFoto, urlPublica } from '@/shared/lib/archivos'
import type { Direccion } from './servicio'
import {
  CUOTAS_INICIALES,
  type Cuotas,
  type Tarifa,
  type TipoServicio,
  type Unidad,
} from './catalogo'

/** Publicado, en revisión (pidió publicar y falta aprobar un permiso) o borrador. */
export type EstadoServicio = 'publicado' | 'en_revision' | 'borrador'

export type Servicio = {
  id: string
  estado: EstadoServicio
  /** Lugar del servicio (salones): comparte permisos con los servicios del mismo lugar. */
  lugar: string
  /** La dirección por campos; `null` si se escribió antes de tenerlos. */
  direccion: Direccion | null
  /** Paquetes con otros servicios del negocio y su descuento (1 % a 30 %). */
  paquetes: { servicio: string; descuento: number }[]
  /** Cargos extra con precio fijo; `null` si no se pudieron leer (así no se borran al guardar). */
  extras: Extra[] | null
  /** Respuestas a las preguntas de su categoría ({ alcohol: true }). */
  respuestas: Record<string, boolean>
  creado: string
  nombre: string
  descripcion: string
  tipo: TipoServicio
  categoria: string
  publicado: boolean
  capacidadMax: number | null
  duracionHoras: number | null
  incluye: string[]
  /** El anticipo propio del servicio; `null` = usa el del negocio. */
  anticipoPct: number | null
  exigeAnticipo: boolean | null
  /** El que realmente aplica (propio o del negocio). */
  anticipoPctEfectivo: number
  exigeAnticipoEfectivo: boolean
  /** Días antes del evento en que vence el saldo; `null` = 3. */
  saldoDias: number | null
  /** RF-126 · Renta de varios días seguidos y su descuento. */
  variosDias: VariosDias
  /** RF-067 · `null` = se aparta por sus horarios fijos. */
  porHoras: PorHoras | null
  precioDesde: number | null
  unidad: Unidad | null
  foto: string | null
  tarifas: Tarifa[]
}

/** RF-063 · "Hora extra, $800": lo que el cliente puede agregar al apartar, hasta `maximo` veces. */
export type Extra = { id?: string; nombre: string; precio: number; maximo: number }

/**
 * RF-067 · Por horas: el cliente elige a qué hora empieza, cada `cada` minutos entre `desde` y `hasta`
 * (HH:MM). `entre` son los minutos libres después de cada evento.
 */
export type PorHoras = {
  desde: string
  hasta: string
  entre: number
  /** Cuántos eventos acepta al día; null = sin límite. */
  maximoAlDia: number | null
  cada: number
}

/** `max` 1 = un solo día; `descuento` y `desde` van juntos. */
export type VariosDias = { max: number; descuento: number | null; desde: number | null }

type Fila = {
  id: string
  name: string
  description: string | null
  kind: TipoServicio
  categoria: string
  active: boolean
  capacity_max: number | null
  duration_min: number | null
  included_items: string[]
  deposit_pct: number | null
  requires_deposit: boolean | null
  deposit_pct_efectivo: number
  requires_deposit_efectivo: boolean
  price_from: number | string | null
  price_unit: Unidad | null
  foto: string | null
  estado: EstadoServicio
  place: string | null
  permit_answers: Record<string, boolean> | null
  created_at: string
  direccion: Direccion | null
  paquetes: { servicio: string; descuento: number }[] | null
  tarifas: {
    temporada: string | null
    desde: string | null
    hasta: string | null
    cadaAnio: boolean | null
    dias: number[] | null
    unidad: Unidad
    monto: number | string
  }[]
}

type FilaPlazo = {
  id: string
  balance_due_days: number | null
  multi_day_max: number
  multi_day_discount_pct: number | null
  multi_day_discount_from: number | null
  hourly_start_from: string | null
  hourly_start_until: string | null
  hourly_buffer_min: number
  hourly_max_per_day: number | null
  hourly_step_min: number
}

export async function leerCatalogo(client: SupabaseClient): Promise<Servicio[]> {
  const { data, error } = await client.rpc('mi_catalogo')
  if (error) throw error
  const filas = (data ?? []) as Fila[]
  const ids = filas.map((f) => f.id)
  // Lo que falta se pide a la vez: cada ida y vuelta a la base cuesta cerca de medio segundo.
  const [plazos, extras] = await Promise.all([leerPlazos(client, ids), leerExtras(client, ids)])
  return filas.map((f) => ({
    extras: extras && (extras.get(f.id) ?? []),
    saldoDias: plazos.get(f.id)?.balance_due_days ?? null,
    variosDias: {
      max: plazos.get(f.id)?.multi_day_max ?? 1,
      descuento: plazos.get(f.id)?.multi_day_discount_pct ?? null,
      desde: plazos.get(f.id)?.multi_day_discount_from ?? null,
    },
    porHoras: porHorasDe(plazos.get(f.id)),
    id: f.id,
    estado: f.estado,
    lugar: f.place ?? '',
    direccion: f.direccion ? { ...f.direccion, interior: f.direccion.interior ?? '' } : null,
    paquetes: f.paquetes ?? [],
    respuestas: f.permit_answers ?? {},
    creado: f.created_at,
    nombre: f.name,
    descripcion: f.description ?? '',
    tipo: f.kind,
    categoria: f.categoria,
    publicado: f.active,
    capacidadMax: f.capacity_max,
    duracionHoras: f.duration_min ? f.duration_min / 60 : null,
    incluye: f.included_items ?? [],
    anticipoPct: f.deposit_pct,
    exigeAnticipo: f.requires_deposit,
    anticipoPctEfectivo: f.deposit_pct_efectivo,
    exigeAnticipoEfectivo: f.requires_deposit_efectivo,
    precioDesde: f.price_from === null ? null : Number(f.price_from),
    unidad: f.price_unit,
    foto: f.foto,
    tarifas: f.tarifas.map((t) => ({ ...t, cadaAnio: !!t.cadaAnio, monto: Number(t.monto) })),
  }))
}

const porHorasDe = (x: FilaPlazo | undefined): PorHoras | null =>
  x?.hourly_start_from && x.hourly_start_until
    ? {
        desde: x.hourly_start_from.slice(0, 5),
        hasta: x.hourly_start_until.slice(0, 5),
        entre: x.hourly_buffer_min,
        maximoAlDia: x.hourly_max_per_day,
        cada: x.hourly_step_min,
      }
    : null

/** Regla P05 · El plazo del saldo vive en la tabla del servicio (si falla, se toman 3 días). */
async function leerPlazos(client: SupabaseClient, servicios: string[]) {
  const plazos = new Map<string, FilaPlazo>()
  if (!servicios.length) return plazos
  try {
    const { data } = await client
      .from('services')
      .select(
        'id, balance_due_days, multi_day_max, multi_day_discount_pct, multi_day_discount_from, hourly_start_from, hourly_start_until, hourly_buffer_min, hourly_max_per_day, hourly_step_min',
      )
      .in('id', servicios)
    for (const x of (data ?? []) as FilaPlazo[]) plazos.set(x.id, x)
  } catch {
    // Sin el plazo, el formulario muestra 3 días.
  }
  return plazos
}

/** Los cargos extra de esos servicios, en el orden en que se escribieron; `null` si falla. */
async function leerExtras(client: SupabaseClient, servicios: string[]) {
  const mapa = new Map<string, Extra[]>()
  if (!servicios.length) return mapa
  try {
    const { data, error } = await client
      .from('service_addons')
      .select('id, service_id, name, price, max_quantity')
      .in('service_id', servicios)
      .order('created_at')
    if (error || !data) return null
    for (const x of data) {
      const suyo = { id: x.id, nombre: x.name, precio: Number(x.price), maximo: x.max_quantity }
      mapa.set(x.service_id, [...(mapa.get(x.service_id) ?? []), suyo])
    }
    return mapa
  } catch {
    return null
  }
}

export type DatosServicio = {
  nombre: string
  descripcion: string
  categoria: string
  tipo: TipoServicio
  capacidadMax: number | null
  duracionHoras: number | null
  incluye: string[]
  anticipoPct: number | null
  exigeAnticipo: boolean | null
  /** Regla P05 · Días antes del evento en que vence el saldo (1 a 30). */
  saldoDias?: number
  /** RF-126 · Días seguidos que se puede rentar y su descuento. */
  variosDias?: VariosDias
  /** RF-067 · `null` lo quita (vuelve a sus horarios fijos); sin él, se queda como está. */
  porHoras?: PorHoras | null
  tarifas: Tarifa[]
  /** Respuestas a las preguntas de la categoría y lugar (para los permisos). */
  respuestas?: Record<string, boolean>
  lugar?: string
  /** Si viene, el lugar sale de ella (y los permisos de la dirección vieja pasan a esta). */
  direccion?: Direccion
  paquetes?: { servicio: string; descuento: number }[]
  /** Reemplaza la lista completa; sin él, los extras se quedan como están. */
  extras?: Extra[]
  publicar: boolean
}

/** Crea (`id` vacío) o actualiza un servicio con sus tarifas. Devuelve su id. */
export async function guardarServicio(
  client: SupabaseClient,
  id: string | null,
  d: DatosServicio,
): Promise<string> {
  const { data, error } = await client.rpc('guardar_servicio', {
    p_servicio: id,
    p_datos: {
      nombre: d.nombre,
      descripcion: d.descripcion,
      categoria: d.categoria,
      tipo: d.tipo,
      capacidad_max: d.capacidadMax,
      duracion_horas: d.duracionHoras,
      incluye: d.incluye,
      anticipo_pct: d.anticipoPct,
      exige_anticipo: d.exigeAnticipo,
      publicar: d.publicar,
      ...(d.respuestas ? { respuestas: d.respuestas } : {}),
      ...(d.lugar !== undefined ? { lugar: d.lugar } : {}),
      ...(d.direccion ? { direccion: d.direccion } : {}),
      ...(d.paquetes ? { paquetes: d.paquetes } : {}),
      tarifas: d.tarifas.map((t) => ({
        temporada: t.temporada,
        desde: t.desde,
        hasta: t.hasta,
        cadaAnio: t.cadaAnio,
        dias: t.dias,
        unidad: t.unidad,
        monto: t.monto,
      })),
    },
  })
  if (error) throw error
  // Lo demás se guarda a la vez: cada ida y vuelta a la base cuesta cerca de medio segundo.
  const pendientes = [
    ...(d.saldoDias !== undefined
      ? [client.rpc('fijar_plazo_saldo', { p_servicio: data, p_dias: d.saldoDias })]
      : []),
    ...(d.variosDias !== undefined
      ? [
          client.rpc('fijar_varios_dias', {
            p_servicio: data,
            p_max: d.variosDias.max,
            p_descuento: d.variosDias.descuento,
            p_desde: d.variosDias.desde,
          }),
        ]
      : []),
    // Un servicio nuevo que no es por horas no tiene nada que guardar.
    ...(d.porHoras !== undefined && (id || d.porHoras)
      ? [
          client.rpc('fijar_por_horas', {
            p_servicio: data,
            p_desde: d.porHoras?.desde ?? null,
            p_hasta: d.porHoras?.hasta ?? null,
            p_entre: d.porHoras?.entre ?? 60,
            p_maximo: d.porHoras?.maximoAlDia ?? null,
            p_cada: d.porHoras?.cada ?? 30,
          }),
        ]
      : []),
    // Un servicio nuevo sin extras no tiene nada que guardar.
    ...(d.extras && (id || d.extras.length)
      ? [client.rpc('fijar_extras', { p_servicio: data, p_extras: d.extras })]
      : []),
  ]
  const fallo = (await Promise.all(pendientes)).find((r) => r.error)
  if (fallo?.error) throw fallo.error
  return data as string
}

/** Anticipo por defecto del negocio, para un servicio nuevo. */
export async function anticipoDelNegocio(client: SupabaseClient, negocio: string) {
  const { data, error } = await client
    .from('providers')
    .select('deposit_pct, requires_deposit_to_book')
    .eq('id', negocio)
    .single()
  if (error) throw error
  return { pct: data.deposit_pct as number, exige: data.requires_deposit_to_book as boolean }
}

export type Foto = {
  id: string
  url: string
  principal: boolean
  /** Cocina, Pista de baile… `null` si todavía no tiene. */
  seccion: string | null
  posicion: number
  /** RF-094 · El cliente solo ve las aprobadas. */
  estado: 'pendiente' | 'aprobado' | 'rechazado'
  /** Por qué no se aprobó. */
  nota: string | null
}

export async function fotosDelServicio(client: SupabaseClient, servicio: string): Promise<Foto[]> {
  const { data, error } = await client
    .from('media')
    .select('id, url, is_main, section, position, moderation_status, moderation_note')
    .eq('service_id', servicio)
    .eq('type', 'foto')
    .order('is_main', { ascending: false })
    .order('position')
  if (error) throw error
  return (data ?? []).map((m) => ({
    id: m.id,
    url: m.url,
    principal: m.is_main,
    seccion: m.section,
    posicion: m.position,
    estado: m.moderation_status,
    nota: m.moderation_note,
  }))
}

/** La foto que se ve primero en la búsqueda y en el perfil del servicio. */
export async function hacerPrincipal(client: SupabaseClient, servicio: string, foto: string) {
  const quitar = await client
    .from('media')
    .update({ is_main: false })
    .eq('service_id', servicio)
    .eq('type', 'foto')
    .neq('id', foto)
  if (quitar.error) throw quitar.error
  const { error } = await client.from('media').update({ is_main: true }).eq('id', foto)
  if (error) throw error
}

/** Registra una foto ya subida a `publico/proveedores/<negocio>/servicios/<servicio>/`. */
export async function agregarFoto(
  client: SupabaseClient,
  negocio: string,
  servicio: string,
  ruta: string,
  { principal, posicion, seccion }: Pick<Foto, 'principal' | 'posicion' | 'seccion'>,
) {
  const { error } = await client.from('media').insert({
    provider_id: negocio,
    service_id: servicio,
    type: 'foto',
    url: urlPublica(client, ruta),
    is_main: principal,
    position: posicion,
    section: seccion,
  })
  if (error) throw error
}

/** Guarda la sección y el lugar de las fotos que cambiaron. */
export async function acomodarFotos(client: SupabaseClient, antes: Foto[], ahora: Foto[]) {
  const cambios = ahora.filter((n) => {
    const v = antes.find((x) => x.id === n.id)
    return v?.seccion !== n.seccion || v?.posicion !== n.posicion
  })
  const r = await Promise.all(
    cambios.map((n) =>
      client
        .from('media')
        .update({ section: n.seccion, position: n.posicion })
        .eq('id', n.id)
        .select('id'),
    ),
  )
  for (const { error } of r) if (error) throw error
}

export async function quitarFoto(client: SupabaseClient, foto: Foto) {
  const { error } = await client.from('media').delete().eq('id', foto.id)
  if (error) throw error
  // El archivo también se borra (la ruta va después de "/publico/").
  const ruta = foto.url.split('/publico/')[1]
  if (ruta) await client.storage.from('publico').remove(rutasDeFoto(decodeURIComponent(ruta)))
}

// ============================================================ permisos por servicio (RF-057, RF-062)

export type EstadoPermiso = 'en_revision' | 'aprobado' | 'correcciones'

/** Lo que dice un permiso. Con `titular` y sin `vence`, el documento no vence. */
export type DatosDePermiso = { folio: string | null; titular: string | null; vence: string | null }

export type Requisito = DatosDePermiso & {
  id: string
  codigo: string
  nombre: string
  emisor: string | null
  obligatorio: boolean
  porLugar: boolean
  pregunta: string | null
  permiso: string | null
  ruta: string | null
  archivo: string | null
  estado: EstadoPermiso | null
  nota: string | null
}

/** Lo que pide un servicio según su categoría, sus respuestas y su lugar, con lo ya subido. */
export async function requisitosDelServicio(
  client: SupabaseClient,
  servicio: string,
): Promise<Requisito[]> {
  const { data, error } = await client.rpc('requisitos_servicio', { p_servicio: servicio })
  if (error) throw error
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    codigo: r.codigo as string,
    nombre: r.nombre as string,
    emisor: (r.emisor as string | null) ?? null,
    obligatorio: r.obligatorio as boolean,
    porLugar: r.por_lugar as boolean,
    pregunta: (r.pregunta_clave as string | null) ?? null,
    permiso: (r.permiso as string | null) ?? null,
    ruta: (r.ruta as string | null) ?? null,
    archivo: (r.archivo as string | null) ?? null,
    estado: (r.estado as EstadoPermiso | null) ?? null,
    nota: (r.nota as string | null) ?? null,
    folio: (r.folio as string | null) ?? null,
    titular: (r.titular as string | null) ?? null,
    vence: (r.vence as string | null) ?? null,
  }))
}

export type Pregunta = { clave: string; texto: string }

export async function preguntasDeCategoria(
  client: SupabaseClient,
  categoria: string,
): Promise<Pregunta[]> {
  const { data, error } = await client.rpc('preguntas_categoria', { p_categoria: categoria })
  if (error) throw error
  return (data ?? []) as Pregunta[]
}

/** Lugares que ya usan los servicios del negocio, para reutilizar sus permisos. */
/** Direcciones que el negocio ya usó en otros servicios, para reutilizarlas. */
export async function misDirecciones(
  client: SupabaseClient,
): Promise<{ lugar: string; direccion: Direccion; servicio: string }[]> {
  const { data, error } = await client.rpc('mis_direcciones')
  if (error) throw error
  return ((data ?? []) as { lugar: string; direccion: Direccion; servicio: string }[]).map((d) => ({
    ...d,
    direccion: { ...d.direccion, interior: d.direccion.interior ?? '' },
  }))
}

export const carpetaPermisos = (negocio: string) => `proveedores/${negocio}/documentos/permisos`

/** Registra un permiso ya subido; si reemplaza otro, borra el anterior del cubo privado. */
export async function guardarPermiso(
  client: SupabaseClient,
  servicio: string,
  requisito: string,
  ruta: string,
  archivo: File,
) {
  const { data, error } = await client.rpc('guardar_permiso', {
    p_servicio: servicio,
    p_requisito: requisito,
    p_ruta: ruta,
    p_nombre: archivo.name,
    p_tamano: archivo.size,
  })
  if (error) throw error
  if (data) await client.storage.from('privado').remove([data as string])
}

/** Guarda folio, nombre y vencimiento de un permiso que está en revisión. */
export async function capturarPermiso(
  client: SupabaseClient,
  permiso: string,
  datos: DatosDePermiso,
) {
  const { error } = await client.rpc('datos_permiso', {
    p_permiso: permiso,
    p_folio: datos.folio,
    p_titular: datos.titular,
    p_vence: datos.vence,
  })
  if (error) throw error
}

export async function quitarPermiso(client: SupabaseClient, servicio: string, requisito: string) {
  const { data, error } = await client.rpc('quitar_permiso', {
    p_servicio: servicio,
    p_requisito: requisito,
  })
  if (error) throw error
  if (data) await client.storage.from('privado').remove([data as string])
}

/** Resumen de permisos por categoría (para elegir la categoría de un servicio nuevo). */
export type ResumenPermisos = { obligatorios: number; condicionales: number; opcionales: number }

export async function resumenPermisos(
  client: SupabaseClient,
): Promise<Record<string, ResumenPermisos>> {
  const { data, error } = await client
    .from('permit_requirements')
    .select('required, question_key, categories(slug)')
    .eq('active', true)
  if (error) throw error
  const r: Record<string, ResumenPermisos> = {}
  for (const fila of (data ?? []) as unknown as {
    required: boolean
    question_key: string | null
    categories: { slug: string } | null
  }[]) {
    const slug = fila.categories?.slug
    if (!slug) continue
    r[slug] ??= { obligatorios: 0, condicionales: 0, opcionales: 0 }
    if (fila.question_key) r[slug].condicionales++
    else if (fila.required) r[slug].obligatorios++
    else r[slug].opcionales++
  }
  return r
}

/** Comisión que le toca a este negocio y tarifa de servicio al cliente (`mis_cuotas()`). */
export async function leerCuotas(client: SupabaseClient): Promise<Cuotas> {
  const { data, error } = await client.rpc('mis_cuotas')
  if (error) throw error
  const fila = (
    data as { comision: number; tarifa_servicio: number; tarifa_servicio_activa: boolean }[] | null
  )?.[0]
  if (!fila) return CUOTAS_INICIALES
  return {
    comision: Number(fila.comision),
    tarifaServicio: Number(fila.tarifa_servicio),
    tarifaServicioActiva: !!fila.tarifa_servicio_activa,
  }
}
