import { formatDate, formatDateLong, formatDayMonth, todayIn } from '@/shared/lib/formato'

// Qué dice y a dónde lleva cada notificación según su tipo. Los tipos los escribe la base
// (`private.avisar` y las funciones de administración).

export type Notificacion = {
  id: string
  category: 'reservas' | 'mensajes' | 'promociones' | 'sistema'
  type: string
  data: Record<string, unknown>
  read_at: string | null
  created_at: string
}

type Presentacion = { titulo: string; texto?: string; enlace?: string }

/** `hace 2 h`, `ayer`, `hace 2 días`; después de una semana, la fecha. */
export function hace(cuando: string, ahora = new Date()): string {
  const fecha = new Date(cuando)
  const minutos = Math.floor((ahora.getTime() - fecha.getTime()) / 60_000)
  const dias = Math.round((Date.parse(todayIn({}, ahora)) - Date.parse(todayIn({}, fecha))) / 864e5)
  if (minutos < 1) return 'ahora'
  if (minutos < 60) return `hace ${minutos} min`
  if (dias < 1) return `hace ${Math.floor(minutos / 60)} h`
  if (dias === 1) return 'ayer'
  return dias < 7 ? `hace ${dias} días` : formatDate(fecha)
}

export function presentar({ type, data }: Pick<Notificacion, 'type' | 'data'>): Presentacion {
  const dato = (clave: string) =>
    typeof data[clave] === 'string' && data[clave] ? (data[clave] as string) : undefined
  const negocio = dato('negocio') ?? 'Tu negocio'
  const permiso = dato('permiso') ?? 'Tu permiso'
  const reserva = dato('folio') ? `La reserva ${dato('folio')}` : 'Tu reserva'
  const ruta = (base: string) => (dato('reserva') ? `${base}/${dato('reserva')}` : base)
  const comoCliente = ruta('/reservas')
  const comoProveedor = ruta('/proveedor/reservas')
  const enlace = dato('enlace')

  switch (type) {
    case 'negocio_aprobado':
      return {
        titulo: 'Tu negocio fue aprobado',
        texto: `${negocio} ya puede publicar servicios.`,
        enlace,
      }
    case 'negocio_correcciones':
      return { titulo: `${negocio} necesita correcciones`, texto: dato('nota'), enlace }
    case 'negocio_rechazado':
      return { titulo: `No aprobamos ${negocio}`, texto: dato('nota'), enlace }
    case 'permiso_aprobado':
      return { titulo: 'Aprobamos tu permiso', texto: permiso, enlace }
    case 'servicio_aprobado':
      return {
        titulo: 'Aprobamos tu servicio',
        texto: `${dato('servicio') ?? 'Tu servicio'} ya está publicado.`,
        enlace,
      }
    case 'permiso_correcciones':
      return { titulo: `${permiso} necesita correcciones`, texto: dato('nota'), enlace }
    case 'fotos_aprobadas':
      return {
        titulo:
          Number(data.cuantas) === 1
            ? 'Aprobamos tu foto'
            : `Aprobamos ${Number(data.cuantas)} fotos`,
        texto: `${dato('servicio') ?? 'Tu servicio'}: ya las ven tus clientes.`,
        enlace,
      }
    case 'fotos_rechazadas':
      return {
        titulo:
          Number(data.cuantas) === 1
            ? `No aprobamos una foto de ${dato('servicio') ?? 'tu servicio'}`
            : `No aprobamos ${Number(data.cuantas)} fotos de ${dato('servicio') ?? 'tu servicio'}`,
        texto: dato('nota'),
        enlace,
      }
    case 'visita_nueva':
      return {
        titulo: `${dato('cliente') ?? 'Un cliente'} agendó una visita`,
        texto: `${dato('servicio') ?? negocio}, ${cuandoVisita(dato('cuando'))}.`,
        enlace,
      }
    case 'visita_cambiada':
      return {
        titulo: dato('cliente')
          ? `${dato('cliente')} cambió la hora de su visita`
          : `${negocio} cambió la hora de tu visita`,
        texto: `${dato('servicio') ?? negocio}: ahora es el ${cuandoVisita(dato('cuando'))}.`,
        enlace,
      }
    case 'visita_cancelada':
      return {
        titulo: dato('cliente')
          ? `${dato('cliente')} canceló su visita`
          : `${negocio} canceló tu visita`,
        texto: [dato('cuando') && `Era el ${cuandoVisita(dato('cuando'))}`, dato('motivo')]
          .filter(Boolean)
          .join('. '),
        enlace,
      }
    case 'visita_recordatorio':
      return {
        titulo: dato('cliente') ? `Mañana te visita ${dato('cliente')}` : 'Mañana es tu visita',
        texto: `${dato('servicio') ?? negocio}, ${cuandoVisita(dato('cuando'))}.`,
        enlace,
      }
    case 'reserva_nueva':
      return {
        titulo:
          Number(data.reservas) > 1
            ? `Tienes ${Number(data.reservas)} reservas nuevas`
            : 'Tienes una reserva nueva',
        texto: dato('servicio'),
        enlace: '/proveedor/reservas',
      }
    case 'pago_recibido':
      return {
        titulo: 'Recibimos tu pago',
        texto: `${reserva} quedó pagada.`,
        enlace: comoCliente,
      }
    case 'reserva_cancelada':
      return dato('quien') === 'usuario'
        ? {
            titulo: 'El cliente canceló una reserva',
            texto: `${reserva} se canceló.`,
            enlace: comoProveedor,
          }
        : {
            titulo: 'El proveedor canceló tu reserva',
            texto: `${reserva} se canceló. Si ya habías pagado, te devolvemos todo.`,
            enlace: comoCliente,
          }
    case 'reprogramacion_solicitada':
      return {
        titulo: 'Un cliente pide cambiar la fecha',
        texto: `${reserva} espera tu respuesta.`,
        enlace: comoProveedor,
      }
    case 'reprogramacion_respondida':
      return {
        titulo: data.aceptada ? 'Aceptaron tu cambio de fecha' : 'No aceptaron tu cambio de fecha',
        texto: data.aceptada ? `${reserva} ya tiene la nueva fecha.` : `${reserva} sigue igual.`,
        enlace: comoCliente,
      }
    case 'cambio_propuesto':
      return {
        titulo: 'El proveedor propone un cambio',
        texto: `${reserva} espera tu respuesta.`,
        enlace: comoCliente,
      }
    case 'cambio_aceptado':
      return {
        titulo: 'El cliente aceptó tu cambio',
        texto: `${reserva} ya está actualizada.`,
        enlace: comoProveedor,
      }
    case 'cambio_rechazado':
      return {
        titulo: 'El cliente no aceptó tu cambio',
        texto: `${reserva} sigue igual.`,
        enlace: comoProveedor,
      }
    case 'fecha_abierta': {
      const dia = dato('dia')
      const varias = Number(data.fechas) > 1
      return {
        titulo:
          varias || !dia
            ? `${dato('negocio') ?? 'Un proveedor'} ya abrió fechas que esperabas`
            : `${dato('negocio') ?? 'Un proveedor'} ya abrió el ${formatDayMonth(dia)}`,
        texto: 'Apártala pronto: se la queda quien aparte primero.',
        enlace,
      }
    }
    case 'califica_proveedor':
      return {
        titulo: `¿Cómo te fue con ${dato('negocio') ?? 'tu proveedor'}?`,
        texto: 'Escribe tu reseña. Tienes 14 días después de tu evento.',
        enlace: dato('reserva') ? `${comoCliente}/calificar` : comoCliente,
      }
    case 'califica_cliente':
      return {
        titulo: `Califica a ${dato('cliente') ?? 'tu cliente'}`,
        texto: 'Le ayuda a otros proveedores. Tienes 14 días después del evento.',
        enlace: dato('reserva') ? `${comoProveedor}/calificar` : comoProveedor,
      }
    case 'resena_nueva':
      return {
        titulo: `${dato('cliente') ?? 'Un cliente'} te dejó una reseña`,
        texto: 'Ya la puedes leer y responder.',
        enlace: '/proveedor/resenas',
      }
    case 'te_calificaron':
      return {
        titulo: `${dato('negocio') ?? 'Un proveedor'} te calificó`,
        texto: 'Ya cuenta en tu promedio.',
        enlace: '/cuenta',
      }
    case 'resena_respondida':
      return { titulo: 'El proveedor respondió tu reseña', enlace: comoCliente }
    default:
      return { titulo: dato('titulo') ?? 'Aviso de ORGANICE', texto: dato('texto'), enlace }
  }
}

/** `sábado 13 de febrero a las 10:00`, de la fecha y hora local que manda la base. */
function cuandoVisita(cuando?: string) {
  if (!cuando) return ''
  return `${formatDateLong(cuando.slice(0, 10)).replace(/ de \d{4}$/, '')} a las ${cuando.slice(11, 16)}`
}
