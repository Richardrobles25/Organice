import { Fragment, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import t from '../comun/Tabla.module.css'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import e from '../team/Equipo.module.css'
import { leerAvisos, PARA, personas, type Audiencia, type Aviso } from './api'

// Pieza 1.11 · Avisos masivos (Figma · "Dueño · Avisos masivos"): los avisos que el equipo mandó a
// todos, a los proveedores, a una categoría o a los clientes. "Nuevo aviso" abre el formulario.

type Filtro = 'todos' | 'proveedores' | 'clientes'

const COLUMNAS = 'minmax(0, 1.6fr) 140px minmax(0, 1fr) 100px 120px 40px'

function coincide(a: Aviso, f: Filtro) {
  if (f === 'proveedores') return a.audiencia === 'proveedores' || a.audiencia === 'categoria'
  if (f === 'clientes') return a.audiencia === 'clientes'
  return true
}

const para = (a: Aviso) =>
  a.audiencia === 'categoria' ? (a.categoria ?? 'Una categoría') : PARA[a.audiencia as Audiencia]

export function AvisosPage() {
  return (
    <MarcoAdmin seccion="avisos">
      <Avisos />
    </MarcoAdmin>
  )
}

function Avisos() {
  const { client } = useAuth()
  const navigate = useNavigate()
  const mandado = (useLocation().state as { mandado?: number } | null)?.mandado
  const [lista, setLista] = useState<Aviso[]>()
  const [error, setError] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [abierto, setAbierto] = useState<string>()

  useEffect(() => {
    let vigente = true
    leerAvisos(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client])

  const filtrados = (lista ?? []).filter((a) => coincide(a, filtro))
  const paginas = usePaginas(filtrados)
  const cuantos = (f: Filtro) => (lista ?? []).filter((a) => coincide(a, f)).length

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Avisos masivos</h1>
          <p className={b.atenuado}>
            Mensajes a todos los proveedores, a una categoría o a los clientes. Llegan a sus
            notificaciones y cada uno queda en la bitácora.
          </p>
        </div>
        <Button className={t.botonCab} onClick={() => navigate('/admin/avisos/nuevo')}>
          Nuevo aviso
        </Button>
      </header>
      {mandado !== undefined && (
        <Alert type="success" title={`Mandaste el aviso a ${personas(mandado)}.`} duracion={4000} />
      )}
      {error && <Alert type="error" title="No pudimos cargar los avisos." />}

      <Paginacion paginas={paginas} nombre="avisos">
        <div className={e.chips} role="group" aria-label="Filtrar avisos">
          {(
            [
              ['todos', 'Todos'],
              ['proveedores', 'A proveedores'],
              ['clientes', 'A clientes'],
            ] as const
          ).map(([k, tx]) => (
            <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {tx} · {cuantos(k)}
            </button>
          ))}
        </div>
      </Paginacion>

      {!lista && !error ? (
        <div className={b.cargando} aria-busy="true" />
      ) : filtrados.length === 0 ? (
        <p className={b.vacio}>
          Todavía no se ha mandado ningún aviso. Con "Nuevo aviso" eliges a quién le llega y ves
          cómo queda antes de mandarlo.
        </p>
      ) : (
        <div
          className={t.tabla}
          role="table"
          aria-label="Avisos masivos"
          style={{ '--columnas': COLUMNAS } as React.CSSProperties}
        >
          <div className={`${t.fila} ${t.cab}`} role="row">
            <span role="columnheader">Aviso</span>
            <span role="columnheader">Para</span>
            <span role="columnheader">Lo mandó</span>
            <span role="columnheader">Fecha</span>
            <span role="columnheader">Le llegó a</span>
            <span role="columnheader" />
          </div>
          {paginas.visibles.map((a) => (
            <Fragment key={a.id}>
              <div className={t.fila} role="row">
                <span className={t.principal} role="cell">
                  <strong>{a.titulo}</strong>
                  <small>{a.texto}</small>
                </span>
                <span role="cell">{para(a)}</span>
                <span role="cell">{a.mando ?? 'Alguien del equipo'}</span>
                <span role="cell">{formatDate(a.creado)}</span>
                <span role="cell">{personas(a.personas)}</span>
                <button
                  type="button"
                  className={t.ver}
                  aria-expanded={abierto === a.id}
                  onClick={() => setAbierto(abierto === a.id ? undefined : a.id)}
                >
                  {abierto === a.id ? 'Cerrar' : 'Ver'}
                </button>
              </div>
              {abierto === a.id && (
                <div className={t.fila} role="row" style={{ display: 'block', padding: 20 }}>
                  <div className={t.vista} role="cell">
                    <strong>{a.titulo}</strong>
                    <p>{a.texto}</p>
                    {a.enlace && <span>Enlace: {a.enlace}</span>}
                  </div>
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
    </>
  )
}
