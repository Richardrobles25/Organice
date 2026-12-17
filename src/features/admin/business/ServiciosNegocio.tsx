import { useState } from 'react'
import { Link } from 'react-router'
import { VisorFotos } from '@/features/media'
import { porUnidad } from '@/features/provider/catalogo/catalogo'
import { nombreCategoria } from '@/features/provider/catalogo/servicio'
import { fotoChica } from '@/shared/lib/archivos'
import { formatMoney, formatNumber } from '@/shared/lib/formato'
import { contarFotos, dondeRevisar, type GrupoFotos } from '../fotos/api'
import type { NegocioRevision } from './api'
import type { DetalleServicio } from './api-servicios'
import a from './Admin.module.css'
import s from './Negocio.module.css'

// RF-085 y RF-095 · Los servicios de un negocio en Administración · Negocios: tarjetas con su foto,
// precio y estado. Cada una abre el servicio ahí mismo, sin salir del negocio.

type Servicio = NegocioRevision['servicios'][number]

const ESTADO: Record<string, string> = {
  publicado: 'Publicado',
  en_revision: 'En revisión',
  borrador: 'Borrador',
}

const ESTADO_PERMISO: Record<string, string> = {
  aprobado: 'Aprobado',
  en_revision: 'Por revisar',
  correcciones: 'Pidió corrección',
}

const precioDe = (d?: DetalleServicio) =>
  d?.precio
    ? `${d.variasTarifas ? 'Desde ' : ''}${formatMoney(d.precio.monto, { cents: false })} por ${porUnidad(d.precio.unidad)}`
    : null

function capacidadDe(d?: DetalleServicio) {
  if (!d?.maximo) return null
  return d.minimo
    ? `De ${formatNumber(d.minimo)} a ${formatNumber(d.maximo)} invitados`
    : `Hasta ${formatNumber(d.maximo)} invitados`
}

const Estado = ({ estado }: { estado: string }) => (
  <span className={a.estado} data-estado={estado}>
    {ESTADO[estado] ?? estado}
  </span>
)

export function ServiciosNegocio({
  servicios,
  detalles,
  porRevisar,
}: {
  servicios: Servicio[]
  detalles?: Record<string, DetalleServicio>
  porRevisar?: GrupoFotos
}) {
  return (
    <>
      {porRevisar && (
        <ul className={s.pendientes} aria-label="Fotos por revisar">
          {porRevisar.lugares.map((l) => (
            <li key={l.clave}>
              <span>
                <strong>{l.nombre}</strong> tiene {contarFotos(l.fotos.length)} por revisar
              </span>
              <Link to={dondeRevisar(l)} className={a.cambiar}>
                Revisar fotos
              </Link>
            </li>
          ))}
        </ul>
      )}
      {servicios.length === 0 ? (
        <p className={a.vacio}>Todavía no da de alta servicios.</p>
      ) : (
        <ul className={s.servicios}>
          {servicios.map((x) => {
            const d = detalles?.[x.id]
            const portada = d?.fotos[0]
            return (
              <li key={x.id}>
                <Link to={`?servicio=${x.id}`} className={s.servicio}>
                  <span className={s.foto}>
                    {portada ? (
                      <img src={fotoChica(portada.url)} alt="" loading="lazy" />
                    ) : (
                      detalles && 'Sin fotos'
                    )}
                  </span>
                  <span className={s.texto}>
                    <span className={s.cabeza}>
                      <strong>{x.nombre}</strong>
                      <Estado estado={x.estado} />
                    </span>
                    <span>
                      {[nombreCategoria(x.categoria), capacidadDe(d)].filter(Boolean).join(' · ')}
                    </span>
                    <span className={s.precio}>{detalles && (precioDe(d) ?? 'Sin precio')}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

export function ServicioNegocio({
  servicio,
  detalle: d,
  permisos,
}: {
  servicio: Servicio
  detalle?: DetalleServicio
  permisos: NegocioRevision['permisos']
}) {
  const [viendo, setViendo] = useState<number>()
  const fotos = d?.fotos ?? []
  // Los permisos se guardan por lugar; los que no tienen lugar se ven en su pestaña.
  const suyos = servicio.lugar ? permisos.filter((p) => p.lugar === servicio.lugar) : []
  const datos: [string, string | null | undefined][] = [
    ['Categoría', nombreCategoria(servicio.categoria)],
    ['Precio', precioDe(d)],
    ['Capacidad', capacidadDe(d)],
    [
      'Duración',
      d?.minutos ? `${formatNumber(d.minutos / 60, d.minutos % 60 ? 1 : 0)} horas` : null,
    ],
    ['Dirección', servicio.lugar],
  ]

  return (
    <>
      <section className={a.tarjeta}>
        <div className={a.tituloNegocio}>
          <h2>{servicio.nombre}</h2>
          <Estado estado={servicio.estado} />
        </div>
        {fotos.length > 0 ? (
          <ul className={s.fotos}>
            {fotos.map((f, i) => (
              <li key={f.id}>
                <button
                  type="button"
                  aria-label={`Ver foto ${i + 1} en grande`}
                  onClick={() => setViendo(i)}
                >
                  <img src={fotoChica(f.url)} alt="" loading="lazy" />
                </button>
                {f.pendiente && <small>Por revisar</small>}
              </li>
            ))}
          </ul>
        ) : (
          d && <p className={a.atenuado}>Este servicio no tiene fotos.</p>
        )}
        {viendo !== undefined && (
          <VisorFotos fotos={fotos} inicio={viendo} alCerrar={() => setViendo(undefined)} />
        )}
      </section>

      <div className={s.mitades}>
        <section className={a.tarjeta}>
          <h2>Datos del servicio</h2>
          {d?.descripcion && <p className={s.descripcion}>{d.descripcion}</p>}
          <dl className={a.ficha}>
            {datos.map(
              ([k, v]) =>
                v && (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ),
            )}
          </dl>
        </section>
        <section className={a.tarjeta}>
          <h2>Qué incluye</h2>
          {d?.incluye.length ? (
            <ul className={s.incluye}>
              {d.incluye.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : (
            <p className={a.atenuado}>No lo ha escrito.</p>
          )}
          {!!d?.adicionales.length && (
            <>
              <h3 className={s.subtitulo}>Se puede agregar</h3>
              <ul className={s.renglones}>
                {d.adicionales.map((x) => (
                  <li key={x.nombre}>
                    <span>{x.nombre}</span>
                    <span>{formatMoney(x.precio, { cents: false })}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {suyos.length > 0 && (
            <>
              <h3 className={s.subtitulo}>Permisos</h3>
              <ul className={s.renglones}>
                {suyos.map((p) => (
                  <li key={p.id}>
                    <span>{p.requisito}</span>
                    <span>{ESTADO_PERMISO[p.status] ?? p.status}</span>
                  </li>
                ))}
              </ul>
              <Link to="?ver=documentos" className={a.cambiar}>
                Ver los permisos
              </Link>
            </>
          )}
        </section>
      </div>
    </>
  )
}
