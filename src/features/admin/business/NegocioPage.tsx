import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { nombreCategoria } from '@/features/provider/catalogo/servicio'
import { agruparFotos, leerFotosPorRevisar, type GrupoFotos } from '../fotos/api'
import { NotasInternas } from '../notas/NotasInternas'
import { ESTADOS, leerNegocioRevision, type NegocioRevision } from './api'
import { leerServicios, type DetalleServicio } from './api-servicios'
import { MarcoAdmin } from './MarcoAdmin'
import { RevisarDocumentos } from './RevisarDocumentos'
import { SaludNegocio } from './SaludNegocio'
import { ServicioNegocio, ServiciosNegocio } from './ServiciosNegocio'
import s from './Admin.module.css'
import p from './Negocio.module.css'

// Bloque B1 · RF-085 y RF-095 · Un negocio dentro de Administración · Negocios, en pestañas:
// sus servicios (cada uno se abre ahí mismo), sus documentos y permisos, y sus datos con la salud y
// las notas del equipo. Uno aprobado abre en Servicios; los demás, en Documentos, que es lo que falta.

let avisos = 0

const PESTANAS = [
  ['servicios', 'Servicios'],
  ['documentos', 'Documentos y permisos'],
  ['datos', 'Datos y notas'],
] as const

export function NegocioPage() {
  const { id = '' } = useParams()
  const [version, setVersion] = useState(0)
  return (
    <MarcoAdmin seccion="negocios" version={version}>
      <Negocio key={id} id={id} alCambiar={() => setVersion((v) => v + 1)} />
    </MarcoAdmin>
  )
}

function Negocio({ id, alCambiar }: { id: string; alCambiar: () => void }) {
  const { client } = useAuth()
  const [params] = useSearchParams()
  const [n, setN] = useState<NegocioRevision>()
  const [detalles, setDetalles] = useState<Record<string, DetalleServicio>>()
  const [fotos, setFotos] = useState<GrupoFotos>()
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error'; texto: string; clave: number }>()
  const avisar = useCallback(
    (tipo: 'success' | 'error', texto: string) => setAviso({ tipo, texto, clave: ++avisos }),
    [],
  )

  useEffect(() => {
    let vigente = true
    leerNegocioRevision(client, id).then(
      (r) => vigente && setN(r),
      () => vigente && avisar('error', 'No pudimos cargar el negocio.'),
    )
    leerServicios(client, id).then(
      (d) => vigente && setDetalles(d),
      () => vigente && avisar('error', 'No pudimos cargar las fotos y los precios.'),
    )
    leerFotosPorRevisar(client).then(
      (l) => vigente && setFotos(agruparFotos(l.filter((f) => f.negocio === id))[0]),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [avisar, client, id])

  async function recargar() {
    setN(await leerNegocioRevision(client, id))
    alCambiar()
  }

  const alerta = aviso && (
    <Alert
      key={aviso.clave}
      type={aviso.tipo}
      title={aviso.texto}
      duracion={aviso.tipo === 'success' ? 5000 : undefined}
    />
  )
  if (!n) return alerta || <div className={s.cargando} aria-busy="true" />

  const servicio = n.servicios.find((x) => x.id === params.get('servicio'))
  const pedida = PESTANAS.find(([k]) => k === params.get('ver'))?.[0]
  const pestana = servicio
    ? 'servicios'
    : (pedida ?? (n.status === 'aprobado' ? 'servicios' : 'documentos'))

  return (
    <>
      <nav className={s.migas} aria-label="Ruta">
        <Link to="/admin/negocios">Negocios</Link>
        <span aria-hidden="true">›</span>
        {servicio ? (
          <>
            <Link to="?ver=servicios">{n.nombre}</Link>
            <span aria-hidden="true">›</span>
            <strong>{servicio.nombre}</strong>
          </>
        ) : (
          <strong>{n.nombre}</strong>
        )}
      </nav>
      {alerta}
      <header className={p.encabezado}>
        <div className={s.tituloNegocio}>
          <h1>{n.nombre}</h1>
          <span className={s.estado} data-estado={n.status}>
            {n.status === 'pendiente' && n.enviado
              ? 'Por revisar'
              : (ESTADOS[n.status] ?? n.status)}
          </span>
        </div>
        <p className={s.atenuado}>
          {[n.dueno || 'Sin nombre', [n.municipio, n.estado].filter(Boolean).join(', ')]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <nav className={p.pestanas} aria-label="Del negocio">
          {PESTANAS.map(([k, texto]) => (
            <Link key={k} to={`?ver=${k}`} aria-current={pestana === k ? 'page' : undefined}>
              {texto}
              {k === 'servicios' && ` · ${n.servicios.length}`}
            </Link>
          ))}
        </nav>
      </header>

      {servicio ? (
        <ServicioNegocio
          key={servicio.id}
          servicio={servicio}
          detalle={detalles?.[servicio.id]}
          permisos={n.permisos}
        />
      ) : pestana === 'servicios' ? (
        <ServiciosNegocio servicios={n.servicios} detalles={detalles} porRevisar={fotos} />
      ) : pestana === 'documentos' ? (
        <RevisarDocumentos n={n} recargar={recargar} avisar={avisar} />
      ) : (
        <div className={s.columnas}>
          <div className={s.principal}>
            <section className={s.tarjeta}>
              <h2>Datos del negocio</h2>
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
                  <dd>
                    {n.tipoPersona === 'moral' ? 'Empresa (persona moral)' : 'Persona física'}
                  </dd>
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
            <NotasInternas entidad="provider" id={id} className={s.tarjeta} />
          </div>
          <aside className={s.lateral}>
            <SaludNegocio negocio={id} />
          </aside>
        </div>
      )}
    </>
  )
}
