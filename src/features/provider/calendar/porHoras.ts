// RF-064, RF-067 · Cómo se acomodan los días de quien vende por hora (sin llamadas a la base).
import {
  bloqueosDe,
  externosDe,
  resumenDia,
  sumarDias,
  textoBloqueo,
  textoExterno,
  type Agenda,
  type Bloqueo,
  type EventoPropio,
  type Externo,
  type ReservaAgenda,
} from './agenda'

export const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))
/** 1500 → "01:00": lo que pasa de medianoche sigue en el mismo día. */
export const aHora = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

type Lugar = { id: string; desde: number; hasta: number }
export type Bloque = Lugar & {
  /** Minutos que deja libres al terminar, antes del siguiente. */
  entre: number
  titulo: string
  horas: string
} & (
    | { tipo: 'reserva'; reserva: ReservaAgenda }
    | { tipo: 'propio'; evento: EventoPropio }
    | { tipo: 'bloqueo'; bloqueo: Bloqueo }
    | { tipo: 'externo'; externo: Externo }
  )

/** Lo que va en la línea de tiempo de un día y lo que lo ocupa completo. */
export function bloquesDe(
  a: Agenda,
  dia: string,
  titulos: { reserva: (r: ReservaAgenda) => string; evento: (e: EventoPropio) => string },
): { bloques: Bloque[]; bloqueos: Bloqueo[]; externos: Externo[] } {
  const info = a.dias.find((d) => d.dia === dia)
  if (!info) return { bloques: [], bloqueos: [], externos: [] }
  const r = resumenDia(a, info)
  const tramo = (inicio: string, fin: string) => {
    const desde = aMinutos(inicio)
    const hasta = aMinutos(fin)
    return { desde, hasta: hasta > desde ? hasta : hasta + 1440, horas: `${inicio} a ${fin}` }
  }
  const bloqueos = bloqueosDe(a, [...new Set(info.turnos.flatMap((t) => t.bloqueos))])
  const externos = externosDe(a, dia)
  const bloques: Bloque[] = [
    ...r.reservas.map((x): Bloque => {
      const t = tramo(x.inicio, x.fin)
      const ultimo = sumarDias(x.dia, x.dias - 1)
      // Varios días seguidos: el primero va hasta el final y los de en medio, completos.
      if (x.dias > 1)
        Object.assign(t, {
          desde: dia === x.dia ? t.desde : -Infinity,
          hasta: dia === ultimo ? aMinutos(x.fin) : Infinity,
          horas: `${x.dias} días seguidos`,
        })
      return {
        ...t,
        id: x.id,
        tipo: 'reserva',
        entre: dia === ultimo ? (a.porHoras?.entre[x.id] ?? 0) : 0,
        titulo: titulos.reserva(x),
        reserva: x,
      }
    }),
    ...r.eventos.map((e): Bloque => ({
      ...tramo(e.inicio, e.fin),
      id: e.id,
      tipo: 'propio',
      entre: 0,
      titulo: titulos.evento(e),
      evento: e,
    })),
    ...bloqueos.flatMap((b): Bloque[] => {
      const t = a.turnos.find((x) => x.id === b.turno)
      return t
        ? [
            {
              ...tramo(t.inicio, t.fin),
              id: b.id,
              tipo: 'bloqueo',
              entre: 0,
              titulo: textoBloqueo(b),
              bloqueo: b,
            },
          ]
        : []
    }),
    ...externos
      .filter((e) => !e.completo)
      .map((e): Bloque => ({
        ...tramo(e.inicio, e.fin),
        id: e.id,
        tipo: 'externo',
        entre: 0,
        titulo: textoExterno(e),
        externo: e,
      })),
  ]
  return {
    bloques: bloques.sort((x, y) => x.desde - y.desde || y.hasta - x.hasta),
    bloqueos: bloqueos.filter((b) => !b.turno),
    externos: externos.filter((e) => e.completo),
  }
}

/** De qué hora a qué hora se dibuja: lo que vende y todo lo que ya tiene, en horas cerradas. */
export function limites(a: Agenda, bloques: Bloque[]): { desde: number; hasta: number } {
  const s = a.porHoras?.servicios ?? []
  const finitos = (x: number[]) => x.filter(Number.isFinite)
  const inicios = finitos([
    ...s.map((x) => aMinutos(x.desde)),
    ...bloques.map((b) => b.desde),
    // Varios días que terminan hoy.
    ...bloques.filter((b) => b.desde === -Infinity).map((b) => b.hasta - 60),
  ])
  const finales = finitos([
    ...s.map((x) => aMinutos(x.hasta) + x.minutos),
    ...bloques.map((b) => b.hasta + b.entre),
  ])
  const desde = Math.floor(Math.max(0, Math.min(...inicios, 1380)) / 60) * 60
  const hasta = Math.ceil(Math.max(desde + 60, ...finales) / 60) * 60
  return { desde, hasta }
}

/** Lo que coincide se reparte el ancho, uno junto al otro. */
export function acomodar<T extends Lugar & { entre: number }>(
  bloques: T[],
): (T & { carril: number; carriles: number })[] {
  const salida: (T & { carril: number; carriles: number })[] = []
  let grupo: (T & { carril: number; carriles: number })[] = []
  let finGrupo = -Infinity
  const cerrar = () => {
    const carriles = Math.max(0, ...grupo.map((b) => b.carril + 1))
    grupo.forEach((b) => (b.carriles = carriles))
    salida.push(...grupo)
    grupo = []
  }
  for (const b of [...bloques].sort((x, y) => x.desde - y.desde)) {
    if (b.desde >= finGrupo) {
      cerrar()
      finGrupo = -Infinity
    }
    const ocupados = grupo.filter((x) => x.hasta + x.entre > b.desde).map((x) => x.carril)
    let carril = 0
    while (ocupados.includes(carril)) carril++
    grupo.push({ ...b, carril, carriles: 1 })
    finGrupo = Math.max(finGrupo, b.hasta + b.entre)
  }
  cerrar()
  return salida
}

/** "Rentas 3 horas · 1 hora entre eventos · hasta 2 al día" */
export function textoReglas(a: Agenda): string {
  const s = a.porHoras?.servicios ?? []
  if (s.length !== 1) return ''
  const { minutos, entre, maximo, espacios } = s[0]
  const tiempo = (m: number) => {
    const h = Math.floor(m / 60)
    return [h && `${h} ${h === 1 ? 'hora' : 'horas'}`, m % 60 && `${m % 60} min`]
      .filter(Boolean)
      .join(' ')
  }
  return [
    `Rentas ${tiempo(minutos)}`,
    entre && `${tiempo(entre)} entre eventos`,
    maximo && `hasta ${maximo} al día`,
    espacios > 1 && `${espacios} a la vez`,
  ]
    .filter(Boolean)
    .join(' · ')
}
