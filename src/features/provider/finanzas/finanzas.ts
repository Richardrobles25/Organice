// Bloque B5 · Cuentas y textos de Finanzas (sin llamadas a la base).
import { formatDate, formatMoney } from '@/shared/lib/formato'
import { tipoEvento } from '../reservas/reservas'
import type { Cobro, Finanzas, Multa, PagoReserva, Reclamacion } from './api'

export type Suma = {
  bruto: number
  comision: number
  pasarela: number
  neto: number
  reservas: number
}

/** Se suma en centavos para no arrastrar decimales. */
const centavos = (n: number) => Math.round(Number(n) * 100)

export function sumar(cobros: Cobro[]): Suma {
  const total = (k: 'bruto' | 'comision' | 'pasarela' | 'neto') =>
    cobros.reduce((t, c) => t + centavos(c[k]), 0) / 100
  return {
    bruto: total('bruto'),
    comision: total('comision'),
    pasarela: total('pasarela'),
    neto: total('neto'),
    reservas: new Set(cobros.map((c) => c.reserva)).size,
  }
}

/** Los cobros de un año ("2026") o de un mes ("2026-12"), por el día en que pagó el cliente. */
export const cobrosDe = (cobros: Cobro[], periodo: string) =>
  cobros.filter((c) => c.dia.startsWith(`${periodo}-`))

export const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

export type Barra = { clave: string; corto: string; largo: string; suma: Suma }

export function porMes(cobros: Cobro[], anio: string): Barra[] {
  return MESES.map((mes, i) => {
    const clave = `${anio}-${String(i + 1).padStart(2, '0')}`
    return {
      clave,
      corto: mes.slice(0, 3),
      largo: `${mes} ${anio}`,
      suma: sumar(cobrosDe(cobros, clave)),
    }
  })
}

/** Los últimos 5 años, contando el actual. */
export function porAnio(cobros: Cobro[], anio: string): Barra[] {
  return [4, 3, 2, 1, 0].map((n) => {
    const clave = String(Number(anio) - n)
    return { clave, corto: clave, largo: clave, suma: sumar(cobrosDe(cobros, clave)) }
  })
}

/** Ya pasaron las 48 horas y la pasarela no lo ha liberado. */
export const atrasado = (r: PagoReserva, hoy: string) =>
  r.estado === 'por_liberar' && r.limite < hoy

/** El siguiente pago que debe llegar; los atrasados se avisan aparte. */
export function proximoPago(f: Finanzas): PagoReserva | undefined {
  return f.reservas
    .filter(
      (r) =>
        (r.estado === 'programado' || r.estado === 'por_liberar') &&
        !atrasado(r, f.hoy) &&
        r.neto > 0,
    )
    .sort((a, b) => a.limite.localeCompare(b.limite))[0]
}

export const multasPendientes = (multas: Multa[]) =>
  multas.filter((m) => m.estado === 'pendiente').reduce((t, m) => t + centavos(m.monto), 0) / 100

export function estadoPago(
  r: PagoReserva,
  hoy: string,
): { texto: string; tono?: 'pendiente' | 'parado' } {
  if (atrasado(r, hoy)) return { texto: 'Atrasado', tono: 'pendiente' }
  return {
    texto: {
      programado: 'Programado',
      por_liberar: 'Por liberar',
      liberado: 'Liberado',
      cancelada: 'Reserva cancelada',
    }[r.estado],
  }
}

export function estadoReclamacion(r: Pick<Reclamacion, 'estado'>): {
  texto: string
  tono?: 'pendiente'
} {
  if (r.estado === 'resuelta') return { texto: 'Resuelta' }
  return { texto: r.estado === 'abierta' ? 'Enviada' : 'En revisión', tono: 'pendiente' }
}

export const nombreReserva = (r: { evento: string | null; cliente: string }) =>
  `${tipoEvento(r.evento)} · ${r.cliente}`

/** `$12,500` o `$12,500.50`: los centavos solo cuando hay. */
export const pesos = (n: number) => formatMoney(n, { cents: !Number.isInteger(Number(n)) })

/** Lo que se descuenta, con signo menos; en cero no lleva signo. */
export const descuento = (n: number) => (Number(n) > 0 ? `−${pesos(n)}` : pesos(0))

/** Lo que escribe la persona ("1,250.50") a pesos; `null` si no es un monto válido. */
export function leerMonto(texto: string): number | null {
  const limpio = texto.replace(/[$\s]/g, '')
  if (!/^(\d{1,3}(,\d{3})+|\d{1,8})(\.\d{1,2})?$/.test(limpio)) return null
  return Number(limpio.replace(/,/g, ''))
}

/** Una celda que empieza con = + - @ se abriría como fórmula en Excel. */
const celda = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`

export function csvPagos(reservas: PagoReserva[], hoy: string): string {
  return [
    ['Folio', 'Evento', 'Cliente', 'Fecha del evento', 'Cobrado', 'Comisión de ORGANICE']
      .concat(['Cuota de la pasarela', 'Recibes', 'Estado'])
      .map(celda),
    ...reservas.map((r) =>
      [
        r.folio,
        tipoEvento(r.evento),
        r.cliente,
        formatDate(r.dia),
        Number(r.bruto).toFixed(2),
        Number(r.comision).toFixed(2),
        Number(r.pasarela).toFixed(2),
        Number(r.neto).toFixed(2),
        estadoPago(r, hoy).texto,
      ].map(celda),
    ),
  ]
    .map((f) => f.join(','))
    .join('\n')
}

export function descargarPagos(reservas: PagoReserva[], hoy: string) {
  const url = URL.createObjectURL(
    new Blob(['﻿' + csvPagos(reservas, hoy)], { type: 'text/csv;charset=utf-8' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = `finanzas-${hoy}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
