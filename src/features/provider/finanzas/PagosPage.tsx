import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { formatDate } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { Estado, NavCel } from '../reservas/comun'
import { useEsCelular } from '../reservas/useEsCelular'
import s from '../reservas/ReservasProveedor.module.css'
import type { Finanzas, PagoReserva } from './api'
import { PestanasFinanzas } from './comun'
import { useFinanzas } from './useFinanzas'
import { descargarPagos, descuento, estadoPago, nombreReserva, pesos } from './finanzas'
import f from './Finanzas.module.css'

// Bloque B5 · Pagos de cada reserva (RF-073, Figma 506:8750): cobrado, comisión, lo que recibe y en
// qué va. El comprobante de cada depósito llega con la pasarela (RF-075).

const ESTADOS = ['Atrasado', 'Por liberar', 'Programado', 'Liberado', 'Reserva cancelada']

export function PagosPage() {
  return <MarcoProveedor seccion="finanzas">{() => <Pagos />}</MarcoProveedor>
}

function Pagos() {
  const celular = useEsCelular()
  const { datos } = useFinanzas()
  if (datos === undefined) return <div className={s.cargando} aria-busy="true" />
  if (datos === null)
    return <p className={s.vacio}>No pudimos cargar tus pagos. Intenta de nuevo.</p>
  return <Lista d={datos} celular={celular} />
}

function Lista({ d, celular }: { d: Finanzas; celular: boolean }) {
  const [anio, setAnio] = useState('')
  const [estado, setEstado] = useState('')
  const anios = [...new Set(d.reservas.map((r) => r.dia.slice(0, 4)))].sort().reverse()
  const visibles = useMemo(
    () =>
      d.reservas
        .filter((r) => !anio || r.dia.startsWith(anio))
        .filter((r) => !estado || estadoPago(r, d.hoy).texto === estado)
        .sort((a, b) => b.dia.localeCompare(a.dia)),
    [d, anio, estado],
  )
  const filtros = (
    <div className={f.filtros}>
      <select aria-label="Año del evento" value={anio} onChange={(e) => setAnio(e.target.value)}>
        <option value="">Todos los años</option>
        {anios.map((a) => (
          <option key={a}>{a}</option>
        ))}
      </select>
      <select aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value)}>
        <option value="">Todos los estados</option>
        {ESTADOS.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </div>
  )
  const vacio = (
    <p className={s.vacio}>
      {d.reservas.length === 0
        ? 'Cuando un cliente pague su anticipo, lo verás aquí.'
        : 'No hay pagos con esos filtros.'}
    </p>
  )

  if (celular)
    return (
      <div className={s.celular}>
        <NavCel atras="/proveedor/finanzas" titulo="Pagos" />
        <PestanasFinanzas activa="pagos" />
        {filtros}
        {visibles.length === 0 ? vacio : visibles.map((r) => <Tarjeta key={r.id} r={r} d={d} />)}
        <p className={s.atenuado}>Cada pago se libera de 24 a 48 horas después del evento.</p>
      </div>
    )

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Pagos</h1>
          <p className={s.atenuado}>
            Lo cobrado de cada reserva. Se libera de 24 a 48 horas después del evento.
          </p>
        </div>
        <button
          type="button"
          className={s.boton}
          disabled={visibles.length === 0}
          onClick={() => descargarPagos(visibles, d.hoy)}
        >
          Descargar
        </button>
      </header>
      <PestanasFinanzas activa="pagos" />
      {filtros}
      {visibles.length === 0 ? (
        vacio
      ) : (
        <div className={f.marcoTabla}>
          <table className={f.tabla}>
            <thead>
              <tr>
                <th scope="col">Evento</th>
                <th scope="col">Reserva</th>
                <th scope="col">Cobrado</th>
                <th scope="col">Comisión</th>
                <th scope="col">Pasarela</th>
                <th scope="col">Recibes</th>
                <th scope="col">Estado</th>
                <th scope="col">
                  <span className={f.oculto}>Acción</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((r) => (
                <tr key={r.id}>
                  <td>{formatDate(r.dia)}</td>
                  <td>
                    <Link to={`/proveedor/reservas/${r.id}`}>{nombreReserva(r)}</Link>
                    <small>{r.folio}</small>
                  </td>
                  <td>{pesos(r.bruto)}</td>
                  <td>{descuento(r.comision)}</td>
                  <td>{descuento(r.pasarela)}</td>
                  <td>
                    <strong>{pesos(r.neto)}</strong>
                  </td>
                  <td>
                    <Estado {...estadoPago(r, d.hoy)} />
                  </td>
                  <td>
                    <Reclamar r={r} clase={s.enlace} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function Reclamar({ r, clase }: { r: PagoReserva; clase: string }) {
  if (!r.reclamable) return null
  return (
    <Link
      to={`/proveedor/reclamaciones?reserva=${r.id}`}
      className={clase}
      aria-label={`Reclamar el pago de ${nombreReserva(r)}, ${r.folio}`}
    >
      Reclamar
    </Link>
  )
}

function Tarjeta({ r, d }: { r: PagoReserva; d: Finanzas }) {
  return (
    <section className={s.tarjeta} aria-label={`${nombreReserva(r)}, ${r.folio}`}>
      <div className={f.cabPago}>
        <Link to={`/proveedor/reservas/${r.id}`}>
          <strong>{nombreReserva(r)}</strong>
          <small>
            {formatDate(r.dia)} · {r.folio}
          </small>
        </Link>
        <Estado {...estadoPago(r, d.hoy)} />
      </div>
      <dl className={s.cuentas}>
        <div>
          <dt>Cobrado</dt>
          <dd>{pesos(r.bruto)}</dd>
        </div>
        <div>
          <dt>Comisión</dt>
          <dd>{descuento(r.comision)}</dd>
        </div>
        {r.pasarela > 0 && (
          <div>
            <dt>Pasarela</dt>
            <dd>{descuento(r.pasarela)}</dd>
          </div>
        )}
        <div className={s.total}>
          <dt>Recibes</dt>
          <dd>{pesos(r.neto)}</dd>
        </div>
      </dl>
      <Reclamar r={r} clase={s.boton} />
    </section>
  )
}
