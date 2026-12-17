import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { VerDocumento } from '@/features/media'
import { Alert, Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { nombreCategoria } from '@/features/provider/catalogo/servicio'
import { DOCUMENTOS } from '@/features/provider/registro/documentos'
import { limpiarRostros } from '@/features/provider/rostro/api'
import {
  ESTADOS,
  leerNegocioRevision,
  revisarNegocio,
  type Decision,
  type NegocioRevision,
} from './api'
import { SE_COMPRUEBA } from './comprobar'
import { ComprobarDocumento } from './ComprobarDocumento'
import { MarcoAdmin } from './MarcoAdmin'
import { PermisoFila } from './PermisoFila'
import { SaludNegocio } from './SaludNegocio'
import { usePrepararVideo } from './preparar-video'
import { CompararRostro, VistaVideo } from './VideoRostro'
import { NotasInternas } from '../notas/NotasInternas'
import { agruparFotos, dondeRevisar, leerFotosPorRevisar, type GrupoFotos } from '../fotos/api'
import s from './Admin.module.css'
import c from './Comprobar.module.css'

// Bloque B1 · RF-085 · Revisar un negocio: sus datos, sus documentos (cada uno se puede marcar
// "Bien" o "Por corregir") y la decisión: aprobar, pedir correcciones o rechazar, con una nota que
// ve el proveedor. Abajo, los permisos que subió, por lugar; a la derecha, sus servicios.
//
// Pieza 1.11: abajo, las notas del equipo; a la derecha, la salud del negocio (no se publica).

let avisos = 0

const ESTADO_SERVICIO: Record<string, string> = {
  publicado: 'Publicado',
  en_revision: 'En revisión',
  borrador: 'Borrador',
}

export function NegocioRevisionPage() {
  const [version, setVersion] = useState(0)
  return (
    <MarcoAdmin seccion="solicitudes" version={version}>
      <Revision alCambiar={() => setVersion((v) => v + 1)} />
    </MarcoAdmin>
  )
}

function Revision({ alCambiar }: { alCambiar: () => void }) {
  const { id = '' } = useParams()
  const { client } = useAuth()
  const [n, setN] = useState<NegocioRevision>()
  usePrepararVideo(n?.documentos)
  const [fotos, setFotos] = useState<GrupoFotos>()
  const [marcas, setMarcas] = useState<Record<string, 'aprobado' | 'rechazado'>>({})
  const [nota, setNota] = useState('')
  const [comprobando, setComprobando] = useState<string>()
  const [reabrir, setReabrir] = useState(false)
  const [enviando, setEnviando] = useState<Decision | null>(null)
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error'; texto: string; clave: number }>()
  const avisar = (tipo: 'success' | 'error', texto: string) =>
    setAviso({ tipo, texto, clave: ++avisos })

  const aplicar = useCallback((r: NegocioRevision) => {
    setN(r)
    setMarcas(
      Object.fromEntries(
        r.documentos.map((d) => [d.id, d.status === 'rechazado' ? 'rechazado' : 'aprobado']),
      ),
    )
  }, [])
  const cargar = useCallback(
    async () => aplicar(await leerNegocioRevision(client, id)),
    [aplicar, client, id],
  )

  useEffect(() => {
    let vigente = true
    leerNegocioRevision(client, id).then(
      (r) => vigente && aplicar(r),
      () =>
        vigente &&
        setAviso({ tipo: 'error', texto: 'No pudimos cargar el negocio.', clave: ++avisos }),
    )
    return () => {
      vigente = false
    }
  }, [aplicar, client, id])

  useEffect(() => {
    let vigente = true
    leerFotosPorRevisar(client).then(
      (l) => vigente && setFotos(agruparFotos(l.filter((f) => f.negocio === id))[0]),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client, id])

  if (!n) return <div className={s.cargando} aria-busy="true" />

  const porCorregir = Object.values(marcas).filter((m) => m === 'rechazado').length
  // Los permisos de un lugar (licencia, Protección Civil) van con el nombre de sus servicios.
  const gruposPermisos = [...new Set(n.permisos.map((p) => p.lugar ?? ''))]
    .sort((a, b) => Number(!a) - Number(!b))
    .map((lugar) => ({
      lugar,
      titulo: !lugar
        ? 'Permisos sin lugar fijo'
        : n.servicios
            .filter((x) => x.lugar === lugar)
            .map((x) => x.nombre)
            .join(', ') || 'Lugar sin servicio',
      permisos: n.permisos.filter((p) => (p.lugar ?? '') === lugar),
    }))
  const aprobado = n.status === 'aprobado'
  const enRevision = n.status === 'pendiente' && !!n.enviado

  async function decidir(decision: Decision) {
    if (decision !== 'aprobado' && nota.trim().length < 5)
      return avisar(
        'error',
        decision === 'rechazado'
          ? 'Escribe por qué se rechaza.'
          : 'Escribe qué tiene que corregir el proveedor.',
      )
    setEnviando(decision)
    try {
      await revisarNegocio(client, id, decision, nota, decision === 'falta_info' ? marcas : {})
      void limpiarRostros(client)
      setNota('')
      setReabrir(false)
      await cargar()
      alCambiar()
      avisar(
        'success',
        decision === 'aprobado'
          ? `Aprobaste ${n!.nombre}. Le llegó el aviso con su bienvenida.`
          : decision === 'falta_info'
            ? 'Le pedimos las correcciones al proveedor.'
            : 'Se rechazó la solicitud y se avisó al proveedor.',
      )
    } catch (e) {
      avisar('error', (e as Error).message)
    } finally {
      setEnviando(null)
    }
  }

  return (
    <>
      <nav className={s.migas} aria-label="Ruta">
        <Link to="/admin/solicitudes">Solicitudes</Link>
        <span aria-hidden="true">›</span>
        <strong>{n.nombre}</strong>
      </nav>
      {aviso && (
        <Alert
          key={aviso.clave}
          type={aviso.tipo}
          title={aviso.texto}
          duracion={aviso.tipo === 'success' ? 5000 : undefined}
        />
      )}
      <div className={s.columnas}>
        <div className={s.principal}>
          <section className={s.tarjeta}>
            <div className={s.tituloNegocio}>
              <h1>{n.nombre}</h1>
              <span className={s.estado} data-estado={n.status}>
                {enRevision ? 'Por revisar' : (ESTADOS[n.status] ?? n.status)}
              </span>
            </div>
            {n.descripcion && <p className={s.atenuado}>{n.descripcion}</p>}
            <dl className={s.ficha}>
              <div>
                <dt>Dueño</dt>
                <dd>{n.dueno || 'Sin nombre'}</dd>
              </div>
              <div>
                <dt>Correo</dt>
                <dd>{n.correo}</dd>
              </div>
              <div>
                <dt>WhatsApp</dt>
                <dd>{n.whatsapp ?? 'Sin registrar'}</dd>
              </div>
              <div>
                <dt>Se registra como</dt>
                <dd>{n.tipoPersona === 'moral' ? 'Empresa (persona moral)' : 'Persona física'}</dd>
              </div>
              <div>
                <dt>Categorías</dt>
                <dd>{n.categorias.map(nombreCategoria).join(', ') || 'Ninguna'}</dd>
              </div>
              <div>
                <dt>Zona</dt>
                <dd>{[n.municipio, n.estado].filter(Boolean).join(', ')}</dd>
              </div>
              <div>
                <dt>Solicitud enviada</dt>
                <dd>{n.enviado ? formatDate(n.enviado) : 'Todavía no la envía'}</dd>
              </div>
            </dl>
            {n.nota && n.status !== 'aprobado' && (
              <p className={s.notaPrevia}>Nota que le dejamos: {n.nota}</p>
            )}
          </section>

          <section className={s.tarjeta}>
            <h2>Documentos del negocio</h2>
            <p className={s.atenuado}>
              Ábrelos y revisa que se lean bien y coincidan con el nombre del dueño o de la empresa.
              Marca los que tenga que volver a subir.
            </p>
            {n.documentos.length === 0 && <p className={s.vacio}>Todavía no sube documentos.</p>}
            <ul className={s.documentos}>
              {n.documentos.map((d) => {
                const info = DOCUMENTOS[d.tipo as keyof typeof DOCUMENTOS]
                const esVideo = d.tipo === 'video_rostro'
                return (
                  <li key={d.id}>
                    <div className={s.datos}>
                      <strong>{info?.titulo ?? d.tipo}</strong>
                      <span>
                        {d.nombre ?? 'Documento'} · subido el {formatDate(d.subido)}
                      </span>
                    </div>
                    <div className={s.enlaces}>
                      {(esVideo || SE_COMPRUEBA.includes(d.tipo)) && (
                        <button
                          type="button"
                          className={s.enlace}
                          aria-label={`${esVideo ? 'Ver y comparar' : 'Comprobar'}: ${info?.titulo ?? d.tipo}`}
                          aria-expanded={comprobando === d.id}
                          onClick={() => setComprobando((x) => (x === d.id ? undefined : d.id))}
                        >
                          {esVideo ? 'Ver y comparar' : 'Comprobar'}
                        </button>
                      )}
                      {!esVideo && (
                        <VerDocumento
                          ruta={d.ruta}
                          titulo={info?.titulo ?? d.tipo}
                          nombre={d.nombre}
                          className={s.enlace}
                        />
                      )}
                    </div>
                    <div className={s.marca} role="radiogroup" aria-label={info?.titulo ?? d.tipo}>
                      {(['aprobado', 'rechazado'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={marcas[d.id] === m}
                          data-tipo={m}
                          onClick={() => setMarcas((x) => ({ ...x, [d.id]: m }))}
                        >
                          {m === 'aprobado' ? 'Bien' : 'Por corregir'}
                        </button>
                      ))}
                    </div>
                    {comprobando === d.id && esVideo && (
                      <div className={`${c.panel} ${c.campos} ${c.conVideo}`}>
                        <VistaVideo ruta={d.ruta} />
                        <CompararRostro
                          documento={d.id}
                          ruta={d.ruta}
                          identificacion={
                            n.documentos.find((x) => x.tipo === 'identificacion')?.ruta
                          }
                        />
                      </div>
                    )}
                    {comprobando === d.id && !esVideo && (
                      <div className={c.panel}>
                        <ComprobarDocumento
                          tipo={d.tipo}
                          ruta={d.ruta}
                          idNegocio={n.id}
                          persona={n.tipoPersona}
                          negocio={n.nombre}
                          dueno={n.dueno}
                        />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>

          {(!aprobado || porCorregir > 0) && (
            <section className={s.tarjeta}>
              <h2>{aprobado ? 'Pedir correcciones a un negocio aprobado' : 'Tu decisión'}</h2>
              {aprobado ? (
                <p className={s.alerta}>
                  Mientras corrige y lo vuelves a aprobar, sus servicios dejan de verse y no puede
                  entrar a su panel ni a sus reservas. Todavía no se le avisa.
                </p>
              ) : (
                porCorregir > 0 && (
                  <p className={s.atenuado}>
                    Todavía no se le avisa al proveedor: escribe la nota y pica “Pedir
                    correcciones”.
                  </p>
                )
              )}
              <label className={s.campoNota}>
                <span>Nota para el proveedor (para correcciones o rechazo)</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={nota}
                  placeholder="Ej. La INE se ve borrosa; súbela otra vez por los dos lados."
                  onChange={(e) => setNota(e.target.value)}
                />
              </label>
              <div className={s.acciones}>
                {!aprobado && (
                  <button
                    type="button"
                    className={s.rechazar}
                    disabled={!!enviando}
                    onClick={() => void decidir('rechazado')}
                  >
                    Rechazar solicitud
                  </button>
                )}
                {aprobado && (
                  <label className={s.confirmar}>
                    <input
                      type="checkbox"
                      checked={reabrir}
                      onChange={(e) => setReabrir(e.target.checked)}
                    />
                    Entiendo que deja de verse mientras corrige
                  </label>
                )}
                {/* Con algo por corregir no se puede aprobar: queda solo "Pedir correcciones". */}
                <Button
                  variant={porCorregir ? 'primary' : 'secondary'}
                  loading={enviando === 'falta_info'}
                  disabled={!!enviando || (aprobado && !reabrir)}
                  onClick={() => void decidir('falta_info')}
                >
                  Pedir correcciones{porCorregir ? ` (${porCorregir})` : ''}
                </Button>
                {!porCorregir && (
                  <Button
                    loading={enviando === 'aprobado'}
                    disabled={!!enviando || !n.enviado}
                    onClick={() => void decidir('aprobado')}
                  >
                    Aprobar negocio
                  </Button>
                )}
              </div>
            </section>
          )}

          {gruposPermisos.length > 0 && (
            <section className={s.tarjeta}>
              <h2>Permisos de sus servicios</h2>
              {gruposPermisos.map((g) => (
                <div key={g.lugar} className={s.grupoServicio}>
                  <div className={s.servicioCabeza}>
                    <h3>
                      {g.titulo}
                      {g.lugar && <small>{g.lugar}</small>}
                    </h3>
                  </div>
                  <ul>
                    {g.permisos.map((p) => (
                      <PermisoFila
                        key={p.id}
                        p={p}
                        alCambiar={() => {
                          void cargar()
                          alCambiar()
                        }}
                        alAviso={avisar}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}
        </div>

        <aside className={s.lateral}>
          {fotos && (
            <section className={s.tarjeta}>
              <h2>Fotos por revisar</h2>
              <p className={s.atenuado}>El cliente no las ve hasta que se aprueban.</p>
              <ul className={s.servicios}>
                {fotos.lugares.map((l) => (
                  <li key={l.clave}>
                    <span>
                      <strong>{l.nombre}</strong>
                      <small>
                        {l.fotos.length} {l.fotos.length === 1 ? 'foto' : 'fotos'}
                      </small>
                    </span>
                    <Link to={dondeRevisar(l)} className={s.cambiar}>
                      Revisar fotos
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <SaludNegocio negocio={id} />
          <section className={s.tarjeta}>
            <h2>Servicios</h2>
            {n.servicios.length === 0 ? (
              <p className={s.atenuado}>Todavía no da de alta servicios.</p>
            ) : (
              <ul className={s.servicios}>
                {n.servicios.map((x) => (
                  <li key={x.id}>
                    <span>
                      <strong>{x.nombre}</strong>
                      <small>
                        {nombreCategoria(x.categoria)}
                        {x.lugar ? ` · ${x.lugar}` : ''}
                      </small>
                    </span>
                    <span className={s.estado} data-estado={x.estado}>
                      {ESTADO_SERVICIO[x.estado] ?? x.estado}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <NotasInternas entidad="provider" id={id} className={s.tarjeta} />
        </aside>
      </div>
    </>
  )
}
