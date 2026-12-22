import { useState } from 'react'
import { Link } from 'react-router'
import { formatDate } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { useEsCelular } from '../reservas/useEsCelular'
import s from '../reservas/ReservasProveedor.module.css'
import type { Finanzas } from './api'
import { PestanasFinanzas } from './comun'
import { useFinanzas } from './useFinanzas'
import {
  atrasado,
  cobrosDe,
  descargarPagos,
  descuento,
  multasPendientes,
  nombreReserva,
  pesos,
  porAnio,
  porMes,
  proximoPago,
  sumar,
  type Barra,
} from './finanzas'
import f from './Finanzas.module.css'

// Bloque B5 · Finanzas del negocio (RF-073): cuánto pagaron los clientes, qué se descuenta y cuándo
// llega. Escritorio según Figma (506:8586); el celular lleva su propio diseño.

export function FinanzasPage() {
  return <MarcoProveedor seccion="finanzas">{() => <Resumen />}</MarcoProveedor>
}

function Resumen() {
  const celular = useEsCelular()
  const { datos } = useFinanzas()
  if (datos === undefined) return <div className={s.cargando} aria-busy="true" />
  if (datos === null)
    return <p className={s.vacio}>No pudimos cargar tus finanzas. Intenta de nuevo.</p>
  return celular ? <ResumenCelular d={datos} /> : <ResumenEscritorio d={datos} />
}

const cuantas = (n: number) => (n === 1 ? 'De 1 reserva' : `De ${n} reservas`)

function ResumenEscritorio({ d }: { d: Finanzas }) {
  const anio = d.hoy.slice(0, 4)
  const mes = sumar(cobrosDe(d.cobros, d.hoy.slice(0, 7)))
  const total = sumar(cobrosDe(d.cobros, anio))
  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Finanzas</h1>
          <p className={s.atenuado}>
            Cuánto te han pagado, qué se descuenta y cuándo llega a tu cuenta.
          </p>
        </div>
        <button
          type="button"
          className={s.boton}
          disabled={d.reservas.length === 0}
          onClick={() => descargarPagos(d.reservas, d.hoy)}
        >
          Descargar reporte
        </button>
      </header>
      <PestanasFinanzas activa="resumen" />
      <Atrasados d={d} />
      <dl className={f.kpis}>
        <Kpi k="Cobrado este mes" v={pesos(mes.bruto)} nota={cuantas(mes.reservas)} />
        <Kpi k={`Cobrado en ${anio}`} v={pesos(total.bruto)} nota={cuantas(total.reservas)} />
        <Kpi
          k="Comisión de ORGANICE del mes"
          v={descuento(mes.comision)}
          nota="Se descuenta de cada pago"
        />
        <Kpi
          k="Recibes de este mes"
          v={pesos(mes.neto)}
          nota={
            mes.pasarela > 0
              ? `Menos ${pesos(mes.pasarela)} de la pasarela`
              : 'Después de la comisión'
          }
        />
      </dl>
      <div className={f.dos}>
        <Grafica d={d} />
        <div className={s.columna}>
          <Proximo d={d} />
          <NoRetiene />
        </div>
      </div>
    </>
  )
}

function ResumenCelular({ d }: { d: Finanzas }) {
  const anio = d.hoy.slice(0, 4)
  const mes = sumar(cobrosDe(d.cobros, d.hoy.slice(0, 7)))
  const total = sumar(cobrosDe(d.cobros, anio))
  return (
    <div className={s.celular}>
      <h1>Finanzas</h1>
      <PestanasFinanzas activa="resumen" />
      <Atrasados d={d} />
      <section className={s.tarjeta} aria-label="Este mes">
        <div className={f.principal}>
          <span>Recibes de este mes</span>
          <strong>{pesos(mes.neto)}</strong>
        </div>
        <dl className={s.cuentas}>
          <div>
            <dt>Cobrado</dt>
            <dd>{pesos(mes.bruto)}</dd>
          </div>
          <div>
            <dt>Comisión de ORGANICE</dt>
            <dd>{descuento(mes.comision)}</dd>
          </div>
          {mes.pasarela > 0 && (
            <div>
              <dt>Cuota de la pasarela</dt>
              <dd>{descuento(mes.pasarela)}</dd>
            </div>
          )}
          <div className={s.total}>
            <dt>Cobrado en {anio}</dt>
            <dd>{pesos(total.bruto)}</dd>
          </div>
        </dl>
      </section>
      <Proximo d={d} />
      <Grafica d={d} />
      <NoRetiene />
      <button
        type="button"
        className={s.boton}
        disabled={d.reservas.length === 0}
        onClick={() => descargarPagos(d.reservas, d.hoy)}
      >
        Descargar reporte
      </button>
    </div>
  )
}

