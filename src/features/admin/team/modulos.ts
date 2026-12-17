// Pieza 1.11 · Los módulos del panel del equipo: a qué grupo del menú lateral pertenece cada uno, a
// dónde lleva y qué permiso pide. Los que dependen de bloques que todavía no existen llevan a una
// página que dice qué bloque los trae (diseño completo en Figma: "EQUIPO INTERNO").
import { puede, type Permisos } from './api'

export type Modulo = {
  id: string
  label: string
  href: string
  grupo: string
  ver: (p: Permisos) => boolean
  /** Número junto al nombre en el menú. */
  cuenta?: 'solicitudes' | 'permisos' | 'fotos' | 'bandeja'
}

const p = (permiso: string) => (x: Permisos) => puede(x, permiso)
const alguno =
  (...permisos: string[]) =>
  (x: Permisos) =>
    permisos.some((q) => puede(x, q))

export const esDueno = (x: Permisos) => x.roles.includes('dueno')

/** Cómo se llama el inicio de cada rol (Bandeja para Soporte, Resumen para Finanzas). */
export function nombreInicio(x: Permisos) {
  if (esDueno(x)) return 'Inicio'
  if (puede(x, 'aprobar_negocios')) return 'Bandeja'
  return 'Resumen'
}

const pendiente = (id: string) => `/admin/pendiente/${id}`

