import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { borrarBorrador, leerBorrador, useBorradorAutomatico } from './borrador'
import { Alert } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import type { MiNegocio } from '../registro/api'
import { CATEGORIAS } from '../registro/negocio'
import {
  anticipoDelNegocio,
  fotosDelServicio,
  guardarServicio,
  leerCatalogo,
  requisitosDelServicio,
  resumenPermisos,
  type Foto,
  type Requisito,
  type ResumenPermisos,
} from './api'
import { AvisoFijo, Recuperado } from './Avisos'
import { nombreTarifa, precioBase, revisarAnticipo } from './catalogo'
import {
  LoQueRecibes,
  SeccionDatos,
  SeccionPermisos,
  SeccionPrecios,
  VistaCliente,
} from './Secciones'
import { SeccionFotos } from './SeccionFotos'
import {
  aDatos,
  desdeServicio,
  MAX_FOTOS,
  MIN_FOTOS,
  nombreCategoria,
  servicioNuevo,
  tarifasDe,
  vecesPorEvento,
  type ServicioEnEdicion,
  faltaEnTarifas,
  textoHoras,
} from './servicio'
import styles from './Catalogo.module.css'
import e from './EditarServicio.module.css'
import a from './Asistente.module.css'

// Bloque B1 · RF-057, RF-062 y RF-063 · Nuevo servicio en 6 pasos (Figma · D04 · fila D2–D7):
// categoría → datos → fotos → permisos y documentos → precios y anticipo → revisar y publicar.
// Desde el paso 2 el servicio ya existe como borrador; el paso y el id viven en la dirección.

const PASOS = [
  'Categoría',
  'Datos',
  'Fotos',
  'Permisos y documentos',
  'Precios y anticipo',
  'Revisar y publicar',
]

const DESCRIPCION: Record<string, string> = {
  salones: 'Salón, jardín o terraza, por turno o evento.',
  catering: 'Banquete, taquiza, meseros, barra de bebidas.',
  espectaculos: 'DJ, grupo, show infantil, juegos inflables.',
  mobiliario: 'Sillas, mesas, mantelería, carpas, pistas.',
  decoracion: 'Flores, globos, centros de mesa, arcos.',
  fotografia: 'Foto, video, cabina de fotos.',
  pasteleria: 'Pasteles, mesa de postres, galletas.',
}

const textoPermisos = (r?: ResumenPermisos) =>
  !r || (r.obligatorios === 0 && r.condicionales === 0)
    ? 'No pide permisos · se publica al guardar'
    : r.obligatorios > 0
      ? `Pide ${r.obligatorios} ${r.obligatorios === 1 ? 'permiso' : 'permisos'} para publicarse`
      : 'Según lo que ofrezcas'

let avisos = 0
const nuevaClave = () => ++avisos

export function NuevoServicioPage() {
  return (
    <MarcoProveedor seccion="servicios">
      {(negocio) => <Asistente negocio={negocio} />}
    </MarcoProveedor>
  )
}

