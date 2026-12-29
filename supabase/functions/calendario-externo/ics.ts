// RF-066 · Leer y escribir calendarios iCal, sin nada de Deno para poder probarlo con el resto de la
// app. La biblioteca (ical.js) se recibe: en el servidor viene de npm y en las pruebas, del proyecto.

/* eslint-disable @typescript-eslint/no-explicit-any -- ical.js, según de dónde venga. */
type Ical = any
type Hora = any

export type Ocupado = {
  /** Horas ocupadas, en UTC, ya unidas. */
  horas: [string, string][]
  /** Eventos de todo el día; `libre` si su calendario los marca como "Disponible". */
  dias: { dia: string; libre: boolean }[]
}

const MAX_RANGOS = 3000
const MAX_REPETICIONES = 20_000
/** Lo que publica ORGANICE lleva esta terminación: si regresa por otro calendario, no cuenta. */
export const DE_ORGANICE = '@organice'

/** Los minutos que una zona le suma a UTC en ese instante. */
function desfase(ms: number, zona: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zona,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(ms)
      .map((x) => [x.type, Number(x.value)]),
  )
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms
}

/** El instante en que un reloj de esa zona marca esa hora. */
export function enZona(pared: number, zona: string): number {
  const primero = pared - desfase(pared, zona)
  return pared - desfase(primero, zona)
}

function zonaValida(zona: string | null): string | null {
  if (!zona) return null
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zona })
    return zona
  } catch {
    return null
  }
}

/** Qué está ocupado en un calendario entre dos instantes. Lanza si el texto no es un calendario. */
export function leerOcupado(
  ICAL: Ical,
  texto: string,
  zona: string,
  desde: Date,
  hasta: Date,
): Ocupado {
  const raiz = new ICAL.Component(ICAL.parse(texto.replace(/^\uFEFF/, '').trimStart()))
  if (raiz.name !== 'vcalendar') throw new Error('no es un calendario')

  const zonas = new Map<string, unknown>()
  for (const z of raiz.getAllSubcomponents('vtimezone')) {
    const id = z.getFirstPropertyValue('tzid')
    if (id) zonas.set(String(id), new ICAL.Timezone(z))
  }
  const instante = (t: Hora, tzid: string | null): number => {
    const pared = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second)
    if (t.zone === ICAL.Timezone.utcTimezone) return pared
    const conocida = zonaValida(tzid)
    if (conocida) return enZona(pared, conocida)
    const propia = tzid && zonas.get(tzid)
    if (propia) return pared - (propia as Hora).utcOffset(t) * 1000
    return enZona(pared, zona)
  }

  const rangos: [number, number][] = []
  const dias = new Map<string, boolean>()
  const diaDe = (t: Hora) => new Date(Date.UTC(t.year, t.month - 1, t.day))
  // Un día de más a cada lado: la zona del negocio puede ir adelante o atrás de UTC.
  const [ini, fin] = [desde.getTime(), hasta.getTime()]
  const DIA = 86_400_000

  const cuenta = (c: Hora) => {
    if (String(c.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return false
    // Una invitación que rechazó ya la quita su calendario; aquí basta con lo que publica.
    return !String(c.getFirstPropertyValue('uid') ?? '').endsWith(DE_ORGANICE)
  }
  const libre = (c: Hora) =>
    String(c.getFirstPropertyValue('transp') ?? '').toUpperCase() === 'TRANSPARENT' ||
    String(c.getFirstPropertyValue('x-microsoft-cdo-busystatus') ?? '').toUpperCase() === 'FREE'
  const lleno = () => rangos.length + dias.size >= MAX_RANGOS

  const anotar = (c: Hora, a: Hora, b: Hora) => {
    if (!cuenta(c)) return
    if (a.isDate) {
      const ultimo = Math.max(diaDe(b).getTime(), diaDe(a).getTime() + DIA)
      for (
        let d = Math.max(diaDe(a).getTime(), ini - DIA);
        d < Math.min(ultimo, fin + DIA);
        d += DIA
      ) {
        if (lleno()) return
        const dia = new Date(d).toISOString().slice(0, 10)
        dias.set(dia, libre(c) && (dias.get(dia) ?? true))
      }
      return
    }
    if (libre(c)) return
    const tz = (n: string) => c.getFirstProperty(n)?.getParameter('tzid') ?? null
    const x = instante(a, tz('dtstart'))
    const y = instante(b, tz('dtend') ?? tz('dtstart'))
    if (y > x && y > ini && x < fin && !lleno()) rangos.push([x, y])
  }

  // Los cambios a una sola fecha de algo que se repite vienen aparte, con el mismo UID.
  const eventos = raiz
    .getAllSubcomponents('vevent')
    .filter((c: Hora) => c.getFirstProperty('dtstart'))
  const maestros = new Map<string, Hora>()
  const cambios: Hora[] = []
  for (const c of eventos) {
    if (c.getFirstProperty('recurrence-id')) cambios.push(c)
    else maestros.set(String(c.getFirstPropertyValue('uid') ?? maestros.size), new ICAL.Event(c))
  }
  for (const c of cambios) {
    const maestro = maestros.get(String(c.getFirstPropertyValue('uid') ?? ''))
    if (maestro?.isRecurring()) maestro.relateException(new ICAL.Event(c))
    else {
      const e = new ICAL.Event(c)
      anotar(c, e.startDate, e.endDate)
    }
  }
  for (const e of maestros.values()) {
    if (!e.isRecurring()) {
      anotar(e.component, e.startDate, e.endDate)
      continue
    }
    const vueltas = e.iterator()
    for (
      let n = 0, t = vueltas.next();
      t && n < MAX_REPETICIONES && !lleno();
      n++, t = vueltas.next()
    ) {
      if (diaDe(t).getTime() > fin + DIA) break
      const o = e.getOccurrenceDetails(t)
      anotar(o.item.component, o.startDate, o.endDate)
    }
  }

  rangos.sort((a, b) => a[0] - b[0])
  const unidos: [number, number][] = []
  for (const [a, b] of rangos) {
    const ultimo = unidos[unidos.length - 1]
    if (ultimo && a <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], b)
    else unidos.push([a, b])
  }
  return {
    horas: unidos.map(([a, b]) => [new Date(a).toISOString(), new Date(b).toISOString()]),
    dias: [...dias].sort().map(([dia, l]) => ({ dia, libre: l })),
  }
}

