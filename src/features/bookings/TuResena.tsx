import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import {
  EstrellasFijas,
  FotosDeResena,
  reportarCalificacion,
  Reportar,
  type MiResena,
} from '@/features/reviews'
import { BotonMovil } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import type { Reserva } from './api'
import s from './Reservas.module.css'

/**
 * RF-043 y RF-120 · En el detalle de una reserva que ya pasó: calificar, ver lo que se escribió y
 * reportar la calificación que le pusieron si es injusta.
 */
export function TuResena({ r, mia, celular }: { r: Reserva; mia?: MiResena; celular?: boolean }) {
  const { client } = useAuth()
  const [reportando, setReportando] = useState(false)
  const [reporte, setReporte] = useState(false)
  if (!mia || (!mia.resena && !mia.puede && !mia.me_calificaron)) return null
  const dia = formatDate(mia.hasta, { timeZone: r.zona })
  const a = `/reservas/${r.id}/calificar`
  const boton = (texto: string, principal: boolean) =>
    celular ? (
      <BotonMovil a={a} secundario={!principal}>
        {texto}
      </BotonMovil>
    ) : (
      <Link to={a} className={s.boton} data-tipo={principal ? 'oscuro' : undefined}>
        {texto}
      </Link>
    )
  const res = mia.resena

  return (
    <section className={celular ? s.resenaCelular : s.tarjeta} aria-labelledby="tu-resena">
      <h2 id="tu-resena">{res ? 'Tu reseña' : `¿Cómo te fue con ${r.proveedor}?`}</h2>
      {res ? (
        <>
          <EstrellasFijas valor={res.estrellas} />
          <p className={s.comentario}>{res.comentario}</p>
          <FotosDeResena rutas={res.fotos} autor="tu reseña" />
          {res.respuesta && (
            <p className={s.respuesta}>
              <strong>Respuesta de {r.proveedor}</strong>
              {res.respuesta}
            </p>
          )}
          <p className={s.nota}>
            {res.publicada
              ? `Publicada el ${formatDate(res.publicada, { timeZone: r.zona })}.`
              : `Se publica cuando ${r.proveedor} también te califique, o el ${dia}. Mientras tanto la puedes cambiar.`}
          </p>
          {mia.puede && boton('Cambiar mi reseña', false)}
        </>
      ) : mia.puede ? (
        <>
          <p className={s.nota}>
            Tu reseña les ayuda a otras personas a elegir. Tienes hasta el {dia}.
          </p>
          {boton('Escribir reseña', true)}
        </>
      ) : (
        <p className={s.nota}>Ya pasaron los 14 días para calificar este evento.</p>
      )}
      {mia.me_calificaron && (
        <p className={s.nota}>
          {r.proveedor} ya te calificó; cuenta en{' '}
          <Link to="/cuenta" className={s.enlaceTexto}>
            tu promedio
          </Link>
          .{' '}
          {mia.reporte || reporte ? (
            'Reportaste esa calificación y el equipo la está revisando.'
          ) : (
            <button type="button" className={s.enlaceTexto} onClick={() => setReportando(true)}>
              ¿Te parece injusta? Repórtala
            </button>
          )}
        </p>
      )}
      {reportando && (
        <Reportar
          titulo="Reportar calificación"
          enviar={(motivo, nota) => reportarCalificacion(client, r.id, motivo, nota)}
          alCerrar={() => setReportando(false)}
          alReportar={() => {
            setReportando(false)
            setReporte(true)
          }}
        />
      )}
    </section>
  )
}
