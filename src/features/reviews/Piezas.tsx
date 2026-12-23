import { useState, type ReactNode } from 'react'
import { useAuth } from '@/features/auth'
import { VisorFotos } from '@/features/media'
import { tipoEvento } from '@/features/provider/reservas/reservas'
import { fotoChica, urlPublica } from '@/shared/lib/archivos'
import { formatDate, formatMonthYear, formatNumber } from '@/shared/lib/formato'
import { cuantas, MINIMO_RESUMEN, reportarResena, TEMAS, type Resena, type Resumen } from './api'
import { EstrellasFijas } from './Estrellas'
import { Reportar } from './Reportar'
import s from './Resenas.module.css'

/** Las fotos de una reseña; al tocar una se ven en grande. */
export function FotosDeResena({ rutas, autor }: { rutas: string[]; autor: string }) {
  const { client } = useAuth()
  const [viendo, setViendo] = useState<number>()
  if (!rutas.length) return null
  const fotos = rutas.map((r) => ({ id: r, url: urlPublica(client, r) }))
  return (
    <>
      <div className={s.fotos}>
        {fotos.map((f, i) => (
          <button
            key={f.id}
            type="button"
            aria-label={`Ver foto ${i + 1} de ${fotos.length} de ${autor}`}
            onClick={() => setViendo(i)}
          >
            <img src={fotoChica(f.url)} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      {viendo !== undefined && (
        <VisorFotos fotos={fotos} inicio={viendo} alCerrar={() => setViendo(undefined)} />
      )}
    </>
  )
}

/** Una reseña publicada. `pie` va en lugar de la respuesta (el proveedor la escribe ahí). */
export function TarjetaResena({
  r,
  negocio,
  pie,
  enlace,
}: {
  r: Resena
  negocio: string
  pie?: ReactNode
  /** Junto a la fecha: el proveedor abre desde ahí la reserva. */
  enlace?: ReactNode
}) {
  const { client, session } = useAuth()
  const [reportando, setReportando] = useState(false)
  const [reportada, setReportada] = useState(r.reportada)
  return (
    <li className={s.resena}>
      <p className={s.quien}>
        <strong>{r.autor}</strong>
        <EstrellasFijas valor={r.estrellas} />
      </p>
      <p className={s.deQue}>
        {[
          r.evento && r.evento !== 'otro' && tipoEvento(r.evento),
          formatMonthYear(r.fecha),
          r.servicio,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className={s.texto}>{r.comentario}</p>
      <FotosDeResena rutas={r.fotos} autor={r.autor} />
      {pie ??
        (r.respuesta && (
          <blockquote className={s.respuesta}>
            <strong>Respuesta de {negocio}</strong>
            <p>{r.respuesta}</p>
          </blockquote>
        ))}
      <p className={s.abajo}>
        <span>
          Publicada el {formatDate(r.publicada)}
          {enlace && <> · {enlace}</>}
        </span>
        {session &&
          !r.mia &&
          (reportada ? (
            <span>La reportaste</span>
          ) : (
            <button type="button" className={s.enlace} onClick={() => setReportando(true)}>
              Reportar
            </button>
          ))}
      </p>
      {reportando && (
        <Reportar
          titulo="Reportar reseña"
          enviar={(motivo, nota) => reportarResena(client, r.id, motivo, nota)}
          alCerrar={() => setReportando(false)}
          alReportar={() => {
            setReportando(false)
            setReportada(true)
          }}
        />
      )}
    </li>
  )
}

/** Promedio, cuántas hay de cada una y, con suficientes reseñas, cada tema. */
export function ResumenResenas({ r }: { r: Resumen }) {
  if (!r.total || r.promedio === null) return null
  const completo = r.total >= MINIMO_RESUMEN
  return (
    <div className={s.resumen}>
      <div className={s.promedio}>
        <strong>{formatNumber(r.promedio, 1)}</strong>
        <span>
          <EstrellasFijas valor={r.promedio} />
          <small>{cuantas(r.total)}</small>
        </span>
      </div>
      {completo && (
        <>
          <Barras
            titulo="Cuántas hay de cada una"
            filas={r.estrellas.map((n, i) => ({
              nombre: `${5 - i}`,
              lector: `${5 - i} ${i === 4 ? 'estrella' : 'estrellas'}: ${n}`,
              parte: n / r.total,
              dato: `${n}`,
            }))}
          />
          <Barras
            titulo="Promedio de cada tema"
            anchas
            filas={TEMAS.filter(([k]) => r.temas[k] !== null).map(([k, nombre]) => ({
              nombre,
              parte: r.temas[k]! / 5,
              dato: formatNumber(r.temas[k]!, 1),
            }))}
          />
        </>
      )}
    </div>
  )
}

export function Barras({
  titulo,
  filas,
  anchas,
}: {
  titulo: string
  filas: { nombre: string; lector?: string; parte: number; dato: string }[]
  anchas?: boolean
}) {
  if (!filas.length) return null
  return (
    <ul className={s.barras} aria-label={titulo} data-anchas={anchas || undefined}>
      {filas.map((f) => (
        <li key={f.nombre} aria-label={f.lector ?? `${f.nombre}: ${f.dato} de 5`}>
          <span>{f.nombre}</span>
          <i>
            <b style={{ width: `${Math.round(f.parte * 100)}%` }} />
          </i>
          <span>{f.dato}</span>
        </li>
      ))}
    </ul>
  )
}
