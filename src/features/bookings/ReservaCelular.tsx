import { useState, type ReactNode } from 'react'
import { Alert } from '@/shared/components'
import {
  AvisoMovil,
  BotonMovil,
  Cuentas,
  FilaMovil,
  HojaMovil,
  HuecoPie,
  ListaMovil,
  PieMovil,
  movil,
} from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import {
  formatDate,
  formatDateLong,
  formatDateTime,
  formatDays,
  formatMoney,
  formatTime,
} from '@/shared/lib/formato'
import {
  activa,
  estadoReserva,
  faltaAnticipo,
  nombreExtra,
  pagaTodo,
  porPagar,
  type ExtraReservado,
  type Reserva,
} from './api'
import type { MiResena } from '@/features/reviews'
import { TuResena } from './TuResena'
import s from './celular.module.css'

// Detalle de una reserva en celular (Figma · Cliente · "3 · CELULAR · Mis reservas": 3 Anticipo
// pagado, 4 Más opciones, 5 Pagos, 6 Falta el anticipo, 7 Cambio propuesto, 9 Cancelada y
// 10 El proveedor canceló). Lo que falta pagar va en el pie; lo demás, a un toque.

const dinero = (n: number) => formatMoney(n, { cents: false })
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

export function ReservaCelular({
  r,
  aviso,
  propuesta,
  ahora,
  extras,
  mia,
}: {
  r: Reserva
  /** Cuándo se abrió la pantalla (para saber si sigue el reembolso completo). */
  ahora: number
  aviso?: string
  /** Los cargos extra que agregó al apartar. */
  extras: ExtraReservado[]
  /** Su reseña de este evento, si ya pasó. */
  mia?: MiResena
  /** El aviso de "el proveedor propone un cambio", con sus botones (el mismo de escritorio). */
  propuesta: ReactNode
}) {
  const [hoja, setHoja] = useState<'opciones' | 'pagos'>()
  const z = { timeZone: r.zona }
  const est = estadoReserva(r)
  const viva = activa(r)
  const sinAnticipo = viva && faltaAnticipo(r)
  const deuda = porPagar(r)
  const todo = pagaTodo(r)
  const cancelada = r.status === 'cancelada' || r.status === 'expirada'
  const puedeReprogramar =
    ['confirmada', 'anticipo_pagado', 'pagada'].includes(r.status) && !r.cambio_pendiente
  const reembolsoHasta = r.anticipo_pagado_el
    ? new Date(new Date(r.anticipo_pagado_el).getTime() + 7 * 86_400_000)
    : null
  const fecha = r.dias > 1 ? formatDays(r.dia, r.dias) : mayuscula(formatDateLong(r.dia))
  const horario = `${formatTime(r.inicio, z)} a ${formatTime(r.fin, z)}`

  return (
    <div className={movil.pantalla}>
      {aviso && <Alert type="success" title={aviso} duracion={6000} />}
      <div className={s.servicio}>
        <span className={s.miniatura}>{r.foto && <img src={fotoChica(r.foto)} alt="" />}</span>
        <span>
          <strong>{r.proveedor}</strong>
          <small>{r.servicio}</small>
          <small>Folio {r.folio}</small>
        </span>
      </div>
      <span className={s.etiqueta} data-atencion={est.tono === 'pendiente' || undefined}>
        {est.texto}
      </span>

      {cancelada ? (
        <div className={s.cabecera}>
          <h2>
            {r.status === 'expirada'
              ? 'La reserva expiró'
              : r.cancelo === 'proveedor'
                ? 'El proveedor canceló tu reserva'
                : 'Cancelaste tu reserva'}
          </h2>
          <p>
            {r.status === 'expirada'
              ? 'No llegó el pago a tiempo y la fecha se liberó. No se te cobró nada.'
              : r.cancelo === 'proveedor'
                ? `Te devolvemos todo lo que pagaste${r.pagado > 0 ? `, ${dinero(r.pagado)},` : ''} a tu forma de pago.`
                : `${r.cancelada_el ? `El ${formatDateTime(r.cancelada_el, z)}. ` : ''}Ya le avisamos al proveedor.`}
          </p>
          {r.motivo_cancelacion && (
            <Cuentas renglones={[{ concepto: 'Motivo', monto: r.motivo_cancelacion }]} />
          )}
        </div>
      ) : (
        <div className={s.cabecera}>
          <h2>{fecha}</h2>
          <p>
            {r.turno ? `${r.turno}, ` : ''}
            {horario}, {r.invitados ?? 0} invitados
          </p>
        </div>
      )}

      <TuResena r={r} mia={mia} celular />

      {r.cambio_pendiente?.pedidoPor === 'proveedor' && viva
        ? propuesta
        : r.cambio_pendiente && (
            <AvisoMovil titulo="Pediste cambiar la fecha">
              Al {formatDays(r.cambio_pendiente.fecha ?? r.dia, r.dias)}
              {r.cambio_pendiente.turno ? `, ${r.cambio_pendiente.turno.toLowerCase()}` : ''}.
              Mientras el proveedor responde, tu fecha actual sigue apartada y tus pagos no cambian.
            </AvisoMovil>
          )}

      {sinAnticipo && (
        <AvisoMovil
          atencion
          titulo={`Paga ${dinero(r.anticipo)}${r.anticipo_vence ? ` antes del ${formatDateTime(r.anticipo_vence, z)}` : ''}`}
        >
          Si no llega el pago, la fecha se libera y no se te cobra nada.
        </AvisoMovil>
      )}

      {viva && !sinAnticipo && deuda > 0 && (
        <Cuentas
          renglones={[
            { concepto: 'Saldo por pagar', monto: dinero(deuda), fuerte: true },
            {
              concepto: r.saldo_vence
                ? `Hasta el ${formatDate(r.saldo_vence, z)}, ${r.saldo_dias} ${r.saldo_dias === 1 ? 'día' : 'días'} antes de tu evento`
                : 'Antes de tu evento',
              monto: '',
            },
          ]}
        />
      )}

      <ListaMovil>
        <FilaMovil titulo="Escribir al proveedor" detalle="Por el chat" a="/mensajes" />
        <FilaMovil
          titulo={r.telefono ? 'Llamar' : 'Teléfono del proveedor'}
          detalle={r.telefono ?? 'Aparece aquí cuando pagues el anticipo'}
          accion={
            r.telefono
              ? { texto: 'Llamar', onClick: () => (location.href = `tel:${r.telefono}`) }
              : undefined
          }
        />
        <FilaMovil
          titulo="Pagos"
          detalle={todo ? 'Pago total y comprobantes' : 'Anticipo, saldo y comprobantes'}
          onClick={() => setHoja('pagos')}
        />
        {extras.length > 0 && (
          <FilaMovil titulo="Extras" detalle={extras.map(nombreExtra).join(', ')} />
        )}
        {r.notas && <FilaMovil titulo="Tu nota para el proveedor" detalle={r.notas} />}
        {viva && (
          <FilaMovil
            titulo="Más opciones"
            detalle="Cambiar la fecha, ver el evento o cancelar"
            onClick={() => setHoja('opciones')}
          />
        )}
        {!viva && (
          <FilaMovil
            titulo="Ver el evento"
            detalle={r.evento ?? 'Mi evento'}
            a={`/eventos/${r.evento_id}`}
          />
        )}
      </ListaMovil>

      {viva && reembolsoHasta && reembolsoHasta.getTime() > ahora && (
        <p className={s.nota}>
          Si cancelas antes del {formatDate(reembolsoHasta, z)} te devolvemos el anticipo completo.
        </p>
      )}

      <HuecoPie />
      {viva && deuda > 0 ? (
        <PieMovil
          precio={dinero(sinAnticipo ? r.anticipo : deuda)}
          nota={sinAnticipo ? (todo ? 'Total' : 'Anticipo') : 'Saldo'}
        >
          <BotonMovil disabled>
            {sinAnticipo ? (todo ? 'Pagar total' : 'Pagar anticipo') : 'Pagar saldo'}
          </BotonMovil>
        </PieMovil>
      ) : (
        <PieMovil>
          <BotonMovil a="/reservas" secundario>
            Ver mis reservas
          </BotonMovil>
        </PieMovil>
      )}

      <HojaMovil
        abierta={hoja === 'opciones'}
        titulo="Opciones de la reserva"
        onCerrar={() => setHoja(undefined)}
      >
        <ul className={movil.lista}>
          {puedeReprogramar && (
            <FilaMovil
              titulo="Cambiar la fecha"
              detalle="El proveedor tiene que aceptarla"
              a={`/reservas/${r.id}/reprogramar`}
            />
          )}
          <FilaMovil
            titulo="Ver el evento"
            detalle={r.evento ?? 'Mi evento'}
            a={`/eventos/${r.evento_id}`}
          />
          <FilaMovil
            titulo="Cancelar la reserva"
            detalle={
              reembolsoHasta && reembolsoHasta.getTime() > ahora
                ? `Hasta el ${formatDate(reembolsoHasta, z)} te devolvemos todo`
                : 'Revisa cuánto te devolvemos antes de confirmar'
            }
            a={`/reservas/${r.id}/cancelar`}
          />
        </ul>
      </HojaMovil>

      <HojaMovil abierta={hoja === 'pagos'} titulo="Pagos" onCerrar={() => setHoja(undefined)}>
        {r.total > 0 && (
          <div className={s.avance} aria-hidden="true">
            <span style={{ width: `${Math.round((r.pagado / r.total) * 100)}%` }} />
          </div>
        )}
        <Cuentas
          renglones={[
            {
              concepto: r.anticipo_pagado_el
                ? `${todo ? 'Pago total' : 'Anticipo pagado'}, ${formatDate(r.anticipo_pagado_el, z)}`
                : `${todo ? 'Pago total' : 'Anticipo'}${r.anticipo_vence ? `, antes del ${formatDate(r.anticipo_vence, z)}` : ''}`,
              monto: dinero(r.anticipo),
            },
            ...(!todo
              ? [
                  {
                    concepto: `Saldo${r.saldo_vence ? `, hasta el ${formatDate(r.saldo_vence, z)}` : ''}`,
                    monto: dinero(r.total - r.anticipo),
                  },
                ]
              : []),
            ...extras.map((x) => ({
              concepto: `Incluye ${nombreExtra(x)}`,
              monto: dinero(x.precio * x.cantidad),
            })),
            { concepto: 'Precio total', monto: dinero(r.total), fuerte: true },
            { concepto: 'Te falta pagar', monto: dinero(deuda), fuerte: true },
          ]}
        />
        <AvisoMovil>
          ¿Necesitas factura? Pídela al proveedor por el chat. Él la emite con su RFC.
        </AvisoMovil>
      </HojaMovil>
    </div>
  )
}
