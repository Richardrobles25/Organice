import type { Visita } from '@/features/visits/api'
// RF-064 · Reglas de presentación del calendario del proveedor (sin llamadas a la base).
import type { BookingStatus } from '@/shared/contracts'
import { formatDayMonth } from '@/shared/lib/formato'
import { tipoEvento } from '../reservas/reservas'

export type Turno = { id: string; nombre: string; inicio: string; fin: string }
export type ReservaAgenda = {
  id: string
  folio: string
  status: BookingStatus
  servicio: string
  /** "Ana G.": nombre y la inicial del apellido. */
  cliente: string
  tipoEvento: string | null
  dia: string
  turno: string | null
  inicio: string
  fin: string
  /** RF-126 · Días seguidos; `dia` es el primero y `fin` es la hora del último. */
  dias: number
  invitados: number
  anticipo: number
  pagado: number
}
/** Un evento que el proveedor vendió fuera de ORGANICE y anotó aquí. */
export type EventoPropio = {
  id: string
  dia: string
  titulo: string
  cliente: string
  telefono: string | null
  lugar: string | null
  invitados: number | null
  precio: number | null
  notas: string | null
  servicioId: string | null
  servicio: string | null
  /** null = el día completo u otras horas. */
  turnoId: string | null
  completo: boolean
  inicio: string
  fin: string
  /** Los horarios del negocio en los que cae. */
  turnos: string[]
}
/** Una cita o un pendiente: no ocupa la fecha. */
export type Tarea = {
  id: string
  tipo: 'cita' | 'pendiente'
  titulo: string
  dia: string
  /** Las citas siempre tienen hora de inicio. */
  inicio: string | null
  fin: string | null
  cliente: string | null
  telefono: string | null
  lugar: string | null
  notas: string | null
  hecho: boolean
  /** RF-040 · Una visita agendada por un cliente desde ORGANICE: no se edita como cita propia. */
  visita?: Visita
}
/** Horas que ya tiene ocupadas en otro calendario (RF-066). Solo el horario: no se sabe de qué es. */
export type Externo = {
  id: string
  dia: string
  /** Cómo le puso a ese calendario. */
  calendario: string
  completo: boolean
  inicio: string
  fin: string
  turnos: string[]
}
export type Bloqueo = {
  id: string
  tipo: 'cerrado' | 'vendido_fuera'
  motivo: string | null
  /** Horario bloqueado; null = el día completo. */
  turno: string | null
  servicio: string | null
  semanal: boolean
  /** Viene de una fecha que se repite cada año. */
  anual: boolean
  /** Cuántos se guardaron a la vez (unas vacaciones). */
  juntos: number
}
/** Un horario de un día: de sus `total` espacios, cuántos siguen libres. */
export type Celda = {
  turno: string
  pasado: boolean
  total: number
  libres: number
  reservas: string[]
  bloqueos: string[]
}
export type DiaAgenda = { dia: string; turnos: Celda[] }
export type Cierre = {
  id: string
  tipo: Bloqueo['tipo']
  motivo: string | null
  servicio: string | null
  turno: string | null
  desde: string
  hasta: string | null
  /** Cuántas fechas; 0 si se repite cada semana. */
  fechas: number
  /** Días de la semana (0 = domingo) si se repite. */
  semana: number[]
}
/** Hasta cuándo recibe reservas: avanza solo cada día. */
export type Ventana = {
  meses: number
  /** Último día que abre solo. */
  hasta: string
  /** Fechas sueltas más lejanas que abrió a mano. */
  abiertas: string[]
  /** Cuántas personas pidieron aviso de cada fecha sin abrir. */
  esperan: { dia: string; personas: number }[]
}
export const MESES_ANTICIPACION = [3, 6, 12, 18, 24]
/** Un día festivo de México o uno propio, y si el negocio lo cierra cada año. */
export type FechaAnual = {
  id: string | null
  /** Clave del festivo; null si es un día propio. */
  clave: string | null
  nombre: string
  grupo: 'oficial' | 'costumbre' | 'propio'
  mes: number | null
  dia: number | null
  /** La próxima vez que cae (AAAA-MM-DD). */
  proxima: string
  activo: boolean
  /** Último año que se cierra; null = siempre. */
  hasta: number | null
}
/** Lo de quien vende por hora (RF-067). */
export type PorHoras = {
  servicios: {
    id: string
    nombre: string
    /** Primera y última hora a la que puede empezar un evento. */
    desde: string
    hasta: string
    minutos: number
    entre: number
    maximo: number | null
    /** Cuántos eventos le caben a la misma hora. */
    espacios: number
  }[]
  dias: {
    dia: string
    /** Todavía cabe algo ese día (sin contar la hora que es). */
    quedan: boolean
    /** Turnos libres de sus servicios que no van por hora. */
    turnos: string[]
    /** A qué horas puede empezar un evento, de ahora en adelante. */
    ventanas: { servicio: string; desde: string; hasta: string }[]
  }[]
  /** Minutos que cada reserva deja apartados al terminar. */
  entre: Record<string, number>
}
export type Agenda = {
  /** null: en estas fechas todo va por turnos. */
  porHoras: PorHoras | null
  anuales: FechaAnual[]
  ventana: Ventana
  hoy: string
  turnos: Turno[]
  servicios: { id: string; nombre: string }[]
  dias: DiaAgenda[]
  reservas: ReservaAgenda[]
  eventos: EventoPropio[]
  externos: Externo[]
  /** Las de estas fechas, más las atrasadas y las que siguen. */
  tareas: Tarea[]
  bloqueos: Bloqueo[]
  cierres: Cierre[]
}
export type Vista = 'mes' | 'semana' | 'dia'
export type Estado =
  'libre' | 'con_espacio' | 'reservado' | 'propio' | 'sin_pago' | 'bloqueado' | 'sin_abrir'

