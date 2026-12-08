import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import t from '../comun/Tabla.module.css'
import e from '../team/Equipo.module.css'
import {
  asignar,
  CANAL,
  cambiarEstado,
  comentar,
  ESTADO,
  leerCasos,
  leerGuardadas,
  leerHistorial,
  leerResponsables,
  plazo,
  type Caso,
  type Evento,
  type Guardada,
  type Persona,
} from './api'

// Pieza 1.11 · Un caso de soporte (Figma · "Soporte · Un caso de soporte"): lo que pidió la persona,
// su historial con notas internas y la respuesta. Se puede tomar, asignar, esperar al cliente o
// resolver. Las notas internas no le llegan a la persona.

const QUE: Record<Evento['tipo'], string> = {
  creado: 'Abrió el caso',
  mensaje: 'Escribió la persona',
  nota: 'Nota interna',
  respuesta: 'Respuesta',
  estado: 'Cambió el estado',
  asignado: 'Asignó el caso',
}

let avisos = 0

export function CasoPage() {
  return (
    <MarcoAdmin seccion="casos">
      <UnCaso />
    </MarcoAdmin>
  )
}

function UnCaso() {
  const { id = '' } = useParams()
  const { client, session } = useAuth()
  const [caso, setCaso] = useState<Caso | null>()
  const [historial, setHistorial] = useState<Evento[]>([])
  const [responsables, setResponsables] = useState<Persona[]>([])
  const [guardadas, setGuardadas] = useState<Guardada[]>([])
  const [texto, setTexto] = useState('')
  const [tipo, setTipo] = useState<'respuesta' | 'nota' | 'mensaje'>('respuesta')
  const [version, setVersion] = useState(0)
  const [trabajando, setTrabajando] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  useEffect(() => {
    let vigente = true
    leerCasos(client).then(
      (l) => vigente && setCaso(l.find((c) => c.id === id) ?? null),
      () => vigente && setCaso(null),
    )
    leerHistorial(client, id).then(
      (h) => vigente && setHistorial(h),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client, id, version])

  useEffect(() => {
    let vigente = true
    leerResponsables(client).then(
      (r) => vigente && setResponsables(r),
      () => undefined,
    )
    leerGuardadas(client).then(
      (g) => vigente && setGuardadas(g),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client])

  async function hacer(accion: () => Promise<void>, listo: string) {
    setTrabajando(true)
    try {
      await accion()
      setAviso({ tipo: 'success', texto: listo, clave: ++avisos })
      setVersion((n) => n + 1)
      return true
    } catch (err) {
      setAviso({ tipo: 'error', texto: (err as Error).message, clave: ++avisos })
      return false
    } finally {
      setTrabajando(false)
    }
  }

  if (caso === undefined) return <div className={b.cargando} aria-busy="true" />
  if (caso === null) return <p className={b.vacio}>No encontramos ese caso.</p>

  const persona = caso.persona ?? caso.contacto ?? 'la persona'
  const primerNombre = (caso.persona ?? '').split(' ')[0] || 'la persona'
  const p = plazo(caso)
  const yo = session?.user.id

  return (
    <>
      <Link to="/admin/casos" className={b.migas}>
        Casos / {caso.asunto}
      </Link>
      {aviso && (
        <Alert
          key={aviso.clave}
          type={aviso.tipo}
          title={aviso.texto}
          duracion={aviso.tipo === 'success' ? 4000 : undefined}
        />
      )}
      <header className={b.encabezado}>
        <div>
          <h1>{caso.asunto}</h1>
          <p className={b.atenuado}>
            Folio {caso.folio} · {caso.prioridad === 'urgente' ? 'Urgente' : 'Normal'} · abierto el{' '}
            {formatDateTime(caso.creado)}
          </p>
        </div>
        <span
          className={b.estado}
          data-estado={
            p === 'vencido' ? 'suspendido' : p === 'por_vencer' ? 'pendiente' : undefined
          }
        >
          {p === 'vencido' ? 'Vencido' : ESTADO[caso.estado]}
        </span>
      </header>

      <div className={`${e.kpis} ${t.kpisTexto}`}>
        <div className={e.kpi}>
          <span>Persona</span>
          <strong>{persona}</strong>
          {caso.persona && <small>{caso.contacto}</small>}
        </div>
        <div className={e.kpi}>
          <span>Canal</span>
          <strong>{CANAL[caso.canal]}</strong>
        </div>
        <div className={e.kpi}>
          <span>Responsable</span>
          <strong>{caso.responsable_nombre ?? 'Sin asignar'}</strong>
        </div>
        <div className={e.kpi}>
          <span>Responder antes de</span>
          <strong>{caso.estado === 'abierto' ? formatDateTime(caso.vence) : 'Sin plazo'}</strong>
        </div>
      </div>

      <div className={e.dosColumnas}>
        <section className={e.tarjetaPanel} aria-labelledby="caso-historial">
          <div className={e.tarjetaCab}>
            <h2 id="caso-historial">Historial</h2>
          </div>
          <ul className={t.historial}>
            {historial.map((h) => (
              <li key={h.id} data-tipo={h.tipo}>
                <small>
                  {formatDateTime(h.creado)} · {QUE[h.tipo]}
                  {h.tipo === 'mensaje' ? '' : h.autor ? ` · ${h.autor}` : ''}
                </small>
                {h.texto && (
                  <p>
                    {h.tipo === 'estado'
                      ? (ESTADO[h.texto as keyof typeof ESTADO] ?? h.texto)
                      : h.texto}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className={e.tarjetaPanel} aria-labelledby="caso-responder">
          <div className={e.tarjetaCab}>
            <h2 id="caso-responder">Responder</h2>
          </div>
          <div className={t.acciones}>
            <label className={t.campoTexto}>
              Qué vas a guardar
              <select value={tipo} onChange={(x) => setTipo(x.target.value as typeof tipo)}>
                <option value="respuesta">
                  Respuesta para {primerNombre} (le llega en Notificaciones)
                </option>
                <option value="nota">Nota interna (solo el equipo)</option>
                <option value="mensaje">Lo que volvió a escribir la persona</option>
              </select>
            </label>
            {tipo === 'respuesta' && guardadas.length > 0 && (
              <label className={t.campoTexto}>
                Usar una respuesta guardada
                <select
                  value=""
                  onChange={(x) => {
                    const g = guardadas.find((r) => r.id === x.target.value)
                    if (g) setTexto(g.texto)
                  }}
                >
                  <option value="">Elegir…</option>
                  {guardadas.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.titulo}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={t.campoTexto}>
              Texto
              <textarea value={texto} maxLength={4000} onChange={(x) => setTexto(x.target.value)} />
            </label>
            <Button
              loading={trabajando}
              disabled={texto.trim().length < 3}
              onClick={async () => {
                if (
                  await hacer(
                    () => comentar(client, caso.id, tipo, texto),
                    tipo === 'respuesta'
                      ? 'Mandaste la respuesta. El caso queda esperando a la persona.'
                      : 'Lo guardaste en el historial.',
                  )
                )
                  setTexto('')
              }}
            >
              {tipo === 'respuesta' ? 'Mandar respuesta' : 'Guardar'}
            </Button>

            <label className={t.campoTexto}>
              Responsable
              <select
                value={caso.responsable ?? ''}
                disabled={trabajando}
                onChange={(x) =>
                  void hacer(
                    () => asignar(client, caso.id, x.target.value || null),
                    'Cambiaste el responsable.',
                  )
                }
              >
                <option value="">Sin asignar</option>
                {responsables.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre ?? 'Sin nombre'}
                    {r.id === yo ? ' (yo)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {caso.estado !== 'resuelto' ? (
              <Button
                variant="secondary"
                disabled={trabajando}
                onClick={() =>
                  void hacer(
                    () => cambiarEstado(client, caso.id, 'resuelto'),
                    'Marcaste el caso resuelto.',
                  )
                }
              >
                Marcar resuelto
              </Button>
            ) : (
              <Button
                variant="secondary"
                disabled={trabajando}
                onClick={() =>
                  void hacer(
                    () => cambiarEstado(client, caso.id, 'abierto'),
                    'Volviste a abrir el caso.',
                  )
                }
              >
                Volver a abrir
              </Button>
            )}
            <p className={t.nota}>
              Las notas internas no le llegan a la persona. Cada cambio queda en el historial del
              caso. El correo con la respuesta se manda cuando estén listos los avisos por correo.
            </p>
          </div>
        </section>
      </div>
    </>
  )
}
