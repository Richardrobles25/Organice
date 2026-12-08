import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import e from '../team/Equipo.module.css'
import { abierta, DERECHO, ESTADO, leerSolicitudes, plazo, type SolicitudPrivacidad } from './api'
import s from './Privacidad.module.css'

// Pieza 1.11 · RF-109 · Solicitudes de privacidad: lo que la gente pide sobre sus datos personales
// (acceso, corrección, borrado u oposición) con el plazo de la ley. Las atienden Soporte y los
// dueños; beige si les quedan 3 días hábiles o menos y rojo si ya venció.

type Filtro = 'abiertas' | 'por_vencer' | 'vencidas' | 'cerradas' | 'todas'

function coincide(x: SolicitudPrivacidad, f: Filtro) {
  const t = plazo(x).tono
  if (f === 'abiertas') return abierta(x)
  if (f === 'por_vencer') return t === 'por_vencer'
  if (f === 'vencidas') return t === 'vencida'
  if (f === 'cerradas') return !abierta(x)
  return true
}

export function PrivacidadAdminPage() {
  return (
    <MarcoAdmin seccion="privacidad">
      <Privacidad />
    </MarcoAdmin>
  )
}

function Privacidad() {
  const { client } = useAuth()
  const [lista, setLista] = useState<SolicitudPrivacidad[]>()
  const [error, setError] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('abiertas')

  useEffect(() => {
    let vigente = true
    leerSolicitudes(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client])

  const filtradas = (lista ?? []).filter((x) => coincide(x, filtro))
  const paginas = usePaginas(filtradas)
  const cuantas = (f: Filtro) => (lista ?? []).filter((x) => coincide(x, f)).length

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Solicitudes de privacidad</h1>
          <p className={b.atenuado}>
            Acceso, corrección, borrado u oposición de datos personales. La ley da 20 días hábiles
            para responder.
          </p>
        </div>
      </header>
      {error && <Alert type="error" title="No pudimos cargar las solicitudes." />}

      <Paginacion paginas={paginas} nombre="solicitudes">
        <div className={e.chips} role="group" aria-label="Filtrar solicitudes">
          {(
            [
              ['abiertas', 'Abiertas'],
              ['por_vencer', 'Por vencer'],
              ['vencidas', 'Vencidas'],
              ['cerradas', 'Respondidas'],
              ['todas', 'Todas'],
            ] as const
          ).map(([k, tx]) => (
            <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {tx} · {cuantas(k)}
            </button>
          ))}
        </div>
      </Paginacion>

      {!lista && !error ? (
        <div className={b.cargando} aria-busy="true" />
      ) : filtradas.length === 0 ? (
        <p className={b.vacio}>
          {filtro === 'abiertas'
            ? 'No hay solicitudes abiertas. Cuando alguien pida algo sobre sus datos, aparece aquí.'
            : 'No hay solicitudes con ese filtro.'}
        </p>
      ) : (
        <div className={s.tabla} role="table" aria-label="Solicitudes de privacidad">
          <div className={`${s.fila} ${s.cab}`} role="row">
            <span role="columnheader">Persona</span>
            <span role="columnheader">Derecho</span>
            <span role="columnheader">Llegó</span>
            <span role="columnheader">Vence</span>
            <span role="columnheader">Le quedan</span>
            <span role="columnheader">Estado</span>
            <span role="columnheader" />
          </div>
          {paginas.visibles.map((x) => {
            const p = plazo(x)
            const estado =
              p.tono === 'vencida' ? 'Vencida' : p.tono === 'por_vencer' ? 'Por vencer' : null
            return (
              <div key={x.id} className={s.fila} role="row">
                <span className={s.persona} role="cell">
                  <Link to={`/admin/privacidad/${x.id}`} className={b.nombreEnlace}>
                    <strong>{x.nombre || x.correo || 'Sin nombre'}</strong>
                  </Link>
                  <small>{x.correo}</small>
                </span>
                <span role="cell">{DERECHO[x.tipo] ?? x.tipo}</span>
                <span role="cell">{formatDate(x.llego)}</span>
                <span role="cell">{formatDate(x.vence)}</span>
                <span role="cell">
                  {abierta(x) ? p.texto : `Respondida el ${formatDate(x.resuelta ?? x.llego)}`}
                </span>
                <span className={s.estadoCelda} role="cell">
                  <span
                    className={b.estado}
                    data-estado={
                      p.tono === 'vencida'
                        ? 'suspendido'
                        : p.tono === 'por_vencer'
                          ? 'pendiente'
                          : undefined
                    }
                  >
                    {estado ?? ESTADO[x.estado]}
                  </span>
                </span>
                <Link to={`/admin/privacidad/${x.id}`} className={s.ver} role="cell">
                  Ver
                </Link>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