export const MODULOS: Modulo[] = [
  {
    id: 'inicio',
    label: 'Inicio',
    href: '/admin/inicio',
    grupo: 'Trabajo',
    ver: () => true,
    cuenta: 'bandeja',
  },
  {
    id: 'analiticas',
    label: 'Analíticas',
    href: pendiente('analiticas'),
    grupo: 'Trabajo',
    ver: esDueno,
  },
  {
    id: 'solicitudes',
    label: 'Solicitudes',
    href: '/admin/solicitudes',
    grupo: 'Negocios',
    ver: p('aprobar_negocios'),
    cuenta: 'solicitudes',
  },
  {
    id: 'permisos',
    label: 'Permisos',
    href: '/admin/permisos',
    grupo: 'Negocios',
    ver: p('aprobar_negocios'),
    cuenta: 'permisos',
  },
  {
    id: 'negocios',
    label: 'Negocios',
    href: '/admin/negocios',
    grupo: 'Negocios',
    ver: alguno('aprobar_negocios', 'ver_dinero'),
  },
  {
    id: 'usuarios',
    label: 'Usuarios',
    href: pendiente('usuarios'),
    grupo: 'Clientes',
    ver: p('atender_clientes'),
  },
  {
    id: 'casos',
    label: 'Casos',
    href: '/admin/casos',
    grupo: 'Clientes',
    ver: p('atender_casos'),
  },
  {
    id: 'privacidad',
    label: 'Privacidad',
    href: '/admin/privacidad',
    grupo: 'Clientes',
    ver: p('atender_privacidad'),
  },

  {
    id: 'reservas',
    label: 'Reservas',
    href: pendiente('reservas'),
    grupo: 'Clientes',
    ver: p('atender_clientes'),
  },
  {
    id: 'disputas',
    label: 'Disputas',
    href: pendiente('disputas'),
    grupo: 'Clientes',
    ver: p('leer_disputas'),
  },
  {
    id: 'resenas',
    label: 'Reseñas reportadas',
    href: pendiente('resenas'),
    grupo: 'Contenido',
    ver: p('moderar'),
  },
  {
    id: 'contacto',
    label: 'Intentos de contacto',
    href: '/admin/intentos-de-contacto',
    grupo: 'Contenido',
    ver: p('moderar'),
  },
  {
    id: 'denuncias',
    label: 'Reportes de usuarios',
    href: '/admin/reportes-usuarios',
    grupo: 'Contenido',
    ver: p('moderar'),
  },
  {
    id: 'fotos',
    label: 'Fotos',
    href: '/admin/fotos',
    grupo: 'Contenido',
    ver: p('moderar'),
    cuenta: 'fotos',
  },
  {
    id: 'categorias',
    label: 'Categorías y banners',
    href: pendiente('categorias'),
    grupo: 'Contenido',
    ver: p('editar_contenido'),
  },
  {
    id: 'requisitos',
    label: 'Requisitos de permisos',
    href: pendiente('requisitos'),
    grupo: 'Contenido',
    ver: p('editar_contenido'),
  },
  {
    id: 'movimientos',
    label: 'Movimientos',
    href: pendiente('movimientos'),
    grupo: 'Dinero',
    ver: p('ver_dinero'),
  },
  {
    id: 'reembolsos',
    label: 'Reembolsos',
    href: pendiente('reembolsos'),
    grupo: 'Dinero',
    ver: alguno('reembolsar', 'solicitar_reembolsos'),
  },
  {
    id: 'pagos',
    label: 'Pagos a proveedores',
    href: pendiente('pagos'),
    grupo: 'Dinero',
    ver: p('ver_dinero'),
  },
  {
    id: 'problemas',
    label: 'Problemas de cobro',
    href: pendiente('problemas'),
    grupo: 'Dinero',
    ver: p('ver_dinero'),
  },
  {
    id: 'multas',
    label: 'Multas',
    href: pendiente('multas'),
    grupo: 'Dinero',
    ver: p('ver_dinero'),
  },
  {
    id: 'facturas',
    label: 'Facturas de ORGANICE',
    href: pendiente('facturas'),
    grupo: 'Documentos',
    ver: p('ver_dinero'),
  },
  {
    id: 'reportes',
    label: 'Reportes',
    href: pendiente('reportes'),
    grupo: 'Documentos',
    ver: p('ver_dinero'),
  },
  {
    id: 'cupones',
    label: 'Cupones',
    href: pendiente('cupones'),
    grupo: 'Promociones',
    ver: alguno('cupones', 'atender_clientes'),
  },
  {
    id: 'configuracion',
    label: 'Configuración',
    href: '/admin/configuracion',
    grupo: 'Plataforma',
    ver: alguno('configurar', 'ver_dinero'),
  },
  {
    id: 'interruptores',
    label: 'Interruptores',
    href: '/admin/interruptores',
    grupo: 'Plataforma',
    ver: p('configurar'),
  },
  {
    id: 'avisos',
    label: 'Avisos',
    href: '/admin/avisos',
    grupo: 'Plataforma',
    ver: p('mandar_avisos'),
  },
  {
    id: 'equipo',
    label: 'Equipo',
    href: '/admin/equipo',
    grupo: 'Gobierno',
    ver: p('gestionar_equipo'),
  },
  {
    id: 'bitacora',
    label: 'Bitácora',
    href: '/admin/bitacora',
    grupo: 'Gobierno',
    ver: alguno('ver_bitacora', 'ver_bitacora_dinero'),
  },
]

export const GRUPOS = [
  'Trabajo',
  'Negocios',
  'Clientes',
  'Contenido',
  'Dinero',
  'Documentos',
  'Promociones',
  'Plataforma',
  'Gobierno',
]

/** Los módulos que ve un rol, por grupo y en orden. */
export function menuDe(x: Permisos) {
  return GRUPOS.map((g) => ({
    grupo: g,
    modulos: MODULOS.filter((m) => m.grupo === g && m.ver(x)).map((m) =>
      m.id === 'inicio' ? { ...m, label: nombreInicio(x) } : m,
    ),
  })).filter((g) => g.modulos.length > 0)
}

/** Qué bloque trae cada módulo que todavía no está programado. */
export const PENDIENTES: Record<
  string,
  { titulo: string; bloque: string; quien: string; rf: string; que: string }