export const NOMBRE_ESTADO: Record<Estado, string> = {
  libre: 'Libre',
  con_espacio: 'Queda lugar',
  reservado: 'Reservado',
  propio: 'Evento tuyo',
  sin_pago: 'Sin pago',
  bloqueado: 'Bloqueado',
  sin_abrir: 'Sin abrir',
}

// ------------------------------------------------------------ Fechas (AAAA-MM-DD, sin zona)
const aFecha = (dia: string) => new Date(`${dia}T12:00:00Z`)
export const sumarDias = (dia: string, n: number) => {
  const f = aFecha(dia)
  f.setUTCDate(f.getUTCDate() + n)
  return f.toISOString().slice(0, 10)
}
/** Cambia de mes sin saltarse ninguno: 31 de enero + 1 = 28 de febrero. */
export const sumarMeses = (dia: string, n: number) => {
  const [a, m, d] = dia.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0))
  ultimo.setUTCDate(Math.min(d, ultimo.getUTCDate()))
  return ultimo.toISOString().slice(0, 10)
}
export const diaSemana = (dia: string) => aFecha(dia).getUTCDay()
export const lunesDe = (dia: string) => sumarDias(dia, -((diaSemana(dia) + 6) % 7))
export const semanaDe = (dia: string) =>
  Array.from({ length: 7 }, (_, i) => sumarDias(lunesDe(dia), i))
/** Semanas completas que cubren el mes (de lunes a domingo). Sirven a las tres vistas. */
export function rangoDe(mes: string): { desde: string; hasta: string } {
  const primero = `${mes}-01`
  const ultimo = sumarDias(sumarMeses(primero, 1), -1)
  return { desde: lunesDe(primero), hasta: sumarDias(lunesDe(ultimo), 6) }
}
/** Todas las fechas entre dos días, incluidos los dos. */
export function fechasEntre(desde: string, hasta: string): string[] {
  const lista: string[] = []
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) lista.push(d)
  return lista
}
export const esDia = (x: string | null): x is string =>
  !!x &&
  /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  !Number.isNaN(aFecha(x).getTime()) &&
  sumarDias(x, 0) === x

export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
export const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
/** "a, b y c" */
export const juntar = (x: string[]) =>
  x.length < 2 ? (x[0] ?? '') : `${x.slice(0, -1).join(', ')} y ${x[x.length - 1]}`

// ------------------------------------------------------------ Estados
export const sinPago = (r: Pick<ReservaAgenda, 'status' | 'pagado'>) =>
  r.status === 'esperando_pago' || (r.status === 'confirmada' && r.pagado === 0)

export const reservasDe = (a: Agenda, ids: string[]) => a.reservas.filter((r) => ids.includes(r.id))
export const bloqueosDe = (a: Agenda, ids: string[]) => a.bloqueos.filter((b) => ids.includes(b.id))

export const eventosDe = (a: Agenda, dia: string, turno?: string) =>
  a.eventos.filter((e) => e.dia === dia && (!turno || e.turnos.includes(turno)))

export const externosDe = (a: Agenda, dia: string, turno?: string) =>
  a.externos.filter((e) => e.dia === dia && (!turno || e.turnos.includes(turno)))
export const textoExterno = (e: Externo) => `Ocupado en ${e.calendario}`

/** Por fecha; en el mismo día, primero lo que no tiene hora. */
export const ordenarTareas = (x: Tarea[]) =>
  [...x].sort((a, b) => `${a.dia}${a.inicio ?? ''}`.localeCompare(`${b.dia}${b.inicio ?? ''}`))
export const tareasDe = (a: Agenda, dia: string) =>
  ordenarTareas(a.tareas.filter((t) => t.dia === dia))
