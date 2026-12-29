// RF-066 · Leer y escribir calendarios (función de servidor `calendario-externo`).
import ICAL from 'ical.js'
import { describe, expect, it } from 'vitest'
import {
  enZona,
  escribirAgenda,
  leerOcupado,
  normalizar,
  type Agenda,
} from '../../../../supabase/functions/calendario-externo/ics'

const TEPIC = 'America/Mazatlan' // UTC-7 todo el año
const DESDE = new Date('2027-01-01T00:00:00Z')
const HASTA = new Date('2027-04-01T00:00:00Z')

const calendario = (...eventos: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//x//ES', ...eventos, 'END:VCALENDAR'].join('\r\n')
const evento = (...lineas: string[]) =>
  ['BEGIN:VEVENT', 'UID:a@x', 'SUMMARY:Privado', ...lineas, 'END:VEVENT'].join('\r\n')
const leer = (...eventos: string[]) =>
  leerOcupado(ICAL, calendario(...eventos), TEPIC, DESDE, HASTA)

describe('Leer un calendario de fuera', () => {
  it('entiende las horas en UTC, con zona y sin zona', () => {
    const esperado = [['2027-02-13T23:00:00.000Z', '2027-02-14T01:00:00.000Z']]
    expect(leer(evento('DTSTART:20270213T230000Z', 'DTEND:20270214T010000Z')).horas).toEqual(
      esperado,
    )
    expect(
      leer(
        evento(
          'DTSTART;TZID=America/Mexico_City:20270213T170000',
          'DTEND;TZID=America/Mexico_City:20270213T190000',
        ),
      ).horas,
    ).toEqual(esperado)
    // Sin zona: la del negocio. Con duración en lugar de fin.
    expect(leer(evento('DTSTART:20270213T160000', 'DURATION:PT2H')).horas).toEqual(esperado)
  })

  it('usa la zona que trae el archivo si su nombre no es de los conocidos (Outlook)', () => {
    const zona = [
      'BEGIN:VTIMEZONE',
      'TZID:Hora de la oficina',
      'BEGIN:STANDARD',
      'DTSTART:16010101T000000',
      'TZOFFSETFROM:-0600',
      'TZOFFSETTO:-0600',
      'END:STANDARD',
      'END:VTIMEZONE',
    ].join('\r\n')
    expect(
      leer(
        zona,
        evento(
          'DTSTART;TZID=Hora de la oficina:20270213T170000',
          'DTEND;TZID=Hora de la oficina:20270213T190000',
        ),
      ).horas,
    ).toEqual([['2027-02-13T23:00:00.000Z', '2027-02-14T01:00:00.000Z']])
  })

  it('respeta el cambio de horario de otras zonas', () => {
    expect(new Date(enZona(Date.UTC(2027, 0, 10, 12), 'America/Tijuana')).toISOString()).toBe(
      '2027-01-10T20:00:00.000Z',
    )
    expect(new Date(enZona(Date.UTC(2027, 6, 10, 12), 'America/Tijuana')).toISOString()).toBe(
      '2027-07-10T19:00:00.000Z',
    )
  })

  it('separa los días completos y dice cuáles están como "Disponible"', () => {
    const r = leer(
      evento('DTSTART;VALUE=DATE:20270213', 'DTEND;VALUE=DATE:20270215', 'TRANSP:TRANSPARENT'),
      evento('DTSTART;VALUE=DATE:20270214').replace('a@x', 'b@x'),
    )
    expect(r.horas).toEqual([])
    // El 14 también lo ocupa otro que sí está como "Ocupado".
    expect(r.dias).toEqual([
      { dia: '2027-02-13', libre: true },
      { dia: '2027-02-14', libre: false },
    ])
  })

  it('repite lo que se repite, con sus excepciones y cambios', () => {
    const r = leer(
      evento(
        'DTSTART;TZID=America/Mazatlan:20260105T100000',
        'DTEND;TZID=America/Mazatlan:20260105T110000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270126T000000Z',
        'EXDATE;TZID=America/Mazatlan:20270111T100000',
      ),
      evento(
        'RECURRENCE-ID;TZID=America/Mazatlan:20270118T100000',
        'DTSTART;TZID=America/Mazatlan:20270119T150000',
        'DTEND;TZID=America/Mazatlan:20270119T160000',
      ),
    )
    expect(r.horas.map((h) => h[0])).toEqual([
      '2027-01-04T17:00:00.000Z',
      '2027-01-19T22:00:00.000Z',
      '2027-01-25T17:00:00.000Z',
    ])
  })

  it('una sola fecha cancelada de algo que se repite queda libre', () => {
    const r = leer(
      evento('DTSTART:20270104T170000Z', 'DTEND:20270104T180000Z', 'RRULE:FREQ=WEEKLY;COUNT=2'),
      evento(
        'RECURRENCE-ID:20270111T170000Z',
        'DTSTART:20270111T170000Z',
        'DTEND:20270111T180000Z',
        'STATUS:CANCELLED',
      ),
    )
    expect(r.horas).toHaveLength(1)
  })

  it('no cuenta lo cancelado, lo disponible, lo de ORGANICE ni lo que queda fuera de fechas', () => {
    const horas = ['DTSTART:20270213T230000Z', 'DTEND:20270214T010000Z']
    expect(leer(evento(...horas, 'STATUS:CANCELLED')).horas).toEqual([])
    expect(leer(evento(...horas, 'TRANSP:TRANSPARENT')).horas).toEqual([])
    expect(leer(evento(...horas, 'X-MICROSOFT-CDO-BUSYSTATUS:FREE')).horas).toEqual([])
    expect(leer(evento(...horas).replace('a@x', 'r1@organice')).horas).toEqual([])
    expect(leer(evento('DTSTART:20260213T230000Z', 'DTEND:20260214T010000Z')).horas).toEqual([])
  })

  it('junta lo que se encima y no se cicla con repeticiones sin fin', () => {
    const r = leer(
      evento('DTSTART:20270213T200000Z', 'DTEND:20270213T220000Z'),
      evento('DTSTART:20270213T210000Z', 'DTEND:20270213T233000Z').replace('a@x', 'b@x'),
    )
    expect(r.horas).toEqual([['2027-02-13T20:00:00.000Z', '2027-02-13T23:30:00.000Z']])
    expect(
      leer(evento('DTSTART:20200101T100000Z', 'DTEND:20200101T110000Z', 'RRULE:FREQ=DAILY')).horas
        .length,
    ).toBe(90)
  })

  it('rechaza lo que no es un calendario', () => {
    for (const malo of ['', '<!doctype html><html></html>', 'hola'])
      expect(() => leerOcupado(ICAL, malo, TEPIC, DESDE, HASTA), malo).toThrow()
  })

  it('acepta los enlaces de Apple', () => {
    expect(normalizar(' webcal://p1-caldav.icloud.com/a ')).toBe('https://p1-caldav.icloud.com/a')
  })
})

describe('Escribir la agenda de ORGANICE', () => {
  const agenda: Agenda = {
    negocio: 'Salón, S.A.; y más',
    eventos: [
      {
        id: 'r1',
        tipo: 'reserva',
        titulo: 'xv_anos',
        cliente: 'Ana G.',
        detalle: 'Renta del salón más grande de todos · 150 invitados · Folio R-1001 · ñandú ñandú',
        inicio: '2027-02-13T18:00:00-07:00',
        fin: '2027-02-14T01:00:00-07:00',
        porConfirmar: true,
        cambio: '2027-01-02T03:04:05.678+00:00',
      },
      {
        id: 'v1',
        tipo: 'visita',
        titulo: null,
        cliente: null,
        detalle: null,
        inicio: '2027-02-10T10:00:00-07:00',
        fin: '2027-02-10T11:00:00-07:00',
        porConfirmar: false,
        cambio: '2027-01-02T03:04:05Z',
      },
    ],
  }

  it('se puede volver a leer y conserva acentos, comas y horas', () => {
    const texto = escribirAgenda(agenda)
    const raiz = new ICAL.Component(ICAL.parse(texto))
    expect(texto).toContain('X-WR-CALNAME:ORGANICE · Salón\\, S.A.\\; y más')
    const [r, v] = raiz.getAllSubcomponents('vevent')
    expect(r.getFirstPropertyValue('summary')).toBe('XV años · Ana G. (sin pago)')
    expect(r.getFirstPropertyValue('description')).toBe(agenda.eventos[0].detalle)
    expect(texto).toContain('DTSTART:20270214T010000Z')
    expect(texto).toContain('DTEND:20270214T080000Z')
    expect(v.getFirstPropertyValue('summary')).toBe('Visita de un cliente')
  })

  it('ninguna línea pasa de 75 bytes', () => {
    for (const l of escribirAgenda(agenda).split('\r\n'))
      expect(new TextEncoder().encode(l).length, l).toBeLessThanOrEqual(75)
  })

  it('si regresa por otro calendario, no cierra nada', () => {
    expect(leerOcupado(ICAL, escribirAgenda(agenda), TEPIC, DESDE, HASTA)).toEqual({
      horas: [],
      dias: [],
    })
  })
})