> = {
  analiticas: {
    titulo: 'Analíticas',
    bloque: 'B7 · Admin: negocio',
    quien: 'Ricardo',
    rf: 'RF-099, RF-100',
    que: 'Usuarios y proveedores activos, reservas, ticket promedio, embudo de conversión y Google Analytics.',
  },
  usuarios: {
    titulo: 'Usuarios',
    bloque: 'B6 · Admin: operación',
    quien: 'Nicolás',
    rf: 'RF-082 a RF-084',
    que: 'Lista de clientes y proveedores, su ficha completa y suspender hasta 30 días.',
  },
  reservas: {
    titulo: 'Reservas',
    bloque: 'B6 · Admin: operación',
    quien: 'Nicolás',
    rf: 'RF-087',
    que: 'Todas las reservas con el estado de la reserva y del pago, sin montos para Soporte.',
  },
  disputas: {
    titulo: 'Disputas',
    bloque: 'B6 · Admin: operación',
    quien: 'Nicolás',
    rf: 'RF-088',
    que: 'Disputas con su plazo, el chat de la reserva y la resolución; si lleva dinero, pasa a Finanzas.',
  },
  resenas: {
    titulo: 'Reseñas reportadas',
    bloque: 'B6 · Admin: operación',
    quien: 'Nicolás',
    rf: 'RF-093',
    que: 'Reseñas y calificaciones reportadas con su contexto: mantener, ocultar un dato o quitarla.',
  },
  fotos: {
    titulo: 'Fotos y descripciones',
    bloque: 'B6 · Admin: operación',
    quien: 'Nicolás',
    rf: 'RF-094',
    que: 'Fotos y textos de proveedores por aprobar o reportados.',
  },
  categorias: {
    titulo: 'Categorías y banners',
    bloque: 'B7 · Admin: negocio',
    quien: 'Ricardo',
    rf: 'RF-096, RF-098',
    que: 'Orden y visibilidad de las 7 categorías y los banners de la portada con sus fechas.',
  },
  requisitos: {
    titulo: 'Requisitos de permisos',
    bloque: 'B6 · Admin: operación',
    quien: 'Nicolás',
    rf: 'RF-062',
    que: 'La tabla editable de permisos por categoría: obligatorio u opcional, la pregunta que lo activa y dónde aplica.',
  },
  movimientos: {
    titulo: 'Movimientos',
    bloque: 'B7, con la pasarela de A3',
    quien: 'Ricardo y Nicolás',
    rf: 'RF-090',
    que: 'Cada cobro con su comisión y la cuota de la pasarela, con el detalle a la derecha.',
  },
  reembolsos: {
    titulo: 'Reembolsos',
    bloque: 'B6, con la pasarela de A3',
    quien: 'Nicolás',
    rf: 'RF-089',
    que: 'Soporte los pide y Finanzas los ejecuta con su código de dos pasos.',
  },
  pagos: {
    titulo: 'Pagos a proveedores',
    bloque: 'B5, con la pasarela de A3',
    quien: 'Ricardo y Nicolás',
    rf: 'RF-075, RF-076',
    que: 'Lo que libera la pasarela a cada proveedor y las reclamaciones de pagos.',
  },
  problemas: {
    titulo: 'Problemas de cobro',
    bloque: 'A3 · Pagos',
    quien: 'Nicolás',
    rf: 'RF-105, RF-106',
    que: 'OXXO y SPEI vencidos, pagos rechazados y contracargos con su plazo.',
  },
  multas: {
    titulo: 'Multas',
    bloque: 'B3 · Reservas del proveedor',
    quien: 'Ricardo',
    rf: 'RF-121',
    que: 'Cancelaciones del proveedor fuera de las 24 horas y la multa propuesta.',
  },
  facturas: {
    titulo: 'Facturas de ORGANICE',
    bloque: 'A6 · Reseñas, mapa y factura',
    quien: 'Ricardo',
    rf: 'RF-036',
    que: 'Los CFDI de la comisión y de la tarifa de servicio, y reintentar los que fallen con el PAC.',
  },
  reportes: {
    titulo: 'Reportes',
    bloque: 'B7 · Admin: negocio',
    quien: 'Ricardo',
    rf: 'RF-091, RF-119',
    que: 'Ingresos, pagos a proveedores, reembolsos y la exportación para el contador.',
  },
  cupones: {
    titulo: 'Cupones',
    bloque: 'B7 · Admin: negocio',
    quien: 'Ricardo',
    rf: 'RF-097',
    que: 'Crear cupones, su uso y lo que cuestan.',
  },
}