// ------------------------------------------------------------ Escribir
export type Agenda = {
  negocio: string
  eventos: {
    id: string
    tipo: 'reserva' | 'evento' | 'visita' | 'cita'
    titulo: string | null
    cliente: string | null
    detalle: string | null
    inicio: string
    fin: string
    porConfirmar: boolean
    cambio: string
  }[]
}

const FIESTAS: Record<string, string> = {
  boda: 'Boda',
  xv_anos: 'XV años',
  cumpleanos: 'Cumpleaños',
  bautizo: 'Bautizo',
  primera_comunion: 'Primera comunión',
  graduacion: 'Graduación',
  baby_shower: 'Baby shower',
  aniversario: 'Aniversario',
}
const escapar = (t: string) =>
  t
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/([,;])/g, '\\$1')
const utc = (t: string) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '')

/** Ninguna línea puede pasar de 75 bytes: lo que sigue va en otra que empieza con un espacio. */
function doblar(linea: string): string {
  const medir = new TextEncoder()
  let salida = ''
  let largo = 0
  for (const letra of linea) {
    const n = medir.encode(letra).length
    if (largo + n > 74) {
      salida += '\r\n '
      largo = 1
    }
    salida += letra
    largo += n
  }
  return salida
}

function titulo(e: Agenda['eventos'][number]): string {
  if (e.tipo === 'visita') return `Visita de ${e.cliente ?? 'un cliente'}`
  const nombre = e.titulo?.trim() || 'Evento'
  const que = FIESTAS[nombre.toLowerCase()] ?? nombre.charAt(0).toUpperCase() + nombre.slice(1)
  return [que, e.cliente].filter(Boolean).join(' · ') + (e.porConfirmar ? ' (sin pago)' : '')
}

/** La agenda del negocio como archivo .ics. */
export function escribirAgenda(a: Agenda): string {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ORGANICE//Agenda//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapar(`ORGANICE · ${a.negocio}`)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ]
  for (const e of a.eventos)
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${e.id}${DE_ORGANICE}`,
      `DTSTAMP:${utc(e.cambio)}`,
      `LAST-MODIFIED:${utc(e.cambio)}`,
      `DTSTART:${utc(e.inicio)}`,
      `DTEND:${utc(e.fin)}`,
      `SUMMARY:${escapar(titulo(e))}`,
      ...(e.detalle ? [`DESCRIPTION:${escapar(e.detalle)}`] : []),
      `STATUS:${e.porConfirmar ? 'TENTATIVE' : 'CONFIRMED'}`,
      'END:VEVENT',
    )
  lineas.push('END:VCALENDAR')
  return lineas.map(doblar).join('\r\n') + '\r\n'
}

// ------------------------------------------------------------ Direcciones
/** `webcal://` es como Apple escribe `https://`. */
export const normalizar = (texto: string) => texto.trim().replace(/^webcals?:\/\//i, 'https://')
