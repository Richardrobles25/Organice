import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { borrarBorrador, leerBorrador, useBorradorAutomatico } from './borrador'
import { Alert } from '@/shared/components'
import { formatTime } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import type { MiNegocio } from '../registro/api'
import {
  fotosDelServicio,
  guardarServicio,
  leerCatalogo,
  type EstadoServicio,
  type Servicio,
  type Foto,
} from './api'
import { AvisoFijo, Recuperado } from './Avisos'
import { precioBase, revisarAnticipo } from './catalogo'
import {
  LoQueRecibes,
  SeccionDatos,
  SeccionPermisos,
  SeccionPrecios,
  VistaCliente,
} from './Secciones'
import { IndiceSecciones } from './IndiceSecciones'
import { SeccionFotos } from './SeccionFotos'
import {
  aDatos,
  desdeServicio,
  faltaEnTarifas,
  MIN_FOTOS,
  nombreCategoria,
  tarifasDe,
  vecesPorEvento,
  type ServicioEnEdicion,
} from './servicio'
import styles from './Catalogo.module.css'
import e from './EditarServicio.module.css'
import a from './Asistente.module.css'

// Bloque B1 · RF-057, RF-062 y RF-063 · Editar servicio, todo en una página (Figma · D04 · D10):
// datos, fotos, permisos, tarifas y anticipo. Un servicio nuevo se crea con el asistente.

const ETIQUETA: Record<EstadoServicio, string> = {
  publicado: 'Publicado',
  en_revision: 'En revisión',
  borrador: 'Borrador',
}

/** Baja (o sube) hasta el primer campo que falta, para que no haya que buscarlo. */
function irALoQueFalta() {
  requestAnimationFrame(() => {
    const falta = document.querySelector<HTMLElement>(
      'main [data-falta], main [aria-invalid="true"]',
    )
    if (!falta) return
    falta.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    // En teléfono no: el teclado taparía el aviso.
    if (!window.matchMedia?.('(pointer: fine)').matches) return
    const campo = falta.matches('input') ? falta : falta.querySelector<HTMLElement>('input')
    campo?.focus({ preventScroll: true })
  })
}

/** La hora de quien está guardando. */
const zonaDeAqui = () => Intl.DateTimeFormat().resolvedOptions().timeZone

let avisos = 0
const nuevaClave = () => ++avisos

export function EditarServicioPage() {
  return (
    <MarcoProveedor seccion="servicios">{(negocio) => <Editor negocio={negocio} />}</MarcoProveedor>
  )
}