/** "11:00 a 12:30", "11:00" o nada. */
export const textoHoras = (t: Tarea) => (t.fin ? `${t.inicio} a ${t.fin}` : t.inicio)
/** "1 cita y 2 pendientes": lo que falta de ese día. */
export function textoTareas(lista: Tarea[]): string {
  const citas = lista.filter((t) => t.tipo === 'cita').length
  const pendientes = lista.filter((t) => t.tipo === 'pendiente' && !t.hecho).length
  return juntar([
    ...(citas ? [`${citas} ${citas === 1 ? 'cita' : 'citas'}`] : []),
    ...(pendientes ? [`${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`] : []),
  ])
}

const unicos = (x: string[]) => [...new Set(x)]

export const estaAbierta = (v: Ventana, dia: string) => dia <= v.hasta || v.abiertas.includes(dia)
export const esperanDia = (v: Ventana, dia: string) =>
  v.esperan.find((x) => x.dia === dia)?.personas ?? 0
/** Las fechas del mes que todavía no se pueden apartar. */
export const porAbrir = (a: Agenda, mes: string) =>
  a.dias.map((d) => d.dia).filter((d) => d.startsWith(mes) && !estaAbierta(a.ventana, d))

function estadoDe(
  a: Agenda,
  dia: string,
  reservas: string[],
  eventos: EventoPropio[],
  cerrado: boolean,
): Estado {
  if (reservas.length)
    return reservasDe(a, reservas).some((r) => !sinPago(r)) ? 'reservado' : 'sin_pago'
  if (eventos.length) return 'propio'
  if (cerrado) return 'bloqueado'
  return estaAbierta(a.ventana, dia) ? 'libre' : 'sin_abrir'
}

export const estadoCelda = (a: Agenda, dia: string, c: Celda) =>
  estadoDe(a, dia, c.reservas, eventosDe(a, dia, c.turno), c.total > 0 && c.libres === 0)

export function resumenDia(a: Agenda, d: DiaAgenda) {
  // Las de sus turnos y las que empiezan ese día sin tocar ninguno (por hora).
  const enTurno = d.turnos.flatMap((t) => t.reservas)
  const reservas = a.reservas
    .filter(
      (r) =>
        (r.dia <= d.dia && d.dia < sumarDias(r.dia, r.dias)) ||
        (!a.porHoras && enTurno.includes(r.id)),
    )
    .map((r) => r.id)
  const bloqueos = unicos(d.turnos.flatMap((t) => t.bloqueos))
  const eventos = eventosDe(a, d.dia)
  const externos = externosDe(a, d.dia)
  const conEspacio = d.turnos.filter((t) => t.total > 0)
  const horas = a.porHoras?.dias.find((x) => x.dia === d.dia)
  const cerrado = horas
    ? !horas.quedan
    : conEspacio.length > 0 && conEspacio.every((t) => t.libres === 0)
  // Hoy ya no cuenta una hora que pasó.
  const cabe =
    !!horas &&
    (d.dia === a.hoy ? horas.ventanas.length + horas.turnos.length > 0 : horas.quedan) &&
    d.dia >= a.hoy &&
    estaAbierta(a.ventana, d.dia)
  return {
    estado:
      cabe && reservas.length + eventos.length > 0
        ? ('con_espacio' as const)
        : estadoDe(a, d.dia, reservas, eventos, cerrado),
    reservas: reservasDe(a, reservas),
    eventos,
    bloqueos: bloqueosDe(a, bloqueos),
    externos,
    /** Hay algo bloqueado, pero todavía se puede apartar. */
    parcial:
      (bloqueos.length > 0 || externos.some((e) => horas || e.turnos.length > 0)) && !cerrado,
    pasado: horas ? d.dia < a.hoy : d.turnos.length > 0 && d.turnos.every((t) => t.pasado),
  }
}

/** Lo que sí se puede bloquear de un día: horarios con espacio y sin reservas. */
export const bloqueables = (d: DiaAgenda) =>
  d.turnos.filter((t) => !t.pasado && t.libres > 0 && t.reservas.length === 0)

/** Con qué horario abre un evento nuevo: el primero libre, si el día no está libre completo. */
export function horarioLibre(a: Agenda, dia: string): string | undefined {
  const t = a.dias.find((x) => x.dia === dia)?.turnos ?? []
  if (t.length === 1) return t[0].turno
  return t.every((x) => x.libres > 0) ? undefined : t.find((x) => x.libres > 0)?.turno
}

/** "18:00 a 01:00", con el nombre del horario o "Día completo". */
export const textoHorario = (a: Agenda, e: EventoPropio) => {
  const nombre = e.completo ? 'Día completo' : a.turnos.find((t) => t.id === e.turnoId)?.nombre
  return `${nombre ? `${nombre} · ` : ''}${e.inicio} a ${e.fin}`
}