function Asistente({ negocio }: { negocio: MiNegocio }) {
  const { client, session } = useAuth()
  const cuenta = session?.user.id
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const paso = Math.min(6, Math.max(1, Number(params.get('paso')) || 1))
  const id = params.get('id')

  const [s, setS] = useState<ServicioEnEdicion>()
  /** Lo que está en la base; si `s` es distinto, se guarda un borrador en el navegador. */
  const [guardado, setGuardado] = useState<ServicioEnEdicion>()
  const [recuperado, setRecuperado] = useState<number | null>(null)
  const [fotos, setFotos] = useState<Foto[]>([])
  const [resumen, setResumen] = useState<Record<string, ResumenPermisos>>({})
  // En el paso 6: null mientras se revisa, 'error' si no se pudo leer.
  const [revision, setRevision] = useState<Requisito[] | 'error' | null>(null)
  const [guardando, setGuardando] = useState(false)
  // Un horario abierto sin guardar se perdería al seguir.
  const horarioAbierto = useRef(false)
  const alEditarHorario = useCallback((abierto: boolean) => {
    horarioAbierto.current = abierto
  }, [])
  const [confirmo, setConfirmo] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; clave: number }>()
  const error = (texto: string) => setAviso({ texto, clave: nuevaClave() })

  // Cargar el servicio (si ya existe) o uno nuevo con el anticipo del negocio.
  useEffect(() => {
    let vigente = true
    async function cargar() {
      if (id) {
        const encontrado = (await leerCatalogo(client)).find((x) => x.id === id)
        if (!vigente) return
        if (!encontrado) return navigate('/proveedor/servicios', { replace: true })
        const base = desdeServicio(encontrado)
        const local = cuenta ? leerBorrador(cuenta, id) : null
        setGuardado(base)
        setS(local?.s ?? base)
        setRecuperado(local?.cuando ?? null)
        setFotos(await fotosDelServicio(client, id))
      } else {
        const def = await anticipoDelNegocio(client, negocio.id)
        const inicial = params.get('categoria') ?? negocio.categorias[0] ?? 'salones'
        if (!vigente) return
        const base = servicioNuevo(inicial, def)
        const local = cuenta ? leerBorrador(cuenta, null) : null
        setGuardado((actual) => actual ?? base)
        setS((actual) => actual ?? local?.s ?? base)
        setRecuperado(local?.cuando ?? null)
      }
    }
    cargar().catch(() => vigente && error('No pudimos cargar el servicio. Recarga la página.'))
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, id, cuenta])

  useBorradorAutomatico(cuenta, id, s, guardado)

  useEffect(() => {
    resumenPermisos(client).then(setResumen, () => undefined)
  }, [client])

  // ¿La categoría pide algo (aunque sea opcional)? Si no, el paso 4 se salta solo.
  const r = s ? resumen[s.categoria] : undefined
  const sinPermisos = !!r && r.obligatorios + r.condicionales + r.opcionales === 0

  // En el paso 6, el estado de los permisos.
  useEffect(() => {
    if (paso !== 6 || !id) return
    requisitosDelServicio(client, id).then(setRevision, () => setRevision('error'))
  }, [client, id, paso])

  const tarifas = useMemo(() => (s ? tarifasDe(s) : []), [s])
  if (!s) return <div className={e.cargando} aria-busy="true" />

  const cambiar = (cambio: Partial<ServicioEnEdicion>) => {
    setS((x) => (x ? { ...x, ...cambio } : x))
    // Ya lo está corrigiendo: el error viejo sobra.
    setAviso(undefined)
  }
  const ir = (n: number, nuevoId = id) =>
    setParams(nuevoId ? { paso: String(n), id: nuevoId } : { paso: String(n) })

  /** Guarda el borrador completo; devuelve el id. */
  async function guardar(
    servicio: ServicioEnEdicion = s!,
    publicar = false,
  ): Promise<string | null> {
    setGuardando(true)
    try {
      const nuevo = await guardarServicio(client, id, aDatos(servicio, publicar))
      // Ya está en la base: el borrador del navegador sobra.
      setGuardado(servicio)
      setRecuperado(null)
      if (cuenta) {
        borrarBorrador(cuenta, id)
        borrarBorrador(cuenta, null)
      }
      return nuevo
    } catch (err) {
      const m = (err as { message?: string }).message?.replace(
        'Sube los 1 permisos obligatorios',
        'Sube el permiso obligatorio',
      )
      error(m ? `${m}.` : 'No pudimos guardar. Inténtalo de nuevo.')
      return null
    } finally {
      setGuardando(false)
    }
  }

  async function continuar() {
    setAviso(undefined)
    if (paso === 1) return ir(2)
    if (paso === 2) {
      if (s!.nombre.trim().length < 2) return error('Escribe el nombre del servicio.')
      const nuevo = await guardar()
      if (nuevo) ir(3, nuevo)
      return
    }
    if (paso === 3) {
      if (fotos.length < MIN_FOTOS) return error(`Sube al menos ${MIN_FOTOS} fotos para seguir.`)
      return ir(sinPermisos ? 5 : 4)
    }
    if (paso === 4) return ir(5)
    if (paso === 5) {
      if (horarioAbierto.current) return error('Guarda o cancela el horario que estás escribiendo.')
      const falta = faltaEnTarifas(s!)
      if (falta) return error(falta)
      const r = revisarAnticipo(Number(s!.pct), precioBase(tarifas) * vecesPorEvento(s!))
      if (!r.ok) return error(`Anticipo: ${r.mensaje}`)
      if (await guardar()) ir(6)
      return
    }
    // Paso 6: publicar (o enviar a revisión).
    if (!confirmo) return error('Confirma que la información es correcta.')
    const listo = await guardar(s!, true)
    if (listo) navigate(`/proveedor/servicios/${listo}/listo`)
  }

  function atras() {
    setAviso(undefined)
    if (paso === 1) return navigate('/proveedor/servicios')
    ir(paso === 5 && sinPermisos ? 3 : paso - 1)
  }

  async function guardarBorrador() {
    if (horarioAbierto.current) return error('Guarda o cancela el horario que estás escribiendo.')
    if (s!.nombre.trim().length < 2) return error('Escribe el nombre del servicio para guardarlo.')
    const falta = faltaEnTarifas(s!, false)
    if (falta) return error(falta)
    if (await guardar())
      navigate('/proveedor/servicios', {
        state: { aviso: `Guardamos "${s!.nombre.trim()}" como borrador.` },
      })
  }

  const requisitos = Array.isArray(revision) ? revision : []
  const faltan = requisitos.filter((r) => r.obligatorio && !r.ruta).length
  const porRevisar = requisitos.filter(
    (r) => r.obligatorio && r.ruta && r.estado !== 'aprobado',
  ).length
  const textoFinal = porRevisar > 0 ? 'Enviar a revisión' : 'Publicar'

  return (
    <div className={e.pagina}>
      <nav className={e.migas} aria-label="Ruta">
        <Link to="/proveedor/servicios">Tus servicios</Link> <span aria-hidden="true">›</span>{' '}
        <strong>Nuevo servicio{paso > 1 ? ` · ${nombreCategoria(s.categoria)}` : ''}</strong>
      </nav>

      <header>
        <h1 className={a.titulo}>
          {paso === 1 ? '¿Qué vas a ofrecer?' : `Nuevo servicio · ${nombreCategoria(s.categoria)}`}
        </h1>
        <p className={styles.atenuado}>{SUBTITULOS[paso - 1]}</p>
      </header>

      <div className={a.avance}>
        <p className={a.avanceTexto}>
          <strong>Paso {paso} de 6</strong>
          <span>· {PASOS[paso - 1]}</span>
          {paso < 6 && <small>Sigue: {PASOS[paso === 3 && sinPermisos ? 4 : paso]}</small>}
        </p>
        <ol className={a.barra} aria-hidden="true">
          {PASOS.map((p, i) => (
            <li key={p} data-hecho={i < paso || undefined} />
          ))}
        </ol>
      </div>

      {aviso && (
        <AvisoFijo>
          <Alert
            key={aviso.clave}
            type="error"
            title={aviso.texto}
            onCerrar={() => setAviso(undefined)}
          />
        </AvisoFijo>
      )}

      {paso === 1 ? (
        <div className={a.categorias} role="group" aria-label="Categoría del servicio">
          {CATEGORIAS.map((c) => (
            <button
              key={c.slug}
              type="button"
              className={a.categoria}
              aria-pressed={s.categoria === c.slug}
              onClick={() => cambiar({ categoria: c.slug, respuestas: {} })}
            >
              <strong>
                {c.nombre}
                {negocio.categorias.includes(c.slug) && <small>De tu negocio</small>}
              </strong>
              <span>{DESCRIPCION[c.slug]}</span>
              <em>{textoPermisos(resumen[c.slug])}</em>
            </button>
          ))}
        </div>
      ) : (
        <div className={e.columnas}>
          <div className={e.principal}>
            {recuperado && (
              <Recuperado
                cuando={recuperado}
                alDescartar={() => {
                  setS(guardado)
                  if (cuenta) borrarBorrador(cuenta, id ?? null)
                  setRecuperado(null)
                }}
              />
            )}
            {paso === 2 && <SeccionDatos s={s} cambiar={cambiar} />}
            {paso === 3 && id && (
              <SeccionFotos
                negocio={negocio.id}
                servicio={id}
                categoria={s.categoria}
                fotos={fotos}
                alCambiar={setFotos}
                alError={error}
              />
            )}
            {paso === 4 && id && (
              <SeccionPermisos
                negocio={negocio.id}
                servicio={id}
                s={s}
                cambiar={cambiar}
                guardarRespuestas={async (c) => {
                  await guardar({ ...s, ...c })
                }}
                alError={error}
              />
            )}
            {paso === 5 && (
              <SeccionPrecios
                s={s}
                cambiar={cambiar}
                servicio={id ?? undefined}
                negocio={negocio.id}
                alEditarHorario={alEditarHorario}
              />
            )}
            {paso === 6 && (
              <section className={e.tarjeta}>
                <h2>Revisa tu servicio</h2>
                <ul className={a.resumen}>
                  <Fila
                    etiqueta="Categoría"
                    valor={`${nombreCategoria(s.categoria)} · ${s.tipo === 'extra' ? 'extra' : 'servicio principal'}`}
                    paso={1}
                  />
                  <Fila
                    etiqueta="Datos"
                    valor={[
                      s.nombre,
                      s.capacidad && `hasta ${s.capacidad} personas`,
                      s.incluye.length &&
                        `${s.incluye.length} ${s.incluye.length === 1 ? 'cosa incluida' : 'cosas incluidas'}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    paso={2}
                    id={id}
                  />
                  <Fila etiqueta="Fotos" valor={`${fotos.length} fotos`} paso={3} id={id} />
                  {!sinPermisos && (
                    <Fila
                      etiqueta="Permisos y documentos legales"
                      valor={
                        revision === null
                          ? 'Revisando tus permisos…'
                          : revision === 'error'
                            ? 'No pudimos revisar tus permisos. Vuelve al paso 4 para verlos.'
                            : !requisitos.some((x) => x.obligatorio)
                              ? 'No pide permisos obligatorios'
                              : requisitos
                                  .filter((r) => r.obligatorio)
                                  .map(
                                    (r) =>
                                      `${r.nombre}: ${r.estado === 'aprobado' ? 'aprobado' : r.ruta ? 'por revisar' : 'falta'}`,
                                  )
                                  .join(' · ')
                      }
                      marca={
                        faltan > 0
                          ? `${faltan} por subir`
                          : porRevisar > 0
                            ? `${porRevisar} por revisar`
                            : undefined
                      }
                      paso={4}
                      id={id}
                    />
                  )}
                  <Fila
                    etiqueta="Precios y anticipo"
                    valor={`${tarifas
                      .filter((t) => t.monto > 0)
                      .map((t) => `${nombreTarifa(t)} ${formatMoney(t.monto, { cents: false })}`)
                      .join(
                        ' · ',
                      )}${textoHoras(s) ? ` · ${textoHoras(s)}` : ''} · anticipo ${Math.round(Number(s.pct))} %${s.exige ? ' (exigido)' : ''}`}
                    paso={5}
                    id={id}
                  />
                </ul>
                <label className={a.confirmar}>
                  <input
                    type="checkbox"
                    checked={confirmo}
                    onChange={(x) => setConfirmo(x.target.checked)}
                  />
                  <span>
                    Confirmo que la información es correcta y que cuento con los permisos que pide
                    este servicio. Acepto que ORGANICE lo revise antes de publicarlo.
                  </span>
                </label>
                {faltan > 0 ? (
                  <p className={a.avisoBeige}>
                    Te{' '}
                    {faltan === 1
                      ? 'falta subir 1 permiso obligatorio'
                      : `faltan subir ${faltan} permisos obligatorios`}
                    . Puedes guardarlo como borrador y terminarlo después.
                  </p>
                ) : porRevisar > 0 ? (
                  <p className={a.avisoBeige}>
                    Se publica en cuanto aprobemos sus permisos (24 a 48 horas). Mientras tanto
                    aparece en "Tus servicios" como "En revisión".
                  </p>
                ) : null}
              </section>
            )}
          </div>
          <aside className={e.lateral}>
            <VistaCliente s={s} fotos={fotos} conPrecio={paso >= 5} servicio={id ?? undefined} />
            {paso >= 5 && <LoQueRecibes s={s} />}
            <div className={e.reembolso}>
              <strong>{CONSEJOS[paso - 2]?.[0]}</strong>
              <span>{CONSEJOS[paso - 2]?.[1]}</span>
            </div>
          </aside>
        </div>
      )}

      <div className={a.pie}>
        <button type="button" className={a.atras} onClick={atras}>
          ← {paso === 1 ? 'Cancelar' : 'Atrás'}
        </button>
        <span className={a.espacio} />
        {paso >= 2 && (
          <button
            type="button"
            className={styles.botonContorno}
            disabled={guardando}
            onClick={() => void guardarBorrador()}
          >
            Guardar borrador
          </button>
        )}
        <button
          type="button"
          className={styles.botonOscuro}
          disabled={
            guardando || (paso === 6 && (faltan > 0 || (!sinPermisos && !Array.isArray(revision))))
          }
          onClick={() => void continuar()}
        >
          {guardando
            ? 'Guardando…'
            : paso === 1
              ? `Continuar con ${nombreCategoria(s.categoria)}`
              : paso === 6
                ? textoFinal
                : 'Continuar'}
        </button>
      </div>
    </div>
  )
}

function Fila({
  etiqueta,
  valor,
  marca,
  paso,
  id,
}: {
  etiqueta: string
  valor: string
  marca?: string
  paso: number
  id?: string | null
}) {
  return (
    <li>
      <div>
        <strong>{etiqueta}</strong>
        <span>{valor}</span>
      </div>
      {marca ? <span className={a.marca}>{marca}</span> : <span />}
      <Link to={`/proveedor/servicios/nuevo?paso=${paso}${id ? `&id=${id}` : ''}`}>Editar</Link>
    </li>
  )
}

const SUBTITULOS = [
  'Elige la categoría de este servicio. Después pones su nombre, precio, fotos y anticipo. Puedes agregar todos los que quieras, uno por uno.',
  'Cuéntale al cliente qué es y qué incluye. Lo podrás cambiar cuando quieras.',
  `Las fotos son lo primero que ve el cliente. Sube de ${MIN_FOTOS} a ${MAX_FOTOS} y elige la principal.`,
  'Revisamos estos documentos antes de publicarlo. Un permiso sirve para todos tus servicios a los que aplica.',
  'Pon tu precio normal y, si quieres, excepciones por fechas o días. Después decide cuánto pides para apartar.',
  'Revisa que todo esté bien antes de enviarlo.',
]

const CONSEJOS: [string, string][] = [
  [
    'Un servicio = algo que se aparta por separado',
    'Si tienes dos salones, crea uno por cada salón: cada uno tiene su propio calendario y sus permisos.',
  ],
  [
    'Fotos que venden',
    'Luz natural, el lugar montado como para un evento y al menos una foto de noche. No se permiten logotipos ni teléfonos.',
  ],
  [
    '¿Por qué te los pedimos?',
    'Así el cliente sabe que el servicio es seguro y legal. Con los permisos verificados, tu servicio lleva una insignia.',
  ],
  [
    'El anticipo aparta la fecha',
    'Se devuelve completo si el cliente cancela en los 7 días siguientes a pagar y antes del evento. El resto se paga antes del evento.',
  ],
  [
    '¿Qué pasa después?',
    'Si pide permisos, los revisamos en 24 a 48 horas y te avisamos. Después aparece en las búsquedas y ya lo pueden apartar.',
  ],
]
