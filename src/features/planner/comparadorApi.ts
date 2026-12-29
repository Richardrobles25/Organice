// RF-025 · Lecturas del comparador. Los precios salen de las mismas funciones que se usan al
// apartar (o del Armador, si se compara para una fiesta): así la cuenta es la misma.
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  anticipoDe,
  calendarioServicio,
  leerApartado,
  type Apartado,
  type TurnoDia,
} from '@/features/bookings/api'
import { cargarFicha, type Ficha } from '@/features/catalog/api'
import { libresDeCategoria } from '@/features/search/api'
import type { Categoria } from '@/features/search/busqueda'
import { plazoVencido } from '@/features/bookings/plazos'
import { leerElegidos, leerEvento, leerOpciones, type Borrador, type Opcion } from './api'
import type { Elegido } from './armador'
import type { Columna, Turno } from './comparador'

export type Pedido = {
  categoria: Categoria
  lista: string[]
  fecha: string
  invitados: number | null
  evento: string | null
}

export type Comparacion = {
  /** La fiesta para la que se compara; `null` si ya no existe o no es suya. */
  fiesta?: Borrador | null
  columnas: Columna[]
}

/** Para leer el precio de una tarifa por persona cuando no se dijo cuántos invitados son. */
export const INVITADOS_BASE = 150

export async function cargarComparacion(
  client: SupabaseClient,
  { categoria, lista, fecha, invitados, evento }: Pedido,
): Promise<Comparacion> {
  if (!evento) {
    const columnas = await Promise.all(
      lista.map((slug) => columnaSuelta(client, slug, categoria, fecha, invitados)),
    )
    return { columnas: columnas.filter((c) => c !== null) }
  }
  const fiesta = await leerEvento(client, evento)
  if (!fiesta) return { fiesta, columnas: [] }
  const completa = Boolean(fiesta.fecha && fiesta.invitados)
  const [opciones, elegidos, fichas] = await Promise.all([
    completa ? leerOpciones(client, evento, categoria) : [],
    leerElegidos(client, evento),
    Promise.all(lista.map((slug) => cargarFicha(client, slug))),
  ])
  return {
    fiesta,
    columnas: fichas
      .map((f, i) => f && columnaDeFiesta(f, lista[i], categoria, opciones, elegidos, completa))
      .filter((c) => c !== null),
  }
}

function base(ficha: Ficha, slug: string, categoria: string, servicio?: string) {
  const s =
    ficha.servicios.find((x) => x.id === servicio) ??
    ficha.servicios.find((x) => x.categoria === categoria)
  if (!s) return null
  return {
    id: ficha.id,
    slug,
    nombre: s.name,
    foto: (ficha.fotos.find((f) => f.serviceId === s.id) ?? ficha.fotos[0])?.url ?? null,
    colonia: ficha.colonia,
    rating: ficha.rating,
    politica: ficha.politicaCancelacion,
    servicio: s,
  }
}

function columnaDeFiesta(
  ficha: Ficha,
  slug: string,
  categoria: string,
  opciones: Opcion[],
  elegidos: Elegido[],
  completa: boolean,
): Columna | null {
  const puesto = elegidos.find((e) => e.provider_slug === slug && e.category_slug === categoria)
  // Las opciones llegan de menor a mayor precio.
  const suyas = opciones.filter((o) => o.provider_slug === slug)
  const opcion = suyas.find((o) => o.service_id === puesto?.service_id) ?? suyas[0]
  const datos = base(ficha, slug, categoria, puesto?.service_id ?? opcion?.service_id)
  if (!datos) return null
  const visible = opcion ?? (puesto?.booking_id ? puesto : undefined)
  return {
    ...datos,
    total: visible?.total ?? null,
    anticipo: visible?.deposit ?? null,
    turnos: completa
      ? opcion
        ? [{ id: opcion.shift_id, nombre: opcion.shift_name, libre: true, total: opcion.total }]
        : []
      : null,
    opcion,
    puesto,
  }
}

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))
/** Minutos que dura un turno; si termina "antes" de empezar, pasa de medianoche. */
const duracion = (t: { start_time: string; end_time: string }) =>
  (minutos(t.end_time) - minutos(t.start_time) + 1440) % 1440 || 1440