/** Para abrir WhatsApp: un número de 10 dígitos es de México. */
export const numeroWhatsapp = (telefono: string) => {
  const n = telefono.replace(/\D/g, '')
  return n.length === 10 ? `52${n}` : n
}

export const textoBloqueo = (b: Pick<Bloqueo, 'tipo' | 'motivo'>) =>
  b.motivo ?? (b.tipo === 'vendido_fuera' ? 'Vendido fuera' : 'Cerrado')

// ------------------------------------------------------------ Resumen del mes
export function ocupacion(a: Agenda, mes: string) {
  const dias = a.dias.filter((d) => d.dia.startsWith(mes)).map((d) => resumenDia(a, d).estado)
  const cuenta = (e: Estado) => dias.filter((x) => x === e).length
  const reservados = cuenta('reservado')
  const pendientes = cuenta('sin_pago')
  const propios = cuenta('propio')
  const bloqueados = cuenta('bloqueado')
  const sinAbrir = cuenta('sin_abrir')
  const conEspacio = cuenta('con_espacio')
  return {
    dias: dias.length,
    ocupados: conEspacio + reservados + pendientes + propios + bloqueados,
    conEspacio,
    reservados,
    pendientes,
    propios,
    bloqueados,
    sinAbrir,
  }
}

const mesCorto = (dia: string) =>
  ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][
    Number(dia.slice(5, 7)) - 1
  ]
export const fechaCorta = (dia: string) => `${dia.slice(8)} ${mesCorto(dia)}`

/** "Cada lunes y martes", "08 feb" o "08 feb al 10 feb". */
export function textoCierre(c: Cierre): string {
  if (c.semana.length) {
    const dias =
      c.semana.length === 7 ? 'Todos los días' : `Cada ${juntar(c.semana.map((d) => DIAS[d]))}`
    return c.hasta ? `${dias}, hasta el ${fechaCorta(c.hasta)}` : dias
  }
  if (!c.hasta || c.desde === c.hasta) return fechaCorta(c.desde)
  const seguidas = fechasEntre(c.desde, c.hasta).length === c.fechas
  return seguidas
    ? `${fechaCorta(c.desde)} al ${fechaCorta(c.hasta)}`
    : `${c.fechas} fechas, del ${fechaCorta(c.desde)} al ${fechaCorta(c.hasta)}`
}

/** "El 13 de febrero ya tiene una reserva" / "El 13 de febrero y el 20 de febrero ya tienen…". */
export function textoConflictos(fechas: string[]): string {
  if (fechas.length > 4) return `${fechas.length} de esas fechas ya tienen reserva`
  const lista = juntar(fechas.map((f) => `el ${formatDayMonth(f)}`))
  return `${lista.charAt(0).toUpperCase()}${lista.slice(1)} ya ${
    fechas.length === 1 ? 'tiene' : 'tienen'
  } reserva`
}

/** "08 al 14 feb 2027" o "22 feb al 01 mar 2027". */
export const textoSemana = (dias: string[]) => {
  const [uno, otro] = [dias[0], dias[dias.length - 1]]
  const inicio = uno.slice(0, 7) === otro.slice(0, 7) ? uno.slice(8) : fechaCorta(uno)
  return `${inicio} al ${fechaCorta(otro)} ${otro.slice(0, 4)}`
}

// ------------------------------------------------------------ Fechas de cada año
export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]
/** Días que puede tener un mes (febrero, 29). */
export const diasDelMes = (mes: number) => new Date(Date.UTC(2028, mes, 0)).getUTCDate()

/** La próxima vez que cae un día propio. El 29 de febrero pasa al 28 si el año no es bisiesto. */
export function proximaFecha(mes: number, dia: number, hoy: string): string {
  const en = (anio: number) => {
    const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate()
    return new Date(Date.UTC(anio, mes - 1, Math.min(dia, ultimo))).toISOString().slice(0, 10)
  }
  const anio = Number(hoy.slice(0, 4))
  return en(anio) >= hoy ? en(anio) : en(anio + 1)
}

/** "Solo 2027", "2 años (hasta 2028)"… contando desde la próxima vez. */
export function opcionesHasta(f: Pick<FechaAnual, 'proxima' | 'hasta'>) {
  const primero = Number(f.proxima.slice(0, 4))
  const anios = new Set([1, 2, 3, 5].map((n) => primero + n - 1))
  if (f.hasta && f.hasta >= primero) anios.add(f.hasta)
  return [...anios]
    .sort((a, b) => a - b)
    .map((anio) => ({
      anio,
      texto: anio === primero ? `Solo ${anio}` : `${anio - primero + 1} años (hasta ${anio})`,
    }))
}

export const titulo = (r: ReservaAgenda) => `${tipoEvento(r.tipoEvento)} · ${r.cliente}`
export const tituloEvento = (e: EventoPropio) => `${e.titulo} · ${e.cliente}`
