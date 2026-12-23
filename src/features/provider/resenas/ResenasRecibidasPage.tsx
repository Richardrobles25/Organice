import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import {
  leerRecibidas,
  ResumenResenas,
  TarjetaResena,
  type ResenaRecibida,
  type ResenasRecibidas,
} from '@/features/reviews'
import { Pastillas } from '@/shared/components'
import type { MiNegocio } from '../registro/api'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { NavCel } from '../reservas/comun'
import s from '../reservas/ReservasProveedor.module.css'
import { useEsCelular } from '../reservas/useEsCelular'
import { Responder } from './Responder'
import r from './Recibidas.module.css'

// Bloque A6 · Reseñas recibidas (Figma · "Reseñas recibidas"): el proveedor las lee, responde una vez
// a cada una y reporta las falsas u ofensivas (RF-043 a RF-045).

type Pestana = 'todas' | 'pendientes' | 'respondidas'
const VACIO: Record<Pestana, string> = {
  todas: '',
  pendientes: 'Ya respondiste todas tus reseñas.',
  respondidas: 'Todavía no respondes ninguna reseña.',
}

export function ResenasRecibidasPage() {
  const celular = useEsCelular()
  return (
    <MarcoProveedor sinBarra={celular}>
      {(negocio) => <Recibidas negocio={negocio} celular={celular} />}
    </MarcoProveedor>
  )
}

function Recibidas({ negocio, celular }: { negocio: MiNegocio; celular: boolean }) {
  const { client } = useAuth()
  const [datos, setDatos] = useState<ResenasRecibidas | null>()
  const [pestana, setPestana] = useState<Pestana>('todas')
  useEffect(() => {
    let vigente = true
    leerRecibidas(client).then(
      (d) => vigente && setDatos(d?.resenas ? d : null),
      () => vigente && setDatos(null),
    )
    return () => {
      vigente = false
    }
  }, [client])

  const grupos: Record<Pestana, ResenaRecibida[]> = {
    todas: datos?.resenas ?? [],
    pendientes: (datos?.resenas ?? []).filter((x) => !x.respondida),
    respondidas: (datos?.resenas ?? []).filter((x) => x.respondida),
  }
  const opciones = (
    [
      ['todas', 'Todas'],
      ['pendientes', 'Sin responder'],
      ['respondidas', 'Respondidas'],
    ] as const
  ).map(([valor, texto]) => ({ valor, texto, n: grupos[valor].length }))

  const responder = (id: string, respuesta: string, respondida: string) =>
    setDatos(
      (d) =>
        d && {
          ...d,
          resenas: d.resenas.map((x) => (x.id === id ? { ...x, respuesta, respondida } : x)),
        },
    )

  const lista =
    datos === undefined ? (
      <div className={s.cargando} aria-busy="true" />
    ) : datos === null ? (
      <p className={s.vacio}>No pudimos cargar tus reseñas. Intenta de nuevo.</p>
    ) : !datos.total ? (
      <p className={s.vacio}>
        Todavía no tienes reseñas. Tus clientes pueden calificarte cuando termina su evento, y se
        publican cuando los dos califican o a los 14 días.
      </p>
    ) : !grupos[pestana].length ? (
      <p className={s.vacio}>{VACIO[pestana]}</p>
    ) : (
      <ul className={r.lista}>
        {grupos[pestana].map((x) => (
          <TarjetaResena
            key={x.id}
            r={x}
            negocio={negocio.nombre}
            enlace={
              <Link to={`/proveedor/reservas/${x.reserva}`} className={r.reserva}>
                Ver la reserva
              </Link>
            }
            pie={
              <Responder
                id={x.id}
                respuesta={x.respuesta}
                respondida={x.respondida}
                zona={negocio.zonaHoraria}
                alResponder={(respuesta, cuando) => responder(x.id, respuesta, cuando)}
              />
            }
          />
        ))}
      </ul>
    )

  if (celular)
    return (
      <div className={s.celular}>
        <NavCel atras="/proveedor" titulo="Reseñas" />
        {datos && <ResumenResenas r={datos} />}
        {datos && datos.total > 0 && (
          <Pastillas
            etiqueta="Filtrar reseñas"
            valor={pestana}
            onCambio={setPestana}
            opciones={opciones.map((o) => ({ valor: o.valor, texto: `${o.texto} (${o.n})` }))}
          />
        )}
        {lista}
      </div>
    )

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Reseñas</h1>
          <p className={s.atenuado}>
            Responde una vez a cada reseña. Tu cliente recibe un aviso y tu respuesta es pública.
          </p>
        </div>
      </header>
      {datos && datos.total > 0 && (
        <div className={s.barra}>
          <div className={s.pestanas} role="group" aria-label="Filtrar reseñas">
            {opciones.map((o) => (
              <button
                key={o.valor}
                type="button"
                aria-pressed={pestana === o.valor}
                onClick={() => setPestana(o.valor)}
              >
                {o.texto}
                <small>{o.n}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={s.dos}>
        <div className={s.columna}>{lista}</div>
        <div className={s.columna}>
          {datos && datos.total > 0 && (
            <section className={s.tarjeta} aria-label="Tu promedio">
              <ResumenResenas r={datos} />
            </section>
          )}
          <div className={s.aviso}>
            <div>
              <strong>Así funcionan</strong>
              <p>
                Solo opinan quienes apartaron contigo y ya tuvieron su evento. Una reseña no se
                quita por estar en desacuerdo; si es falsa u ofensiva, repórtala y el equipo la
                revisa.
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
