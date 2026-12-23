import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { FormularioResena, leerMisResenas, type MiResena } from '@/features/reviews'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate, formatDays } from '@/shared/lib/formato'
import { leerReservas, type Reserva } from './api'
import { Marco } from './Marco'
import s from './Reservas.module.css'

// Bloque A6 · RF-043 · El cliente califica al proveedor después de su evento (Figma · "Califica a…").
// Hasta que se publica la puede cambiar; se publica cuando los dos calificaron o a los 14 días.

export function CalificarPage() {
  return (
    <Marco activo="/reservas" titulo="Calificar" plano>
      <Calificar />
    </Marco>
  )
}

function Calificar() {
  const { id = '' } = useParams()
  const { client, session } = useAuth()
  const navegar = useNavigate()
  const [datos, setDatos] = useState<{ r?: Reserva; mia?: MiResena } | null>()

  useEffect(() => {
    let vigente = true
    Promise.all([leerReservas(client), leerMisResenas(client)]).then(
      ([reservas, mias]) =>
        vigente &&
        setDatos({
          r: reservas.find((x) => x.id === id),
          mia: mias.find((x) => x.reserva === id),
        }),
      () => vigente && setDatos(null),
    )
    return () => {
      vigente = false
    }
  }, [client, id])

  if (datos === undefined) return <div className={s.cargando} aria-busy="true" />
  if (datos === null)
    return <p className={s.vacio}>No pudimos cargar tu reserva. Intenta de nuevo.</p>
  const { r, mia } = datos
  if (!r) return <p className={s.vacio}>No encontramos esa reserva.</p>
  if (!mia?.puede)
    return (
      <p className={s.vacio}>
        {mia?.resena
          ? 'Tu reseña ya se publicó y no se puede cambiar.'
          : mia
            ? 'Ya pasaron los 14 días para calificar este evento.'
            : 'Podrás calificar cuando termine tu evento.'}{' '}
        <Link to={`/reservas/${r.id}`}>Volver a la reserva</Link>
      </p>
    )

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Califica a {r.proveedor}</h1>
          <p className={s.atenuado}>
            Tienes hasta el {formatDate(mia.hasta, { timeZone: r.zona })}.
          </p>
        </div>
        <Link to={`/reservas/${r.id}`} className={s.boton}>
          Volver a la reserva
        </Link>
      </header>
      <div className={s.dos}>
        <FormularioResena
          mia={mia}
          negocio={r.proveedor}
          cuenta={session!.user.id}
          alPublicar={(nueva) =>
            navegar(`/reservas/${r.id}`, {
              replace: true,
              state: {
                aviso: nueva.resena?.publicada
                  ? 'Gracias. Tu reseña ya está publicada.'
                  : `Gracias. Tu reseña se publica cuando ${r.proveedor} también te califique, o a los 14 días de tu evento.`,
              },
            })
          }
        />
        <aside className={s.columna}>
          <section className={s.tarjeta}>
            <div className={s.ficha}>
              {r.foto ? <img src={fotoChica(r.foto)} alt="" /> : null}
              <div>
                <h2>{r.proveedor}</h2>
                <p className={s.atenuado}>{r.servicio}</p>
                <p className={s.atenuado}>{formatDays(r.dia, r.dias)}</p>
              </div>
            </div>
          </section>
          <div className={s.aviso}>
            <strong>Nadie ve primero la del otro</strong>
            <span>
              Tu reseña y la calificación que te ponga el proveedor se publican al mismo tiempo:
              cuando los dos califiquen o a los 14 días. Mientras tanto la puedes cambiar.
            </span>
          </div>
        </aside>
      </div>
    </>
  )
}
