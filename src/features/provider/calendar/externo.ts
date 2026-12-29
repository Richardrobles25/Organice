// RF-066 · El calendario que el proveedor ya usa: su enlace, los conectados y la función de servidor
// `calendario-externo` (20270101000001_calendario_externo.sql).
import type { SupabaseClient } from '@supabase/supabase-js'
import { aError } from '@/features/bookings/api'

export type CalendarioExterno = {
  id: string
  nombre: string
  /** "calendar.google.com": la dirección completa es privada y no sale de la base. */
  sitio: string
  servicioId: string | null
  /** Si cierran también los días que su calendario marca como "Disponible". */
  diasLibres: boolean
  actualizado: string | null
  /** Por qué no se pudo leer la última vez. */
  error: string | null
  ocupados: number
}
export type Conectados = {
  calendarios: CalendarioExterno[]
  /** Reservas de ORGANICE a la misma hora que algo de su calendario. */
  choques: { id: string; folio: string; dia: string }[]
}
export type Enlace = { clave: string; leido: string | null }

export const MAX_CALENDARIOS = 5

async function rpc<T>(client: SupabaseClient, nombre: string, args: Record<string, unknown>) {
  const { data, error } = await client.rpc(nombre, args)
  if (error) throw aError(error)
  return data as T
}

export const leerConectados = (client: SupabaseClient, negocio: string) =>
  rpc<Conectados>(client, 'mis_calendarios_externos', { p_provider: negocio })

/** Con `nuevo`, el de antes deja de servir. */
export const leerEnlace = (client: SupabaseClient, negocio: string, nuevo = false) =>
  rpc<Enlace>(client, 'enlace_calendario', { p_provider: negocio, p_nuevo: nuevo })

export const quitarCalendario = (client: SupabaseClient, id: string) =>
  rpc<null>(client, 'quitar_calendario_externo', { p_id: id })

export type Opciones = { nombre: string; servicio: string | null; diasLibres: boolean }
export const cambiarCalendario = (client: SupabaseClient, id: string, o: Opciones) =>
  rpc<null>(client, 'cambiar_calendario_externo', {
    p_id: id,
    p_nombre: o.nombre,
    p_servicio: o.servicio,
    p_dias_libres: o.diasLibres,
  })

/** Lo que se le dice al proveedor cuando su calendario no se pudo leer. */
export const MOTIVOS: Record<string, string> = {
  enlace_invalido: 'Ese enlace no está completo. Cópialo otra vez, desde “https” o “webcal”.',
  es_de_organice: 'Ese es el enlace de ORGANICE. Pega aquí el de tu otro calendario.',
  no_es_calendario:
    'Ese enlace abre una página, no un calendario. Busca el que termina en “.ics” o el que da tu iPhone.',
  no_encontrado: 'Ese enlace ya no existe o lo cambiaste. Cópialo otra vez.',
  privado: 'Tu calendario no nos deja leerlo. Usa la dirección secreta o hazlo público.',
  muy_grande: 'Ese calendario es demasiado grande. Usa uno solo para tus eventos.',
  sin_respuesta: 'Tu calendario no respondió. Inténtalo de nuevo en unos minutos.',
}
export const motivo = (codigo: string | null | undefined) =>
  MOTIVOS[codigo ?? ''] ?? 'No pudimos leer tu calendario. Inténtalo de nuevo.'

async function servidor(client: SupabaseClient, body: Record<string, unknown>) {
  const { error } = await client.functions.invoke('calendario-externo', { body })
  if (!error) return
  const respuesta = (error as { context?: unknown }).context
  const detalle =
    respuesta instanceof Response
      ? ((await respuesta.json().catch(() => null)) as { code?: string; mensaje?: string } | null)
      : null
  throw new Error(detalle?.mensaje ?? motivo(detalle?.code))
}

/** Lo lee primero: si no se entiende, no se conecta y dice por qué. */
export const conectarCalendario = (
  client: SupabaseClient,
  negocio: string,
  direccion: string,
  o: Opciones,
) => servidor(client, { accion: 'conectar', negocio, direccion, ...o })

export const actualizarCalendario = (client: SupabaseClient, id: string) =>
  servidor(client, { accion: 'actualizar', id })

// ------------------------------------------------------------ El enlace de su agenda
export const direccionAgenda = (clave: string) =>
  `${import.meta.env.VITE_SUPABASE_URL ?? ''}/functions/v1/calendario-externo/${clave}.ics`
export const paraApple = (direccion: string) => direccion.replace(/^https?:/, 'webcal:')
export const paraGoogle = (direccion: string) =>
  `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(paraApple(direccion))}`

// ------------------------------------------------------------ De dónde se copia
export type Programa = 'google' | 'iphone' | 'outlook' | 'otro'
export const PROGRAMAS: { id: Programa; texto: string; nombre: string; pasos: string[] }[] = [
  {
    id: 'google',
    texto: 'Google',
    nombre: 'Google',
    pasos: [
      'En una computadora, abre Google Calendar y entra a Configuración.',
      'A la izquierda, toca el nombre de tu calendario.',
      'Baja hasta “Dirección secreta en formato iCal” y cópiala.',
    ],
  },
  {
    id: 'iphone',
    texto: 'iPhone',
    nombre: 'iPhone',
    pasos: [
      'En la app Calendario, toca “Calendarios” y luego la ⓘ junto al tuyo.',
      'Activa “Calendario público” y toca “Compartir enlace”.',
      'Elige “Copiar”. Quien tenga ese enlace puede ver tu calendario: no lo compartas.',
    ],
  },
  {
    id: 'outlook',
    texto: 'Outlook',
    nombre: 'Outlook',
    pasos: [
      'En outlook.com, abre Configuración, Calendario y “Calendarios compartidos”.',
      'En “Publicar un calendario”, elige el tuyo y toca Publicar.',
      'Copia el enlace ICS.',
    ],
  },
  {
    id: 'otro',
    texto: 'Otro',
    nombre: 'Mi calendario',
    pasos: ['Busca en tu calendario la opción de compartir o exportar por iCal y copia el enlace.'],
  },
]