function Kpi({ k, v, nota }: { k: string; v: string; nota: string }) {
  return (
    <div className={f.kpi}>
      <dt>{k}</dt>
      <dd>
        {v}
        <small>{nota}</small>
      </dd>
    </div>
  )
}

function Atrasados({ d }: { d: Finanzas }) {
  const lista = d.reservas.filter((r) => atrasado(r, d.hoy) && r.reclamable)
  if (lista.length === 0) return null
  return (
    <div className={s.aviso}>
      <div>
        <strong>
          {lista.length === 1
            ? 'Un pago ya debió llegar'
            : `${lista.length} pagos ya debieron llegar`}
        </strong>
        <p>
          Pasaron más de 48 horas del evento. Si no lo ves en tu cuenta,{' '}
          <Link
            to={
              lista.length === 1
                ? `/proveedor/reclamaciones?reserva=${lista[0]!.id}`
                : '/proveedor/reclamaciones'
            }
          >
            repórtalo aquí
          </Link>
          .
        </p>
      </div>
    </div>
  )
}

function Proximo({ d }: { d: Finanzas }) {
  const r = proximoPago(d)
  const multas = multasPendientes(d.multas)
  return (
    <section className={s.tarjeta} aria-labelledby="proximo-pago">
      <h3 id="proximo-pago">Próximo pago</h3>
      {r ? (
        <>
          <strong className={s.grande}>{pesos(r.neto)}</strong>
          <p className={s.atenuado}>
            {nombreReserva(r)}, evento del {formatDate(r.dia)}. Es lo cobrado hasta hoy, ya sin la
            comisión. Se libera de 24 a 48 horas después del evento.
          </p>
        </>
      ) : (
        <p className={s.atenuado}>No tienes pagos por recibir.</p>
      )}
      {multas > 0 && (
        <p className={s.atenuado}>
          Se te descontarán {pesos(multas)} de multa por cancelar fuera de las 24 horas.
        </p>
      )}
      <Link to="/proveedor/finanzas/pagos" className={s.boton}>
        Ver todos los pagos
      </Link>
    </section>
  )
}

function NoRetiene() {
  return (
    <div className={s.aviso}>
      <div>
        <strong>ORGANICE no guarda tu dinero</strong>
        <p>La pasarela manda tu parte directo a tu cuenta, ya sin la comisión.</p>
      </div>
    </div>
  )
}

function Grafica({ d }: { d: Finanzas }) {
  const anio = d.hoy.slice(0, 4)
  const [vista, setVista] = useState<'mes' | 'anio'>('mes')
  const [elegida, setElegida] = useState<string>()
  const barras: Barra[] = vista === 'mes' ? porMes(d.cobros, anio) : porAnio(d.cobros, anio)
  const actual =
    barras.find((b) => b.clave === elegida) ??
    barras.find((b) => b.clave === (vista === 'mes' ? d.hoy.slice(0, 7) : anio))!
  const maximo = Math.max(...barras.map((b) => b.suma.bruto), 1)
  const cambiar = (v: 'mes' | 'anio') => {
    setVista(v)
    setElegida(undefined)
  }
  return (
    <section className={s.tarjeta} aria-labelledby="cobrado-grafica">
      <div className={f.cabGrafica}>
        <h2 id="cobrado-grafica">
          {vista === 'mes' ? `Cobrado por mes, ${anio}` : 'Cobrado por año'}
        </h2>
        <div className={s.pestanas} role="group" aria-label="Ver por">
          <button type="button" aria-pressed={vista === 'mes'} onClick={() => cambiar('mes')}>
            Mes
          </button>
          <button type="button" aria-pressed={vista === 'anio'} onClick={() => cambiar('anio')}>
            Año
          </button>
        </div>
      </div>
      <div className={f.barras} role="group" aria-label="Elige un periodo para ver su detalle">
        {barras.map((b) => (
          <button
            key={b.clave}
            type="button"
            aria-pressed={b.clave === actual.clave}
            aria-label={`${b.largo}: ${pesos(b.suma.bruto)}`}
            onClick={() => setElegida(b.clave)}
          >
            <span className={f.carril}>
              <i style={{ height: `${(b.suma.bruto / maximo) * 100}%` }} />
            </span>
            <small>{b.corto}</small>
          </button>
        ))}
      </div>
      <dl className={f.detalle} aria-live="polite">
        <div>
          <dt>{actual.largo.replace(` ${anio}`, '')}</dt>
          <dd>{pesos(actual.suma.bruto)}</dd>
        </div>
        <div>
          <dt>Comisión</dt>
          <dd>{descuento(actual.suma.comision)}</dd>
        </div>
        <div>
          <dt>Recibes</dt>
          <dd>{pesos(actual.suma.neto)}</dd>
        </div>
      </dl>
    </section>
  )
}
