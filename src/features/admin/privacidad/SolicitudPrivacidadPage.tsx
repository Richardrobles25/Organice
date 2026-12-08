import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, TextField } from '@/shared/components'
import { formatDate, formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import { useCodigoReciente } from '../team/codigoReciente'
import e from '../team/Equipo.module.css'
import {
  abierta,
  apagarPromociones,
  borrarDatos,
  cerrarSolicitud,
  corregirDatos,
  DERECHO,
  esBorrado,
  esCopia,
  ESTADO,
  leerDatos,
  leerSolicitudes,
  marcarEnProceso,
  plazo,
  QUE_PIDE,
  type DatosPersona,
  type SolicitudPrivacidad,
} from './api'
import s from './Privacidad.module.css'

// Pieza 1.11 · RF-109 · Una solicitud de privacidad: lo que pidió la persona, sus datos y lo que se
// hace según el derecho (descargar sus datos, corregirlos, apagar promociones o borrarlos). Cerrarla
// pide una respuesta para la persona. Lo que cambia datos pide el código reciente y queda en la
// bitácora.

let avisos = 0

export function SolicitudPrivacidadPage() {
  return (
    <MarcoAdmin seccion="privacidad">
      <Solicitud />
    </MarcoAdmin>
  )
}

function descargar(nombre: string, datos: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  URL.revokeObjectURL(url)
}

function Solicitud() {
  const { id = '' } = useParams()
  const { client } = useAuth()
  const { conCodigo, dialogo } = useCodigoReciente()
  const [sol, setSol] = useState<SolicitudPrivacidad | null>()
  const [datos, setDatos] = useState<DatosPersona>()
  const [respuesta, setRespuesta] = useState('')
  const [correccion, setCorreccion] = useState<{
    nombre: string
    apellido: string
    telefono: string
  }>()
  const [confirmarBorrado, setConfirmarBorrado] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let vigente = true
    leerSolicitudes(client).then(
      (l) => vigente && setSol(l.find((x) => x.id === id) ?? null),
      () => vigente && setSol(null),
    )
    leerDatos(client, id).then(
      (d) => {
        if (!vigente) return
        setDatos(d)
        setCorreccion({
          nombre: d.perfil.nombre ?? '',
          apellido: d.perfil.apellido ?? '',
          telefono: d.perfil.telefono ?? '',
        })
      },
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client, id, version])

  async function hacer(accion: () => Promise<void>, listo: string, codigo = true) {
    try {
      await (codigo ? conCodigo(accion) : accion())
      setVersion((n) => n + 1)
      setAviso({ tipo: 'success', texto: listo, clave: ++avisos })
      return true
    } catch (err) {
      if ((err as Error).message !== 'cancelado')
        setAviso({ tipo: 'error', texto: (err as Error).message, clave: ++avisos })
      return false
    }
  }

  if (sol === undefined) return <div className={b.cargando} aria-busy="true" />
  if (sol === null) return <p className={b.vacio}>No encontramos esa solicitud.</p>

  const nombre = sol.nombre || sol.correo || 'Sin nombre'
  const primerNombre = (sol.nombre ?? '').split(' ')[0] || 'la persona'
  const p = plazo(sol)
  const sigueAbierta = abierta(sol)
  const impedimentos = datos?.impedimentos ?? []
  const borrada = datos?.perfil.estado === 'eliminada'

  return (
    <>
      <Link to="/admin/privacidad" className={b.migas}>
        Privacidad / {nombre}
      </Link>
      {dialogo}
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
          <h1>{nombre}</h1>
          <p className={b.atenuado}>
            {DERECHO[sol.tipo]} · {QUE_PIDE[sol.tipo]}
            {datos ? ` · en ORGANICE desde ${formatDate(datos.perfil.desde)}` : ''}
          </p>
        </div>
        <span
          className={b.estado}
          data-estado={
            p.tono === 'vencida' ? 'suspendido' : p.tono === 'por_vencer' ? 'pendiente' : undefined
          }
        >
          {p.tono === 'vencida' ? 'Vencida' : ESTADO[sol.estado]}
        </span>
      </header>

      <div className={e.kpis}>
        <div className={e.kpi}>
          <span>Correo</span>
          <small>{sol.correo ?? 'Sin correo'}</small>
        </div>
        <div className={e.kpi}>
          <span>Llegó</span>
          <small>{formatDateTime(sol.llego)}</small>
        </div>
        <div className={e.kpi}>
          <span>Vence</span>
          <small>{formatDate(sol.vence)}</small>
        </div>
        <div className={e.kpi}>
          <span>{sigueAbierta ? 'Le quedan' : 'Respondida'}</span>
          <small>
            {sigueAbierta
              ? p.texto
              : `${formatDate(sol.resuelta ?? sol.llego)}${sol.atendio ? ` · ${sol.atendio}` : ''}`}
          </small>
        </div>
      </div>

      <div className={e.dosColumnas}>
        <div className={s.acciones}>
          <section className={e.tarjetaPanel} aria-label="Lo que escribió">
            <div className={e.tarjetaCab}>
              <h2>Lo que escribió</h2>
            </div>
            <p className={s.cita}>
              {sol.detalle ? `“${sol.detalle}”` : 'No escribió nada más al pedirla.'}
            </p>
          </section>

          {datos && (
            <section className={e.tarjetaPanel} aria-label="Sus datos">
              <div className={e.tarjetaCab}>
                <h2>Sus datos</h2>
              </div>
              <div className={e.renglonPanel}>
                <span>
                  <small>Nombre</small>
                  <strong>
                    {[datos.perfil.nombre, datos.perfil.apellido].filter(Boolean).join(' ') ||
                      'Sin nombre'}
                  </strong>
                </span>
              </div>
              <div className={e.renglonPanel}>
                <span>
                  <small>Teléfono</small>
                  <strong>{datos.perfil.telefono ?? 'Sin teléfono'}</strong>
                </span>
              </div>
              <div className={e.renglonPanel}>
                <span>
                  <small>En la app</small>
                  <strong>
                    {datos.conteos.eventos} eventos · {datos.conteos.reservas} reservas ·{' '}
                    {datos.conteos.favoritos} favoritos
                  </strong>
                </span>
              </div>
              <div className={e.renglonPanel}>
                <span>
                  <small>Promociones</small>
                  <strong>{datos.promociones ? 'Las recibe' : 'Apagadas'}</strong>
                </span>
              </div>
            </section>
          )}

          {esBorrado(sol.tipo) && (
            <section className={e.tarjetaPanel} aria-label="Qué pasa al borrar">
              <div className={e.tarjetaCab}>
                <h2>{borrada ? 'Sus datos ya se borraron' : 'Qué pasa al borrar sus datos'}</h2>
              </div>
              <div className={s.columnas}>
                <div>
                  <h3>Se borra</h3>
                  <ul>
                    <li>Nombre, teléfono y foto de perfil</li>
                    <li>Eventos sin reservas, con sus invitados e invitaciones</li>
                    <li>Favoritos y avisos</li>
                    <li>El acceso a su cuenta</li>
                  </ul>
                </div>
                <div>
                  <h3>Se conserva sin su nombre (por el SAT)</h3>
                  <ul>
                    <li>Reservas, como “Cliente eliminado”</li>
                    <li>Pagos, reembolsos y facturas</li>
                    <li>Sus consentimientos, como prueba de lo que aceptó</li>
                  </ul>
                </div>
              </div>
              {sigueAbierta && !borrada && impedimentos.length > 0 && (
                <div className={s.aviso} role="note">
                  <p>
                    <strong>Todavía no se puede borrar.</strong>
                  </p>
                  {impedimentos.map((x) => (
                    <p key={x}>{x}</p>
                  ))}
                </div>
              )}
            </section>
          )}

          {!sigueAbierta && sol.respuesta && (
            <section className={e.tarjetaPanel} aria-label="Respuesta">
              <div className={e.tarjetaCab}>
                <h2>Lo que le respondimos</h2>
              </div>
              <p className={`${s.cita} ${s.respuesta}`}>{sol.respuesta}</p>
            </section>
          )}
        </div>

        <section className={e.tarjetaPanel} aria-label="Responder">
          <div className={e.tarjetaCab}>
            <h2>{sigueAbierta ? 'Responder' : 'Cerrada'}</h2>
          </div>
          {!sigueAbierta ? (
            <p className={b.atenuado}>
              {ESTADO[sol.estado]} el {formatDate(sol.resuelta ?? sol.llego)}
              {sol.atendio ? ` por ${sol.atendio}` : ''}. Una solicitud cerrada no se vuelve a
              abrir; si la persona pide algo más, llega como una nueva.
            </p>
          ) : (
            <div className={s.acciones}>
              {esCopia(sol.tipo) && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    void hacer(
                      async () =>
                        descargar(
                          `datos-${primerNombre.toLowerCase()}.json`,
                          await leerDatos(client, sol.id, true),
                        ),
                      'Descargaste sus datos. Mándaselos por correo.',
                      false,
                    )
                  }
                >
                  Descargar sus datos
                </Button>
              )}

              {sol.tipo === 'rectificacion' && correccion && (
                <>
                  <TextField
                    label="Nombre"
                    value={correccion.nombre}
                    maxLength={80}
                    onChange={(x) => setCorreccion({ ...correccion, nombre: x.target.value })}
                  />
                  <TextField
                    label="Apellido"
                    value={correccion.apellido}
                    maxLength={80}
                    onChange={(x) => setCorreccion({ ...correccion, apellido: x.target.value })}
                  />
                  <TextField
                    label="Teléfono"
                    inputMode="tel"
                    value={correccion.telefono}
                    maxLength={15}
                    onChange={(x) =>
                      setCorreccion({ ...correccion, telefono: x.target.value.replace(/\D/g, '') })
                    }
                  />
                  <Button
                    variant="secondary"
                    disabled={correccion.nombre.trim().length < 2}
                    onClick={() =>
                      void hacer(
                        () => corregirDatos(client, sol.id, correccion),
                        'Corregiste sus datos.',
                      )
                    }
                  >
                    Guardar corrección
                  </Button>
                </>
              )}

              {sol.tipo === 'oposicion' && datos?.promociones && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    void hacer(
                      () => apagarPromociones(client, sol.id),
                      'Ya no recibirá promociones por ningún canal.',
                    )
                  }
                >
                  Apagar sus promociones
                </Button>
              )}

              {esBorrado(sol.tipo) &&
                !borrada &&
                (confirmarBorrado ? (
                  <div className={s.aviso} role="alert">
                    <p>
                      <strong>¿Borrar los datos de {nombre}?</strong>
                    </p>
                    <p>No se puede deshacer. Te pide de nuevo tu código.</p>
                    <div className={b.botones}>
                      <Button
                        className={s.peligro}
                        onClick={() =>
                          void hacer(
                            () => borrarDatos(client, sol.id),
                            'Borraste sus datos personales. Ahora responde y cierra la solicitud.',
                          ).then(() => setConfirmarBorrado(false))
                        }
                      >
                        Sí, borrar
                      </Button>
                      <button
                        type="button"
                        className={b.cancelar}
                        onClick={() => setConfirmarBorrado(false)}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <Button
                    className={s.peligro}
                    disabled={impedimentos.length > 0}
                    onClick={() => setConfirmarBorrado(true)}
                  >
                    Borrar sus datos
                  </Button>
                ))}

              <label className={s.campoTexto}>
                Respuesta para {primerNombre}
                <textarea
                  value={respuesta}
                  maxLength={2000}
                  placeholder={`Hola ${primerNombre}, …`}
                  onChange={(x) => setRespuesta(x.target.value)}
                />
              </label>
              <Button
                disabled={respuesta.trim().length < 10}
                onClick={() =>
                  void hacer(
                    () => cerrarSolicitud(client, sol.id, 'resuelta', respuesta),
                    'Cerraste la solicitud como resuelta.',
                  )
                }
              >
                Resolver y cerrar
              </Button>
              <Button
                variant="secondary"
                disabled={respuesta.trim().length < 10}
                onClick={() =>
                  void hacer(
                    () => cerrarSolicitud(client, sol.id, 'rechazada', respuesta),
                    'Cerraste la solicitud como rechazada.',
                  )
                }
              >
                Rechazar con este motivo
              </Button>
              {sol.estado === 'abierta' && (
                <button
                  type="button"
                  className={b.cambiar}
                  onClick={() =>
                    void hacer(
                      () => marcarEnProceso(client, sol.id),
                      'Quedó en proceso a tu nombre.',
                      false,
                    )
                  }
                >
                  Marcar en proceso
                </button>
              )}
              <p className={b.atenuado}>
                Lo que cambia datos te pide de nuevo tu código. Todo queda en la bitácora con la
                respuesta.
              </p>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