async function columnaSuelta(
  client: SupabaseClient,
  slug: string,
  categoria: string,
  fecha: string,
  invitados: number | null,
): Promise<Columna | null> {
  const ficha = await cargarFicha(client, slug)
  const datos = ficha && base(ficha, slug, categoria)
  if (!datos) return null
  if (!fecha) return { ...datos, total: null, anticipo: null, turnos: null }

  // Mismo orden para todos: por hora de inicio y, si empiezan igual, el más corto primero.
  const dia = (await calendarioServicio(client, datos.servicio.id, fecha, fecha))
    // Por horas (RF-067) todavía no se compara: solo los turnos fijos.
    .filter((t): t is TurnoDia & { shift_id: string } => t.day === fecha && t.shift_id !== null)
    .sort((a, b) => a.start_time.localeCompare(b.start_time) || duracion(a) - duracion(b))
  const libres = dia.filter((t) => t.state === 'libre')
  // Si no queda nada libre se lee un turno de todos modos, para poder comparar su precio.
  const porLeer = libres.length ? libres : dia.slice(0, 1)
  const cuentas = new Map<string, Apartado | null>(
    await Promise.all(
      porLeer.map(
        async (t) =>
          [
            t.shift_id,
            await leerApartado(
              client,
              datos.servicio.id,
              t.shift_id,
              fecha,
              invitados ?? INVITADOS_BASE,
            ),
          ] as const,
      ),
    ),
  )
  const turnos: Turno[] = dia.map((t) => ({
    id: t.shift_id,
    nombre: t.shift_name,
    libre: t.state === 'libre',
    sinAbrir: t.state === 'sin_abrir',
    total: cuentas.get(t.shift_id)?.totalPorDia ?? null,
  }))
  // El más barato de los que se leyeron.
  const mejor = [...cuentas.values()]
    .filter((a) => a !== null && a.totalPorDia !== null)
    .sort((a, b) => a!.totalPorDia! - b!.totalPorDia!)[0]
  const total = mejor?.totalPorDia ?? null
  return {
    ...datos,
    turnos,
    total,
    anticipo:
      !mejor || total === null
        ? null
        : plazoVencido(
              { dia: fecha, inicio: mejor.turno.inicio, zona: mejor.proveedor.zona },
              mejor.saldoDias,
            )
          ? total
          : anticipoDe(total, mejor.anticipoPct),
  }
}

// ------------------------------------------------------------ A quién agregar
export type Candidato = {
  slug: string
  nombre: string
  colonia: string | null
  rating: number | null
  capacidad: number | null
  precio: { monto: number; unidad: string } | null
  foto: string | null
  /** `null` si no hay fecha con qué saberlo. */
  libre: boolean | null
}

type FilaServicio = {
  name: string
  capacity_max: number | null
  providers: { slug: string; name: string; colonia: string | null; rating_avg: number | null }
  prices: { amount: number | string; unit: string }[]
  media: { url: string; type: string; moderation_status: string; is_main: boolean }[]
}

/** Todos los negocios publicados de la categoría, diciendo cuáles están libres. */
export async function leerCandidatos(
  client: SupabaseClient,
  categoria: Categoria,
  fecha: string,
  evento: string | null,
): Promise<Candidato[]> {
  const [servicios, libres, opciones] = await Promise.all([
    client
      .from('services')
      .select(
        'name, capacity_max, providers!inner(slug, name, colonia, rating_avg, status), categories!inner(slug), prices(amount, unit), media(url, type, moderation_status, is_main)',
      )
      .eq('active', true)
      .eq('categories.slug', categoria)
      .eq('providers.status', 'aprobado'),
    !evento && fecha ? libresDeCategoria(client, categoria, fecha) : null,
    evento ? leerOpciones(client, evento, categoria) : null,
  ])
  if (servicios.error) throw servicios.error
  const conLugar = evento
    ? new Set(opciones?.map((o) => o.provider_slug))
    : libres && new Set(libres.map((p) => p.slug))

  const negocios = new Map<string, Candidato>()
  for (const f of (servicios.data ?? []) as unknown as FilaServicio[]) {
    const { slug, name, colonia, rating_avg } = f.providers
    const antes = negocios.get(slug)
    const barato = [...f.prices].sort((a, b) => Number(a.amount) - Number(b.amount))[0]
    const precio = barato ? { monto: Number(barato.amount), unidad: barato.unit } : null
    const fotos = f.media.filter((m) => m.type === 'foto' && m.moderation_status === 'aprobado')
    negocios.set(slug, {
      slug,
      // Con un solo servicio en la categoría se enseña su nombre; con varios, el del negocio.
      nombre: antes ? name : f.name,
      colonia,
      rating: rating_avg === null ? null : Number(rating_avg),
      capacidad: Math.max(antes?.capacidad ?? 0, f.capacity_max ?? 0) || null,
      precio:
        antes?.precio && (!precio || antes.precio.monto <= precio.monto) ? antes.precio : precio,
      foto: antes?.foto ?? (fotos.find((m) => m.is_main) ?? fotos[0])?.url ?? null,
      libre: conLugar ? conLugar.has(slug) : null,
    })
  }
  return [...negocios.values()].sort(
    (a, b) =>
      Number(b.libre ?? 0) - Number(a.libre ?? 0) ||
      (b.rating ?? 0) - (a.rating ?? 0) ||
      a.nombre.localeCompare(b.nombre, 'es'),
  )
}