function Editor({ negocio }: { negocio: MiNegocio }) {
  const { id = '' } = useParams()
  const { client, session } = useAuth()
  const cuenta = session?.user.id
  const navigate = useNavigate()
  const [s, setS] = useState<ServicioEnEdicion>()
  /** Lo que está en la base; si `s` es distinto, se guarda un borrador en el navegador. */
  const [guardado, setGuardado] = useState<ServicioEnEdicion>()
  const [recuperado, setRecuperado] = useState<number | null>(null)
  const [estado, setEstado] = useState<EstadoServicio>('borrador')
  const [fotos, setFotos] = useState<Foto[]>([])
  const [guardando, setGuardando] = useState(false)
  const [contenido, setContenido] = useState<HTMLDivElement | null>(null)
  /** La hora del último guardado: queda a la vista cuando el aviso ya se fue. */
  const [guardadoEl, setGuardadoEl] = useState<string>()
  // Un horario abierto sin guardar se perdería al seguir.
  const horarioAbierto = useRef(false)
  const alEditarHorario = useCallback((abierto: boolean) => {
    horarioAbierto.current = abierto
  }, [])
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()
  const error = (texto: string) => setAviso({ tipo: 'error', texto, clave: nuevaClave() })
  /** Lo que falta para guardar: se dice y se lleva a la persona hasta ahí. */
  const falla = (texto: string) => {
    error(texto)
    irALoQueFalta()
  }

  useEffect(() => {
    let vigente = true
    async function cargar() {
      // Las fotos llegan junto con lo demás: si llegaran después, empujarían toda la página.
      const [catalogo, suyas] = await Promise.all([
        leerCatalogo(client),
        fotosDelServicio(client, id),
      ])
      const encontrado = catalogo.find((x) => x.id === id)
      if (!vigente) return
      if (!encontrado) return navigate('/proveedor/servicios', { replace: true })
      const base = desdeServicio(encontrado)
      const local = cuenta ? leerBorrador(cuenta, id) : null
      setGuardado(base)
      setS(local?.s ?? base)
      setRecuperado(local?.cuando ?? null)
      setEstado(encontrado.estado)
      setFotos(suyas)
    }
    cargar().catch(() => vigente && error('No pudimos cargar el servicio. Recarga la página.'))
    return () => {
      vigente = false
    }
  }, [client, id, navigate, cuenta])

  useBorradorAutomatico(cuenta, id, s, guardado)

  if (!s) return <div className={e.cargando} aria-busy="true" />
  const cambiar = (cambio: Partial<ServicioEnEdicion>) => {
    setS((x) => (x ? { ...x, ...cambio } : x))
    // Ya lo está corrigiendo: un error viejo a la vista haría creer que sigue mal.
    setAviso((x) => (x?.tipo === 'error' ? undefined : x))
  }
  const sinGuardar = JSON.stringify(s) !== JSON.stringify(guardado)

  async function guardar(publicar: boolean, servicio: ServicioEnEdicion = s!) {
    if (horarioAbierto.current && servicio === s)
      return falla('Guarda o cancela el horario que estás escribiendo.')
    if (servicio.nombre.trim().length < 2) return falla('Escribe el nombre del servicio.')
    if (publicar && fotos.length < MIN_FOTOS)
      return error(`Sube al menos ${MIN_FOTOS} fotos para publicar.`)
    const tarifas = tarifasDe(servicio)
    const falta = faltaEnTarifas(servicio, publicar)
    if (falta) return falla(falta)
    const r = revisarAnticipo(Number(servicio.pct), precioBase(tarifas) * vecesPorEvento(servicio))
    if (!r.ok) return falla(`Anticipo: ${r.mensaje}`)
    setAviso(undefined)
    setGuardando(true)
    try {
      await guardarServicio(client, id, aDatos(servicio, publicar))
      // Ya está en la base: el borrador del navegador sobra.
      setGuardado(servicio)
      setGuardadoEl(formatTime(new Date(), { timeZone: zonaDeAqui() }))
      setRecuperado(null)
      if (cuenta) borrarBorrador(cuenta, id)
      // Ya se guardó: si esta lectura falla, no es un error al guardar.
      const catalogo = await leerCatalogo(client).catch((): Servicio[] => [])
      const est = catalogo.find((x) => x.id === id)?.estado ?? estado
      setEstado(est)
      setAviso({
        tipo: 'success',
        texto:
          est === 'publicado'
            ? 'Cambios guardados. Tu servicio está publicado.'
            : est === 'en_revision'
              ? 'Guardado. Se publica en cuanto aprobemos sus permisos.'
              : 'Guardado como borrador.',
        clave: nuevaClave(),
      })
    } catch (err) {
      const m = (err as { message?: string }).message?.replace(
        'Sube los 1 permisos obligatorios',
        'Sube el permiso obligatorio',
      )
      error(m ? `${m}.` : 'No pudimos guardar. Inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  // Mientras esté publicado o en revisión, guardar conserva esa intención.
  const quierePublicar = estado !== 'borrador'

  return (
    <div className={e.pagina}>
      <nav className={e.migas} aria-label="Ruta">
        <Link to="/proveedor/servicios">Tus servicios</Link> <span aria-hidden="true">›</span>{' '}
        <strong>{s.nombre.trim() || 'Servicio'}</strong>
      </nav>

      <header className={styles.cabecera}>
        <div>
          <h1>{s.nombre.trim() || 'Servicio'}</h1>
          <p className={styles.atenuado}>
            {nombreCategoria(s.categoria)} ·{' '}
            <span
              className={a.estado}
              data-estado={estado === 'en_revision' ? 'en-revision' : estado}
            >
              {ETIQUETA[estado]}
            </span>
          </p>
        </div>
      </header>

      <IndiceSecciones contenido={contenido} label="Secciones del servicio" />

      <div className={e.columnas}>
        <div ref={setContenido} className={e.principal}>
          {recuperado && (
            <Recuperado
              cuando={recuperado}
              alDescartar={() => {
                setS(guardado)
                if (cuenta) borrarBorrador(cuenta, id)
                setRecuperado(null)
              }}
            />
          )}
          <SeccionDatos s={s} cambiar={cambiar} />
          <SeccionFotos
            negocio={negocio.id}
            servicio={id}
            categoria={s.categoria}
            publicado={estado === 'publicado'}
            fotos={fotos}
            alCambiar={setFotos}
            alError={error}
          />
          <SeccionPermisos
            negocio={negocio.id}
            servicio={id}
            s={s}
            cambiar={cambiar}
            guardarRespuestas={async (c) => {
              await guardarServicio(client, id, aDatos({ ...s, ...c }, false))
              // Guardar respuestas como borrador no debe despublicar: se vuelve a pedir si estaba.
              if (quierePublicar) await guardar(true, { ...s, ...c })
              else setGuardado({ ...s, ...c })
            }}
            alError={error}
          />
          <SeccionPrecios
            s={s}
            cambiar={cambiar}
            servicio={id}
            negocio={negocio.id}
            alEditarHorario={alEditarHorario}
          />
        </div>
        <aside className={`${e.lateral} ${e.conIndice}`}>
          <VistaCliente s={s} fotos={fotos} conPrecio servicio={id} />
          <LoQueRecibes s={s} />
          {aviso && (
            <AvisoFijo>
              <Alert
                key={aviso.clave}
                type={aviso.tipo}
                title={aviso.texto}
                duracion={aviso.tipo === 'success' ? 5000 : undefined}
                onCerrar={() => setAviso(undefined)}
              />
            </AvisoFijo>
          )}
          <p className={e.estadoGuardado} role="status">
            {guardando
              ? 'Guardando tus cambios…'
              : sinGuardar
                ? 'Tienes cambios sin guardar.'
                : guardadoEl
                  ? `Todo guardado a las ${guardadoEl}.`
                  : 'No hay cambios por guardar.'}
          </p>
          <div className={e.guardar}>
            <Link className={styles.botonContorno} to="/proveedor/servicios">
              Cancelar
            </Link>
            {quierePublicar ? (
              <button
                type="button"
                className={styles.botonOscuro}
                disabled={guardando}
                onClick={() => void guardar(true)}
              >
                {guardando ? 'Guardando…' : 'Guardar cambios'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.botonContorno}
                  disabled={guardando}
                  onClick={() => void guardar(false)}
                >
                  Guardar borrador
                </button>
                <button
                  type="button"
                  className={styles.botonOscuro}
                  disabled={guardando}
                  onClick={() => void guardar(true)}
                >
                  {guardando ? 'Guardando…' : 'Publicar'}
                </button>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
