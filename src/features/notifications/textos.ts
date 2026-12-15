// Qué dice y a dónde lleva cada notificación según su tipo. Los tipos los escribe la base
// (`private.avisar` y las funciones de administración).

export type Notificacion = {
  id: string
  type: string
  data: Record<string, unknown>
  read_at: string | null
  created_at: string
}

type Presentacion = { titulo: string; texto?: string; enlace?: string }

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
    case 'permiso_correcciones':
      return { titulo: `${permiso} necesita correcciones`, texto: dato('nota'), enlace }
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
            texto: `${reserva} se canceló.`,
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
    case 'resena_respondida':
      return { titulo: 'El proveedor respondió tu reseña', enlace: comoCliente }
    default:
      return { titulo: dato('titulo') ?? 'Aviso de ORGANICE', texto: dato('texto'), enlace }
  }
}
