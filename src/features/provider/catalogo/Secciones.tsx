import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { CargaArchivos, VerDocumento } from '@/features/media'
import { TextField, Select, Reloj } from '@/shared/components'
import { aHora, aMinutos } from '@/shared/lib/reloj'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate, formatDayMonth, formatMoney, todayIn } from '@/shared/lib/formato'
import { Escanear } from '../escaner/Escanear'
import {
  capturarPermiso,
  carpetaPermisos,
  guardarPermiso,
  misDirecciones,
  preguntasDeCategoria,
  quitarPermiso,
  requisitosDelServicio,
  leerCatalogo,
  leerCuotas,
  type Foto,
  type Pregunta,
  type Requisito,
  type Servicio,
} from './api'
import { DatosPermiso } from './DatosPermiso'
import {
  anticipo,
  comision,
  cuandoTarifa,
  CUOTAS_INICIALES,
  esNormal,
  montoDesdePct,
  nombreTarifa,
  pagaCliente,
  pctDesdeMonto,
  porciento,
  porUnidad,
  precioBase,
  revisarAnticipo,
  teQueda,
  UNIDADES,
  type Cuotas,
  type Tarifa,
  type TipoServicio,
  type Unidad,
} from './catalogo'
import {
  sugerenciasIncluye,
  ajustarDias,
  diasDisponibles,
  faltaEnDireccion,
  erroresVariosDias,
  faltaPorHoras,
  faltaEnExcepcion,
  nombreCategoria,
  nuevaExcepcion,
  tarifasDe,
  cadaValido,
  horasQueVe,
  vecesPorEvento,
  textoDireccion,
  type Direccion,
  type Excepcion,
  type ServicioEnEdicion,
  EXTRAS_MAX,
  faltaEnExtra,
  nuevoExtra,
  type ExtraEnEdicion,
  campoHoras,
  saldoValido,
  textoHoras,
} from './servicio'
import { SeccionHorarios } from './SeccionHorarios'
import { ESTADOS } from '../registro/ubicacion'
import styles from './Catalogo.module.css'
import e from './EditarServicio.module.css'
import a from './Asistente.module.css'

// Bloque B1 · RF-057, RF-062 y RF-063: las partes de un servicio. Las usan el asistente de 6 pasos
// y la página de edición (Figma · D04 · fila D).

type Cambiar = (cambio: Partial<ServicioEnEdicion>) => void

// ============================================================ Datos
export function SeccionDatos({ s, cambiar }: { s: ServicioEnEdicion; cambiar: Cambiar }) {
  const [nuevo, setNuevo] = useState('')
  const sugeridos = sugerenciasIncluye(s.categoria, s.incluye)
  const agregar = (x: string) => {
    const t = x.trim()
    if (t && !s.incluye.includes(t) && s.incluye.length < 15)
      cambiar({ incluye: [...s.incluye, t] })
    setNuevo('')
  }
  return (
    <section data-indice="Datos" className={e.tarjeta}>
      <h2>Datos del servicio</h2>
      <TextField
        data-falta={s.nombre.trim().length < 2 || undefined}
        label="Nombre del servicio"
        value={s.nombre}
        maxLength={80}
        placeholder="Ej. Renta del salón · turno noche"
        onChange={(x) => cambiar({ nombre: x.target.value })}
      />
      <fieldset className={a.grupo}>
        <legend>¿Cómo se ofrece?</legend>
        <div className={a.opciones}>
          {(
            [
              [
                'principal',
                'Servicio principal',
                'Se aparta por sí solo: el salón, el banquete, el DJ.',
              ],
              [
                'extra',
                'Extra',
                'Un servicio aparte con su propio calendario: meseros, DJ, pista.',
              ],
            ] as [TipoServicio, string, string][]
          ).map(([valor, titulo, detalle]) => (
            <label key={valor} className={a.opcion}>
              <input
                type="radio"
                name="tipo-servicio"
                checked={s.tipo === valor}
                onChange={() => cambiar({ tipo: valor })}
              />
              <span>
                <strong>{titulo}</strong>
                <small>{detalle}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className={e.fila}>
        <TextField
          label="Capacidad máxima"
          inputMode="numeric"
          value={s.capacidad}
          placeholder="250"
          trailing={<span className={e.sufijo}>personas</span>}
          onChange={(x) => cambiar({ capacidad: x.target.value.replace(/\D/g, '').slice(0, 5) })}
        />
      </div>
      <label className={e.selector}>
        <span>Descripción</span>
        <textarea
          rows={3}
          maxLength={300}
          value={s.descripcion}
          placeholder="Qué es, cómo es el lugar o el servicio, qué lo hace especial."
          onChange={(x) => cambiar({ descripcion: x.target.value })}
        />
      </label>
      <fieldset className={a.grupo}>
        <legend>¿Qué incluye?</legend>
        <ul className={a.incluye}>
          {s.incluye.map((x) => (
            <li key={x}>
              {x}
              <button
                type="button"
                aria-label={`Quitar ${x}`}
                onClick={() => cambiar({ incluye: s.incluye.filter((y) => y !== x) })}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        {sugeridos.length > 0 && (
          <div className={a.sugeridos}>
            {sugeridos.map((x) => (
              <button key={x} type="button" onClick={() => agregar(x)}>
                + {x}
              </button>
            ))}
          </div>
        )}
        <div className={a.agregarIncluye}>
          <TextField
            label="Agregar otra cosa"
            value={nuevo}
            maxLength={40}
            placeholder="Ej. Brincolín"
            onChange={(x) => setNuevo(x.target.value)}
            onKeyDown={(x) => {
              if (x.key === 'Enter') {
                x.preventDefault()
                agregar(nuevo)
              }
            }}
          />
          <button type="button" className={styles.botonContorno} onClick={() => agregar(nuevo)}>
            Agregar
          </button>
        </div>
      </fieldset>
    </section>
  )
}

// ============================================================ Permisos y documentos legales
const ESTADO_PERMISO: Record<string, string> = {
  en_revision: 'Subido',
  aprobado: 'Aprobado',
  correcciones: 'Requiere correcciones',
}

export function SeccionPermisos({
  negocio,
  servicio,
  s,
  cambiar,
  guardarRespuestas,
  alError,
  alCargar,
}: {
  negocio: string
  servicio: string
  s: ServicioEnEdicion
  cambiar: Cambiar
  /** Guarda respuestas y lugar en la base (cambian los requisitos) y devuelve cuando terminó. */
  guardarRespuestas: (
    cambio: Pick<ServicioEnEdicion, 'respuestas' | 'lugar' | 'direccion'>,
  ) => Promise<void>
  alError: (texto: string) => void
  alCargar?: (requisitos: Requisito[], preguntas: Pregunta[]) => void
}) {
  const { client } = useAuth()
  const [requisitos, setRequisitos] = useState<Requisito[]>()
  const [preguntas, setPreguntas] = useState<Pregunta[]>([])
  const [direcciones, setDirecciones] = useState<
    { lugar: string; direccion: Direccion; servicio: string }[]
  >([])
  const [faltaDir, setFaltaDir] = useState<string | null>(null)
  const [guardandoDir, setGuardandoDir] = useState(false)
  const [editando, setEditando] = useState<string>()

  useEffect(() => {
    let vigente = true
    Promise.all([
      requisitosDelServicio(client, servicio),
      preguntasDeCategoria(client, s.categoria),
      misDirecciones(client),
    ])
      .then(([r, p, d]) => {
        if (!vigente) return
        setRequisitos(r)
        setPreguntas(p)
        setDirecciones(d)
        alCargar?.(r, p)
      })
      .catch(() => vigente && alError('No pudimos cargar los permisos. Recarga la página.'))
    return () => {
      vigente = false
    }
    // Solo al abrir; después se recarga a mano al cambiar algo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, servicio])

  const recargar = async () => {
    const r = await requisitosDelServicio(client, servicio)
    setRequisitos(r)
    alCargar?.(r, preguntas)
  }

  async function responder(clave: string, valor: boolean) {
    const respuestas = { ...s.respuestas, [clave]: valor }
    cambiar({ respuestas })
    await guardarRespuestas({ respuestas, lugar: s.lugar, direccion: s.direccion })
    await recargar()
  }

  const cambiarDir = (cambio: Partial<Direccion>) => {
    setFaltaDir(null)
    cambiar({ direccion: { ...s.direccion, ...cambio } })
  }

  async function guardarDireccion(direccion: Direccion = s.direccion) {
    const falta = faltaEnDireccion(direccion)
    if (falta) return setFaltaDir(falta)
    const lugar = textoDireccion(direccion)
    setGuardandoDir(true)
    try {
      cambiar({ direccion, lugar })
      await guardarRespuestas({ respuestas: s.respuestas, lugar, direccion })
      await recargar()
    } catch {
      alError('No pudimos guardar la dirección. Inténtalo de nuevo.')
    } finally {
      setGuardandoDir(false)
    }
  }

  async function subido(r: Requisito, ruta: string, archivo: File) {
    try {
      await guardarPermiso(client, servicio, r.id, ruta, archivo)
      await recargar()
    } catch (err) {
      await client.storage.from('privado').remove([ruta])
      const m = (err as { message?: string }).message
      alError(m ? `${m}.` : 'No pudimos guardar el documento.')
    }
  }

  async function quitar(r: Requisito) {
    try {
      await quitarPermiso(client, servicio, r.id)
      await recargar()
    } catch {
      alError('No pudimos quitar el documento.')
    }
  }

  if (!requisitos) return <section data-indice="Permisos" className={e.tarjeta} aria-busy="true" />
  const porLugar = requisitos.some((r) => r.porLugar)
  const sinNada = requisitos.length === 0 && preguntas.length === 0

  return (
    <>
      {porLugar && (
        <section data-indice="Dirección" className={e.tarjeta}>
          <h2>
            ¿Dónde está este {nombreCategoria(s.categoria) === 'Salones' ? 'salón' : 'lugar'}?
          </h2>
          <p className={styles.atenuado}>
            La licencia y el visto bueno de Protección Civil son del lugar: si tienes otro salón en
            otra dirección, ese lleva los suyos.
          </p>
          {direcciones.filter((d) => d.lugar !== s.lugar).length > 0 && (
            <div className={a.reusar}>
              <span>Usar la dirección de otro de tus servicios:</span>
              {direcciones
                .filter((d) => d.lugar !== s.lugar)
                .map((d) => (
                  <button
                    key={d.lugar}
                    type="button"
                    className={a.chipDireccion}
                    onClick={() => void guardarDireccion(d.direccion)}
                  >
                    <strong>{d.servicio}</strong>
                    <small>
                      {d.direccion.calle} {d.direccion.numero}, {d.direccion.colonia}
                    </small>
                  </button>
                ))}
            </div>
          )}
          {s.lugar && faltaEnDireccion(s.direccion) && (
            <p className={a.antes}>
              Antes la escribiste así: <strong>{s.lugar}</strong>. Llénala por partes; los permisos
              que ya subiste se conservan.
            </p>
          )}
          <div className={a.direccion}>
            <div className={a.calle}>
              <TextField
                label="Calle"
                autoComplete="address-line1"
                value={s.direccion.calle}
                placeholder="Ej. Av. Insurgentes"
                onChange={(x) => cambiarDir({ calle: x.target.value })}
              />
            </div>
            <TextField
              label="Número exterior"
              value={s.direccion.numero}
              placeholder="Ej. 120"
              onChange={(x) => cambiarDir({ numero: x.target.value.slice(0, 10) })}
            />
            <TextField
              label="Interior (opcional)"
              value={s.direccion.interior}
              placeholder="Ej. Local 4"
              onChange={(x) => cambiarDir({ interior: x.target.value.slice(0, 20) })}
            />
            <TextField
              label="Colonia"
              value={s.direccion.colonia}
              placeholder="Ej. Centro"
              onChange={(x) => cambiarDir({ colonia: x.target.value })}
            />
            <TextField
              label="Código postal"
              inputMode="numeric"
              autoComplete="postal-code"
              value={s.direccion.cp}
              placeholder="Ej. 63000"
              onChange={(x) => cambiarDir({ cp: x.target.value.replace(/\D/g, '').slice(0, 5) })}
            />
            <TextField
              label="Municipio"
              autoComplete="address-level2"
              value={s.direccion.municipio}
              placeholder="Ej. Tepic"
              onChange={(x) => cambiarDir({ municipio: x.target.value })}
            />
            <label className={e.selector}>
              <span>Estado</span>
              <Select
                value={s.direccion.estado}
                placeholder="Elige el estado"
                options={ESTADOS.map((x) => ({ value: x.nombre, label: x.nombre }))}
                onChange={(estado) => cambiarDir({ estado })}
              />
            </label>
          </div>
          <div className={a.pieDireccion}>
            {faltaDir ? (
              <p className={a.notaError} role="alert">
                {faltaDir}
              </p>
            ) : !faltaEnDireccion(s.direccion) && s.lugar === textoDireccion(s.direccion) ? (
              <p className={styles.atenuado}>Guardada. El cliente la ve en la página del salón.</p>
            ) : (
              <p className={styles.atenuado}>El cliente la ve completa en la página del salón.</p>
            )}
            <button
              type="button"
              className={styles.botonContorno}
              disabled={guardandoDir}
              onClick={() => void guardarDireccion()}
            >
              {guardandoDir ? 'Guardando…' : 'Guardar dirección'}
            </button>
          </div>
        </section>
      )}

      <section data-indice="Permisos" className={e.tarjeta}>
        <h2>Permisos y documentos legales</h2>
        {sinNada ? (
          <p className={styles.atenuado}>
            {nombreCategoria(s.categoria)} no pide permisos: basta con los documentos de tu negocio.
            Se publica en cuanto lo envías.
          </p>
        ) : (
          <p className={styles.atenuado}>
            Sube cada documento en PDF, JPG, PNG o WebP (hasta 10 MB). Solo los ve nuestro equipo.
            Un permiso sirve para todos tus servicios a los que aplica.
          </p>
        )}

        {preguntas.map((p) => (
          <label key={p.clave} className={e.interruptor}>
            <span>
              <strong>{p.texto}</strong>
              <small>Si contestas que sí, te pedimos su permiso.</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={!!s.respuestas[p.clave]}
              onChange={(x) => void responder(p.clave, x.target.checked)}
            />
          </label>
        ))}

        {/* Los que agrega una respuesta (alcohol, pirotecnia…) son extra: van al final. */}
        {[...requisitos.filter((r) => !r.pregunta), ...requisitos.filter((r) => r.pregunta)].map(
          (r) => (
            <div key={r.id} className={a.requisito}>
              <div className={a.requisitoTexto}>
                <p>
                  <strong>{r.nombre}</strong>{' '}
                  <small>{r.obligatorio ? 'Obligatorio' : 'Opcional'}</small>
                </p>
                {r.emisor && <span>{r.emisor}</span>}
                {r.archivo && <span className={a.archivo}>{r.archivo}</span>}
                {r.titular && r.estado !== 'correcciones' && (
                  <span>
                    {[
                      r.folio && `Folio ${r.folio}`,
                      `a nombre de ${r.titular}`,
                      r.vence ? `vence el ${formatDate(r.vence)}` : 'no vence',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                )}
                {r.nota && <span className={a.notaError}>{r.nota}</span>}
              </div>
              <span className={a.estado} data-estado={r.estado ?? 'falta'}>
                {r.estado ? ESTADO_PERMISO[r.estado] : 'Falta'}
              </span>
              {(!r.ruta || r.estado === 'correcciones') &&
              (porLugar ? !!s.lugar || !r.porLugar : true) ? (
                <div className={a.subirPermiso}>
                  <CargaArchivos
                    cubeta="privado"
                    carpeta={carpetaPermisos(negocio)}
                    tipo="documento"
                    compacto
                    className={a.soltarPermiso}
                    vista={<p>Arrastra aquí el documento o elígelo desde tu equipo</p>}
                    textoBoton={r.ruta ? 'Subir de nuevo' : 'Subir'}
                    onSubido={(ruta, archivo) => void subido(r, ruta, archivo)}
                    accion={
                      <Escanear
                        que={{ servicio, requisito: r.id }}
                        titulo={r.nombre}
                        carpeta={carpetaPermisos(negocio)}
                        onSubido={(ruta, archivo) => subido(r, ruta, archivo)}
                        alTerminarEnTelefono={() => void recargar()}
                      />
                    }
                  />
                </div>
              ) : null}
              {r.permiso && r.estado === 'en_revision' && (!r.titular || editando === r.id) && (
                <div className={a.datosPermiso}>
                  <p>
                    {r.titular
                      ? 'Escríbelos como vienen en el documento.'
                      : 'Escribe lo que dice el documento para que lo revisemos más rápido.'}
                  </p>
                  <DatosPermiso
                    inicial={r}
                    minimo={todayIn()}
                    alGuardar={async (datos) => {
                      await capturarPermiso(client, r.permiso!, datos)
                      setEditando(undefined)
                      await recargar()
                    }}
                    alCancelar={r.titular ? () => setEditando(undefined) : undefined}
                  />
                </div>
              )}
              {r.ruta && (
                <div className={a.accionesPermiso}>
                  <VerDocumento
                    ruta={r.ruta}
                    titulo={r.nombre}
                    nombre={r.archivo}
                    className={a.enlace}
                  />
                  {r.titular && r.estado === 'en_revision' && editando !== r.id && (
                    <button type="button" className={a.enlace} onClick={() => setEditando(r.id)}>
                      Corregir datos
                    </button>
                  )}
                  {r.estado !== 'aprobado' && r.estado !== 'correcciones' && (
                    <button type="button" className={a.enlace} onClick={() => void quitar(r)}>
                      Quitar
                    </button>
                  )}
                </div>
              )}
            </div>
          ),
        )}
        {porLugar && !s.lugar && <p className={a.notaError}>Primero indica dónde está el lugar.</p>}
      </section>
    </>
  )
}

// ============================================================ Precios y anticipo
const pesos = (n: number) => formatMoney(n, { cents: false })
/** Último día para pagar el saldo de un evento del 20 de junio: `15 de junio` con 5 días. */
const limiteDeEjemplo = (dias: number) => formatDayMonth(new Date(Date.UTC(2027, 5, 20 - dias, 19)))
const soloNumeros = (texto: string) => texto.replace(/\D/g, '').slice(0, 9)
const conSigno = (monto: string) => (monto ? `$${Number(monto).toLocaleString('es-MX')}` : '')

/** Comisión de este negocio y tarifa de servicio al cliente; mientras llegan, las de CLAUDE.md. */
function useCuotas(): Cuotas {
  const { client } = useAuth()
  const [cuotas, setCuotas] = useState(CUOTAS_INICIALES)
  useEffect(() => {
    leerCuotas(client).then(setCuotas, () => undefined)
  }, [client])
  return cuotas
}

/** Los demás servicios del negocio (para armar paquetes). */
function useOtrosServicios(servicio?: string): Servicio[] {
  const { client } = useAuth()
  const [otros, setOtros] = useState<Servicio[]>([])
  useEffect(() => {
    leerCatalogo(client).then(
      (todos) => setOtros(todos.filter((x) => x.id !== servicio)),
      () => undefined,
    )
  }, [client, servicio])
  return otros
}

/** Precio normal de un servicio ya guardado. */
const precioDe = (x: Servicio) => precioBase(x.tarifas)

function SeccionPaquetes({
  s,
  cambiar,
  servicio,
}: {
  s: ServicioEnEdicion
  cambiar: Cambiar
  servicio?: string
}) {
  const otros = useOtrosServicios(servicio)
  const [menu, setMenu] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const base = precioBase(tarifasDe(s))
  const elegidos = s.paquetes
    .map((p) => ({ ...p, otro: otros.find((x) => x.id === p.servicio) }))
    .filter((p) => p.otro)
  const disponibles = otros.filter((x) => !s.paquetes.some((p) => p.servicio === x.id))

  // El menú se cierra con un clic fuera o con Escape.
  useEffect(() => {
    if (!menu) return
    const fuera = (e: PointerEvent) => !caja.current?.contains(e.target as Node) && setMenu(false)
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [menu])

  const agregar = (id: string) => {
    cambiar({ paquetes: [...s.paquetes, { servicio: id, descuento: '10' }] })
    setMenu(false)
  }
  const quitar = (id: string) => cambiar({ paquetes: s.paquetes.filter((p) => p.servicio !== id) })
  const descuento = (id: string, valor: string) =>
    cambiar({
      paquetes: s.paquetes.map((p) =>
        p.servicio === id ? { ...p, descuento: valor.replace(/\D/g, '').slice(0, 2) } : p,
      ),
    })
  const detalle = (x: Servicio) =>
    [
      nombreCategoria(x.categoria),
      precioDe(x) ? `${pesos(precioDe(x))} por ${porUnidad(x.unidad ?? 'fijo')}` : '',
      x.estado !== 'publicado' ? 'aún no publicado' : '',
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    // Con el menú abierto, la tarjeta va encima de la siguiente (cada tarjeta es su propia capa).
    <section
      data-indice="Paquetes"
      className={e.tarjeta}
      style={menu ? { position: 'relative', zIndex: 5 } : undefined}
    >
      <h2>Paquetes con tus otros servicios</h2>
      <p className={styles.atenuado}>
        Si el cliente aparta este servicio junto con otro tuyo para el mismo evento, le das un
        descuento sobre la suma de los dos. Se lo sugerimos al ver tu servicio.
      </p>

      {elegidos.length > 0 && (
        <ul className={e.paquetes}>
          {elegidos.map(({ servicio: id, descuento: d, otro }) => {
            const suyo = precioDe(otro!)
            const suma = base + suyo
            const pct = Number(d) || 0
            const ahorro = Math.round((suma * pct) / 100)
            return (
              <li key={id}>
                <div className={e.paqueteCabeza}>
                  <span>
                    <strong>{otro!.nombre}</strong>
                    <small>{detalle(otro!)}</small>
                  </span>
                  <button type="button" className={e.quitarPaquete} onClick={() => quitar(id)}>
                    Quitar
                  </button>
                </div>
                <div className={e.paqueteDetalle}>
                  <TextField
                    label="Descuento"
                    inputMode="numeric"
                    value={d}
                    trailing={<span className={e.sufijo}>%</span>}
                    onChange={(v) => descuento(id, v.target.value)}
                    error={pct >= 1 && pct <= 30 ? undefined : 'De 1 % a 30 %'}
                  />
                  {base > 0 && suyo > 0 && pct > 0 && (
                    <p className={e.paqueteCuenta}>
                      Juntos suman {pesos(suma)}. Con {pct} % el cliente paga{' '}
                      <strong>{pesos(suma - ahorro)}</strong> y ahorra{' '}
                      <strong>{pesos(ahorro)}</strong>. El descuento sale de lo que recibes tú.
                    </p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className={e.agregarPaquete} ref={caja}>
        <button
          type="button"
          className={styles.botonContorno}
          aria-expanded={menu}
          aria-haspopup="menu"
          onClick={() => setMenu((m) => !m)}
        >
          + Agregar un servicio al paquete
        </button>
        {menu && (
          <div className={e.menuPaquete} role="menu" aria-label="Tus servicios">
            {disponibles.length > 0 ? (
              disponibles.map((x) => (
                <button key={x.id} type="button" role="menuitem" onClick={() => agregar(x.id)}>
                  <strong>{x.nombre}</strong>
                  <small>{detalle(x)}</small>
                </button>
              ))
            ) : (
              <div className={e.menuVacio}>
                <p>
                  {otros.length === 0
                    ? 'Aún no tienes otros servicios dados de alta (por ejemplo, mobiliario o un banquete).'
                    : 'Ya agregaste todos tus servicios.'}
                </p>
                <Link to="/proveedor/servicios/nuevo">Dar de alta otro servicio</Link>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

/** RF-063 · Cargos extra con precio fijo: el cliente los agrega al apartar. */
function SeccionExtras({
  extras,
  cambiar,
  cuotas,
}: {
  extras: ExtraEnEdicion[]
  cambiar: Cambiar
  cuotas: Cuotas
}) {
  const poner = (clave: string, cambio: Partial<ExtraEnEdicion>) =>
    cambiar({ extras: extras.map((x) => (x.clave === clave ? { ...x, ...cambio } : x)) })
  return (
    <section data-indice="Cargos extra" className={e.tarjeta}>
      <h2>Cargos extra</h2>
      <p className={styles.atenuado}>
        Cosas con precio fijo que el cliente puede agregar al apartar, como una hora extra, un
        mesero o una mesa de dulces. Se suman al total y al anticipo. Lo que haces a la medida
        acuérdalo por el chat.
      </p>
      {extras.length > 0 && (
        <ul className={e.paquetes} aria-label="Tus cargos extra">
          {extras.map((x, i) => {
            const falta = faltaEnExtra(x, extras)
            return (
              <li key={x.clave} data-falta={falta ? true : undefined}>
                <div className={e.excepcionTitulo}>
                  <TextField
                    label={`Nombre del cargo ${i + 1}`}
                    required
                    value={x.nombre}
                    maxLength={60}
                    placeholder="Ej. Hora extra"
                    onChange={(v) => poner(x.clave, { nombre: v.target.value })}
                  />
                  <button
                    type="button"
                    className={e.quitar}
                    aria-label={`Quitar ${x.nombre.trim() || `cargo ${i + 1}`}`}
                    onClick={() => cambiar({ extras: extras.filter((y) => y.clave !== x.clave) })}
                  >
                    ×
                  </button>
                </div>
                <div className={e.dosCampos}>
                  <TextField
                    label="Precio de cada uno"
                    inputMode="numeric"
                    value={conSigno(x.precio)}
                    placeholder="Escríbelo"
                    onChange={(v) => poner(x.clave, { precio: soloNumeros(v.target.value) })}
                  />
                  <TextField
                    label="Máximo por reserva"
                    inputMode="numeric"
                    value={x.maximo}
                    onChange={(v) =>
                      poner(x.clave, { maximo: v.target.value.replace(/\D/g, '').slice(0, 2) })
                    }
                  />
                </div>
                <TeQueda monto={x.precio} cuotas={cuotas} />
                {falta && <p className={e.falta}>{falta}</p>}
              </li>
            )
          })}
        </ul>
      )}
      {extras.some((x) => /\bhoras?\b/i.test(x.nombre)) && (
        <p className={styles.atenuado}>
          Una hora extra no alarga el horario apartado en tu calendario. Deja ese tiempo libre entre
          un horario y otro.
        </p>
      )}
      {extras.length < EXTRAS_MAX && (
        <button
          type="button"
          className={`${styles.botonContorno} ${e.agregarTarifa}`}
          onClick={() => cambiar({ extras: [...extras, nuevoExtra()] })}
        >
          + Agregar cargo extra
        </button>
      )}
    </section>
  )
}

/** "Te quedan $4,650 (comisión de 7 %)" debajo de cada precio. */
function TeQueda({ monto, cuotas, porHora }: { monto: string; cuotas: Cuotas; porHora?: boolean }) {
  const n = Number(monto)
  if (!(n > 0)) return null
  return (
    <p className={e.teQueda}>
      Te quedan <strong>{pesos(teQueda(n, cuotas.comision))}</strong>
      {porHora && ' por hora'} después de la comisión de {porciento(cuotas.comision)}
    </p>
  )
}

/** Con más excepciones que estas, se muestran plegadas para que la página no se haga eterna. */
const POCAS = 3

function FilaExcepcion({
  x,
  tarifa,
  plegable,
  numero,
  cuotas,
  cambiar,
  quitar,
}: {
  x: Excepcion
  tarifa: Tarifa
  /** Hay muchas: las que ya están completas empiezan plegadas. */
  plegable: boolean
  numero: number
  cuotas: Cuotas
  cambiar: (cambio: Partial<Excepcion>) => void
  quitar: () => void
}) {
  const falta = faltaEnExcepcion(x)
  const [abierta, setAbierta] = useState(!plegable || Boolean(falta))
  if (plegable && !abierta && !falta)
    return (
      <div className={e.excepcionPlegada}>
        <span className={e.excepcionCuando}>
          <strong>{x.nombre.trim()}</strong>
          <small>{cuandoTarifa(tarifa)}</small>
        </span>
        <span className={e.excepcionMontos}>
          <strong>{pesos(tarifa.monto)}</strong>
          <small>te quedan {pesos(teQueda(tarifa.monto, cuotas.comision))}</small>
        </span>
        <button
          type="button"
          className={styles.botonContorno}
          aria-label={`Editar ${x.nombre.trim() || `excepción ${numero}`}`}
          onClick={() => setAbierta(true)}
        >
          Editar
        </button>
      </div>
    )
  // "Días" se adapta a las fechas; si no queda nada más que "Cualquier día", se quita.
  const opcionesDias = diasDisponibles(x.desde, x.hasta)
  const sinDias = opcionesDias.length === 1
  const cambiarFechas = (cambio: Partial<Excepcion>) =>
    cambiar({ ...cambio, dias: ajustarDias({ ...x, ...cambio }).dias })
  return (
    <div className={e.excepcion} data-falta={falta ? true : undefined}>
      <div className={e.excepcionTitulo}>
        <TextField
          label={`Nombre de la excepción ${numero}`}
          required
          value={x.nombre}
          maxLength={40}
          placeholder="Ej. Semana Santa, 14 de febrero, fines de semana"
          onChange={(v) => cambiar({ nombre: v.target.value })}
        />
        <button type="button" className={e.quitar} aria-label="Quitar excepción" onClick={quitar}>
          ×
        </button>
      </div>
      <div className={e.excepcionFechas} data-un-dia={sinDias || undefined}>
        <TextField
          label="Del"
          type="date"
          value={x.desde}
          onChange={(v) => {
            const desde = v.target.value
            // Un solo día: la fecha final sigue a la inicial hasta que se cambie.
            const hasta = !x.hasta || x.hasta === x.desde || x.hasta < desde ? desde : x.hasta
            cambiarFechas({ desde, hasta })
          }}
        />
        <TextField
          label="Al"
          type="date"
          value={x.hasta}
          min={x.desde || undefined}
          onChange={(v) => cambiarFechas({ hasta: v.target.value })}
        />
        {!sinDias && (
          <label className={e.selector}>
            <span>Días</span>
            <Select
              value={x.dias}
              options={opcionesDias.map((d) => ({ value: d.id, label: d.texto }))}
              onChange={(dias) => cambiar({ dias })}
            />
          </label>
        )}
      </div>
      {x.desde && (
        <label className={e.casilla}>
          <input
            type="checkbox"
            checked={x.cadaAnio}
            onChange={(v) => cambiar({ cadaAnio: v.target.checked })}
          />
          <span>
            <strong>Se repite cada año</strong>
            <small>
              Para el 14 de febrero o diciembre. Semana Santa cambia de fecha: déjala apagada.
            </small>
          </span>
        </label>
      )}
      <div className={e.excepcionPrecio}>
        <TextField
          label="Precio"
          inputMode="numeric"
          value={conSigno(x.monto)}
          placeholder="Escríbelo"
          onChange={(v) => cambiar({ monto: soloNumeros(v.target.value) })}
        />
        <TeQueda monto={x.monto} cuotas={cuotas} />
      </div>
      {falta && <p className={e.falta}>{falta}</p>}
      {plegable && !falta && (
        <button
          type="button"
          className={`${styles.botonContorno} ${e.agregarTarifa}`}
          onClick={() => setAbierta(false)}
        >
          Listo
        </button>
      )}
    </div>
  )
}

export function SeccionPrecios({
  s,
  cambiar,
  servicio,
  negocio,
  alEditarHorario,
}: {
  s: ServicioEnEdicion
  cambiar: Cambiar
  negocio: string
  /** Avisa si hay un horario abierto sin guardar. */
  alEditarHorario?: (abierto: boolean) => void
  /** Para armar paquetes con los demás servicios del negocio. */
  servicio?: string
}) {
  /** Mientras se escribe en pesos, ese texto manda; al salir, se vuelve a calcular del porcentaje. */
  const [montoEscrito, setMontoEscrito] = useState<string | null>(null)
  const cuotas = useCuotas()
  const horas = campoHoras(s)
  const tarifas = tarifasDe(s)
  const porHora = s.unidad === 'hora'
  // El anticipo se calcula sobre el evento completo: por hora, el precio por sus horas.
  const veces = vecesPorEvento(s)
  const base = precioBase(tarifas) * veces
  // Al cambiar cómo cobra, la tarjeta se acomoda poco a poco y lo de abajo no brinca.
  const tarjeta = useRef<HTMLElement>(null)
  const altoAntes = useRef<number>(undefined)
  useLayoutEffect(() => {
    const c = tarjeta.current
    const desde = altoAntes.current
    altoAntes.current = undefined
    if (!c?.animate || desde === undefined || desde === c.offsetHeight) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    c.animate(
      [
        { height: `${desde}px`, overflow: 'clip' },
        { height: `${c.offsetHeight}px`, overflow: 'clip' },
      ],
      { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    )
  }, [s.unidad])
  const pctNum = Number(s.pct)
  const revision = revisarAnticipo(pctNum, base)
  const montoMostrado = montoEscrito ?? (base ? String(montoDesdePct(pctNum, base)) : '')
  const cambiarExcepcion = (clave: string, cambio: Partial<Excepcion>) =>
    cambiar({
      excepciones: s.excepciones.map((x) => (x.clave === clave ? { ...x, ...cambio } : x)),
    })

  return (
    <>
      <section ref={tarjeta} data-indice="Tarifas y horarios" className={e.tarjeta}>
        <h2>Tarifas y horarios</h2>
        <p className={styles.atenuado}>
          Tu precio normal aplica cualquier día. Si en ciertas fechas o días cobras distinto,
          agrégalas como excepciones.
        </p>
        <div className={e.fila}>
          <label className={e.selector}>
            <span>Cobras</span>
            <Select
              value={s.unidad}
              options={UNIDADES.map((x) => ({ value: x.id, label: x.texto }))}
              onChange={(unidad: Unidad) => {
                altoAntes.current = tarjeta.current?.offsetHeight
                cambiar({ unidad })
              }}
            />
          </label>
          {horas && (
            <TextField
              label={horas}
              inputMode="decimal"
              value={s.duracion}
              trailing={<span className={e.sufijo}>horas</span>}
              onChange={(x) =>
                cambiar({ duracion: x.target.value.replace(/[^\d.]/g, '').slice(0, 4) })
              }
            />
          )}
        </div>
        <div className={e.normal} data-falta={Number(s.normal) > 0 ? undefined : true}>
          <TextField
            label={`Precio normal · por ${porUnidad(s.unidad)}`}
            inputMode="numeric"
            value={conSigno(s.normal)}
            placeholder="Escríbelo"
            onChange={(x) => cambiar({ normal: soloNumeros(x.target.value) })}
          />
          <TeQueda monto={s.normal} cuotas={cuotas} porHora={porHora} />
        </div>

        {porHora && <HorasDeInicio s={s} cambiar={cambiar} />}
        {/* Por hora no se usan los horarios fijos; se esconden sin perder lo que ya cargaron. */}
        {s.tipo === 'principal' && (
          <div hidden={porHora}>
            <SeccionHorarios
              negocio={negocio}
              salon={s.categoria === 'salones'}
              unidad={s.unidad}
              alEditar={porHora ? undefined : alEditarHorario}
            />
          </div>
        )}

        <div className={e.excepciones}>
          <h3>Excepciones</h3>
          <p className={styles.atenuado}>
            Fechas o días con otro precio: Semana Santa, el 14 de febrero, diciembre o los fines de
            semana. Si dos se juntan, se cobra la más específica (la de menos días).
          </p>
          {s.excepciones.map((x, i) => (
            <FilaExcepcion
              key={x.clave}
              x={x}
              tarifa={tarifas[i + 1]}
              plegable={s.excepciones.length > POCAS}
              numero={i + 1}
              cuotas={cuotas}
              cambiar={(cambio) => cambiarExcepcion(x.clave, cambio)}
              quitar={() =>
                cambiar({ excepciones: s.excepciones.filter((y) => y.clave !== x.clave) })
              }
            />
          ))}
          <button
            type="button"
            className={`${styles.botonContorno} ${e.agregarTarifa}`}
            onClick={() => cambiar({ excepciones: [...s.excepciones, nuevaExcepcion()] })}
          >
            + Agregar excepción
          </button>
        </div>
      </section>

      {s.extras && <SeccionExtras extras={s.extras} cambiar={cambiar} cuotas={cuotas} />}

      {!porHora && <SeccionPaquetes s={s} cambiar={cambiar} servicio={servicio} />}

      <section data-indice="Anticipo" className={e.tarjeta}>
        <h2>Anticipo para apartar</h2>
        <p className={styles.atenuado}>
          Tú decides cuánto pides para apartar: entre 20 % y 50 % del precio, con mínimo de $500.
          Escríbelo en porcentaje o en pesos; el otro se calcula solo.
        </p>
        <div className={e.enlazados}>
          <TextField
            label="Porcentaje"
            inputMode="decimal"
            value={s.pct}
            trailing={<span className={e.sufijo}>%</span>}
            onChange={(x) => {
              setMontoEscrito(null)
              cambiar({ pct: x.target.value.replace(/[^\d.]/g, '').slice(0, 5) })
            }}
          />
          <span className={e.enlace} aria-hidden="true">
            ⇄
          </span>
          <TextField
            label="Monto en pesos"
            inputMode="numeric"
            value={montoMostrado ? `$${Number(montoMostrado).toLocaleString('es-MX')}` : ''}
            placeholder={base ? '' : 'Pon un precio primero'}
            disabled={!base}
            trailing={<span className={e.sufijo}>MXN</span>}
            onChange={(x) => {
              const limpio = x.target.value.replace(/[^\d]/g, '').slice(0, 9)
              setMontoEscrito(limpio)
              if (base && limpio) cambiar({ pct: String(pctDesdeMonto(Number(limpio), base)) })
            }}
            onBlur={() => setMontoEscrito(null)}
          />
        </div>
        <div
          className={e.calculo}
          data-error={revision.ok ? undefined : true}
          data-falta={revision.ok ? undefined : true}
        >
          <p className={e.regla} role={revision.ok ? undefined : 'alert'}>
            {base || !revision.ok
              ? revision.mensaje
              : 'Escribe el precio normal para calcular el anticipo en pesos.'}
          </p>
          {base > 0 && (
            <>
              <p className={styles.atenuado}>
                Pesos calculados sobre {veces !== 1 ? `${textoHoras(s)} al` : 'el'} precio normal (
                {pesos(base)}). En cada tarifa el cliente pagará:
              </p>
              <ul>
                {tarifas
                  .filter((t) => t.monto > 0)
                  .map((t, i) => (
                    <li key={i}>
                      <span>
                        {nombreTarifa(t)}
                        <small> de {formatMoney(t.monto * veces, { cents: false })}</small>
                      </span>
                      <strong>
                        {formatMoney(anticipo(t.monto * veces, pctNum || 0), { cents: false })}
                      </strong>
                    </li>
                  ))}
              </ul>
            </>
          )}
        </div>
        <label className={e.interruptor}>
          <span>
            <strong>Exigir el anticipo para apartar</strong>
            <small>
              <b>Encendido:</b> la fecha se aparta al pagar.
              <br />
              <b>Apagado:</b> el cliente aparta sin pagar y tiene 24 horas para pagar el anticipo.
            </small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={s.exige}
            onChange={(x) => cambiar({ exige: x.target.checked })}
          />
        </label>
        <div className={e.conAyuda}>
          <TextField
            label="El saldo se paga hasta"
            inputMode="numeric"
            value={s.saldoDias}
            trailing={<span className={e.sufijo}>días antes del evento</span>}
            error={saldoValido(s.saldoDias) ? undefined : 'De 1 a 30 días'}
            onChange={(x) =>
              cambiar({ saldoDias: x.target.value.replace(/[^\d]/g, '').slice(0, 2) })
            }
          />
          <p className={styles.atenuado}>
            El saldo es lo que falta por pagar después del anticipo.{' '}
            {saldoValido(s.saldoDias) && (
              <>
                Por ejemplo, si el evento es el 20 de junio, el cliente lo paga a más tardar el{' '}
                <strong>{limiteDeEjemplo(Number(s.saldoDias))}</strong>.{' '}
              </>
            )}
            Si el cliente no lo paga a tiempo, la reserva se cancela.
          </p>
        </div>
        <div className={e.reembolso}>
          <strong>Si el cliente cancela</strong>
          <span>
            En los 7 días siguientes a pagar, y antes de que empiece el evento, se le devuelve todo
            lo que pagó. Si la fecha está tan cerca que ya pasó tu plazo del saldo, paga el total al
            apartar.
          </span>
        </div>
      </section>

      {!porHora && <SeccionVariosDias s={s} cambiar={cambiar} />}
    </>
  )
}

/** El tope que acepta la base. */
const MAXIMO_AL_DIA = 50

/** Suma minutos a una hora HH:MM (puede pasar de medianoche). */
const masMinutos = (hora: string, minutos: number) => {
  const [h, m] = hora.split(':').map(Number)
  const total = (h * 60 + m + minutos) % (24 * 60)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/** RF-067 · Quien cobra por hora dice entre qué horas se puede empezar; el cliente elige la suya. */
function HorasDeInicio({
  s,
  cambiar,
}: {
  s: ServicioEnEdicion
  cambiar: (c: Partial<ServicioEnEdicion>) => void
}) {
  const falta = faltaPorHoras(s)
  const horas = Number(s.duracion)
  const ve = horasQueVe(s)
  // La primera hora de la lista que cabe después de ese evento y su tiempo libre.
  const siguiente = ve.find(
    (h) => aMinutos(h) >= aMinutos(s.horaDesde) + horas * 60 + Number(s.entreEventos),
  )
  return (
    <div className={e.excepciones}>
      <h3>¿A qué hora puede empezar el evento?</h3>
      <p className={styles.atenuado}>
        Tú pones qué horas de inicio ofreces y el cliente elige una. La hora en que termina se
        calcula sola.
      </p>
      <div className={e.dosCampos}>
        <Reloj
          label="Lo más temprano"
          value={aMinutos(s.horaDesde)}
          onChange={(m) => cambiar({ horaDesde: aHora(m) })}
        />
        <Reloj
          label="Lo más tarde"
          value={aMinutos(s.horaHasta)}
          onChange={(m) => cambiar({ horaHasta: aHora(m) })}
        />
      </div>
      <Reloj
        tipo="duracion"
        label="Ofrecer una hora de inicio cada"
        value={Number(s.cadaCuanto) || 0}
        error={cadaValido(s.cadaCuanto) ? undefined : 'Elige de 5 minutos a 12 horas'}
        onChange={(m) => cambiar({ cadaCuanto: String(m) })}
      />
      <p className={styles.atenuado}>
        El cliente verá:{' '}
        <strong>
          {ve.length > 5
            ? `${ve.slice(0, 3).join(', ')}… hasta ${ve.at(-1)}`
            : ve.join(', ') || '—'}
        </strong>
      </p>
      <Reloj
        tipo="duracion"
        cero="Nada, uno tras otro"
        label="Tiempo libre entre un evento y otro"
        value={Number(s.entreEventos) || 0}
        onChange={(m) => cambiar({ entreEventos: String(m) })}
      />
      <p className={styles.atenuado} role={falta && horas > 0 ? 'alert' : undefined}>
        {falta ?? (
          <>
            Por ejemplo, si apartan a las {s.horaDesde}, el evento termina a las{' '}
            <strong>{masMinutos(s.horaDesde, horas * 60)}</strong>
            {s.maximoAlDia !== 1 &&
              (siguiente
                ? ` y el siguiente puede empezar desde las ${siguiente}`
                : ' y ese día ya no se ofrece otra hora')}
            .
          </>
        )}
      </p>
      <div className={e.maximo} role="group" aria-label="Eventos al día">
        <span>
          <strong>¿Cuántos eventos aceptas al día?</strong>
          <small>Al llegar a ese número, ese día ya no se ofrecen más horas.</small>
        </span>
        <span className={e.cantidad}>
          <button
            type="button"
            aria-label="Menos eventos al día"
            disabled={s.maximoAlDia === 0}
            onClick={() => cambiar({ maximoAlDia: s.maximoAlDia - 1 })}
          >
            −
          </button>
          <output aria-live="polite">
            <span key={s.maximoAlDia}>{s.maximoAlDia || 'Sin límite'}</span>
          </output>
          <button
            type="button"
            aria-label="Más eventos al día"
            disabled={s.maximoAlDia === MAXIMO_AL_DIA}
            onClick={() => cambiar({ maximoAlDia: s.maximoAlDia + 1 })}
          >
            +
          </button>
        </span>
      </div>
    </div>
  )
}

/** RF-126 · Si se renta varios días seguidos (expos, ferias, bodas de fin de semana). */
function SeccionVariosDias({
  s,
  cambiar,
}: {
  s: ServicioEnEdicion
  cambiar: (c: Partial<ServicioEnEdicion>) => void
}) {
  const errores = erroresVariosDias(s)
  const numero = (texto: string) => texto.replace(/\D/g, '').slice(0, 2)
  const base = precioBase(tarifasDe(s))
  const desde = Number(s.descuentoDesde)
  const conDescuento = !Object.keys(errores).length && s.descuentoDias !== ''
  return (
    <section data-indice="Varios días" className={e.tarjeta}>
      <h2>Rentar varios días seguidos</h2>
      <label className={e.interruptor}>
        <span>
          <strong>Permitir varios días seguidos</strong>
          <small>
            Para expos, ferias o bodas de fin de semana. Es una sola renta: un anticipo, un saldo y
            se cancela o cambia de fecha completa. Queda apartado todo ese tiempo, también las
            noches.
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={s.variosDias}
          onChange={(x) =>
            cambiar({
              variosDias: x.target.checked,
              diasMax: s.diasMax || (x.target.checked ? '3' : ''),
            })
          }
        />
      </label>
      {s.variosDias && (
        <>
          <TextField
            label="Hasta cuántos días seguidos"
            inputMode="numeric"
            value={s.diasMax}
            trailing={<span className={e.sufijo}>días</span>}
            error={errores.max}
            onChange={(x) => cambiar({ diasMax: numero(x.target.value) })}
          />
          <div>
            <h3 className={e.subtitulo}>Descuento por rentar más días (opcional)</h3>
            <p className={styles.atenuado}>
              Sirve para animar al cliente a quedarse más días. Tú dices cuántos días tiene que
              rentar para ganárselo; si renta menos, paga el precio normal. Déjalo vacío si no das
              descuento.
            </p>
          </div>
          <div className={e.dosCampos}>
            <TextField
              label="Si renta por lo menos"
              inputMode="numeric"
              value={s.descuentoDesde}
              placeholder="Por ejemplo, 3"
              trailing={<span className={e.sufijo}>días</span>}
              // Un campo vacío no se marca: quizá apenas va a llenarlo.
              error={s.descuentoDesde ? errores.desde : undefined}
              onChange={(x) => cambiar({ descuentoDesde: numero(x.target.value) })}
            />
            <TextField
              label="Le descuentas del total"
              inputMode="numeric"
              value={s.descuentoDias}
              placeholder="Por ejemplo, 10"
              trailing={<span className={e.sufijo}>%</span>}
              error={s.descuentoDias ? errores.descuento : undefined}
              onChange={(x) => cambiar({ descuentoDias: numero(x.target.value) })}
            />
          </div>
          <p className={styles.atenuado}>
            El cliente paga la suma de los días, cada uno con su tarifa.{' '}
            {conDescuento && (
              <>
                {desde > 2 && (
                  <>
                    {desde === 3 ? 'Si renta 2 días' : `Si renta de 2 a ${desde - 1} días`}, paga el
                    precio normal.{' '}
                  </>
                )}
                Si renta {desde} días o más, le descuentas {s.descuentoDias} % de todos sus días.{' '}
                {base > 0 && s.unidad === 'fijo' && (
                  <>
                    Por ejemplo, {desde} días cuestan {pesos(base * desde)} y con el descuento paga{' '}
                    <strong>{pesos((base * desde * (100 - Number(s.descuentoDias))) / 100)}</strong>
                    .
                  </>
                )}
              </>
            )}
          </p>
        </>
      )}
    </section>
  )
}

// ============================================================ Vista del cliente y lo que recibes
export function VistaCliente({
  s,
  fotos,
  conPrecio,
  servicio,
}: {
  s: ServicioEnEdicion
  fotos: Foto[]
  servicio?: string
  /** El precio y el anticipo se muestran hasta el paso 5. */
  conPrecio: boolean
}) {
  const cuotas = useCuotas()
  const otros = useOtrosServicios(servicio)
  const base = precioBase(tarifasDe(s))
  const veces = vecesPorEvento(s)
  const paquetes = (s.unidad === 'hora' ? [] : s.paquetes)
    .map((p) => ({ ...p, otro: otros.find((x) => x.id === p.servicio) }))
    .filter((p) => p.otro && Number(p.descuento) > 0)
  const detalle = [
    nombreCategoria(s.categoria),
    s.capacidad && `hasta ${s.capacidad} personas`,
    textoHoras(s),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <section className={`${e.tarjeta} ${e.vista}`}>
      {fotos[0] ? (
        <img src={fotoChica(fotos[0].url)} alt="" />
      ) : (
        <div className={e.vistaSinFoto}>Tus fotos aparecerán aquí</div>
      )}
      <div>
        <small className={e.sobretitulo}>LO QUE VERÁ EL CLIENTE</small>
        <h3>{s.nombre.trim() || 'Tu servicio'}</h3>
        <p className={styles.atenuado}>{detalle}</p>
        {conPrecio && base > 0 ? (
          <>
            <p className={e.vistaPrecio}>
              <strong>{pesos(pagaCliente(base, cuotas))}</strong> por {porUnidad(s.unidad)}
            </p>
            {veces !== 1 && (
              <p className={styles.atenuado}>
                {textoHoras(s)}: {pesos(pagaCliente(base * veces, cuotas))} en total
              </p>
            )}
            <p className={e.aparta}>
              Aparta hoy con{' '}
              <strong>
                {formatMoney(anticipo(base * veces, Number(s.pct) || 0), { cents: false })}
              </strong>
            </p>
            {paquetes.map((p) => (
              <p key={p.servicio} className={e.vistaPaquete}>
                Apártalo junto con <strong>{p.otro!.nombre}</strong> y ahorra {p.descuento} %
              </p>
            ))}
          </>
        ) : (
          <p className={a.pendiente}>
            {conPrecio
              ? 'Escribe el precio para ver cómo lo verá el cliente.'
              : 'El precio y el anticipo los defines en el paso 5.'}
          </p>
        )}
      </div>
    </section>
  )
}

export function LoQueRecibes({ s }: { s: ServicioEnEdicion }) {
  const cuotas = useCuotas()
  const tarifas = tarifasDe(s)
  const veces = vecesPorEvento(s)
  const base = precioBase(tarifas) * veces
  const excepciones = tarifas.filter((t) => !esNormal(t) && t.monto > 0)
  const [todas, setTodas] = useState(false)
  return (
    <section className={e.tarjeta}>
      <small className={e.sobretitulo}>LO QUE RECIBIRÁS</small>
      {!base ? (
        <p className={styles.atenuado}>
          Escribe el precio normal para ver cuánto recibes por cada {porUnidad(s.unidad)}.
        </p>
      ) : (
        <>
          <dl className={e.recibes}>
            <div>
              <dt>{veces !== 1 ? `${textoHoras(s)} × ${pesos(base / veces)}` : 'Precio normal'}</dt>
              <dd>{pesos(base)}</dd>
            </div>
            <div>
              <dt>Comisión ORGANICE ({porciento(cuotas.comision)})</dt>
              <dd>menos {pesos(comision(base, cuotas.comision))}</dd>
            </div>
            <div className={e.total}>
              <dt>{s.unidad === 'hora' && veces === 1 ? 'Tú recibes por hora' : 'Tú recibes'}</dt>
              <dd>{pesos(teQueda(base, cuotas.comision))}</dd>
            </div>
          </dl>
          {excepciones.length > 0 && (
            <div className={e.recibesExcepciones}>
              <small className={e.sobretitulo}>EN TUS EXCEPCIONES</small>
              <ul>
                {(todas ? excepciones : excepciones.slice(0, POCAS)).map((t, i) => (
                  <li key={i}>
                    <span className={e.excepcionCuando}>
                      <strong>{t.temporada ?? nombreTarifa(t)}</strong>
                      <small>{cuandoTarifa(t)}</small>
                    </span>
                    <span className={e.excepcionMontos}>
                      <strong>{pesos(teQueda(t.monto * veces, cuotas.comision))}</strong>
                      <small>de {pesos(t.monto * veces)}</small>
                    </span>
                  </li>
                ))}
              </ul>
              {excepciones.length > POCAS && (
                <button
                  type="button"
                  className={e.verTodas}
                  aria-expanded={todas}
                  onClick={() => setTodas((v) => !v)}
                >
                  {todas ? 'Ver menos' : `Ver las ${excepciones.length}`}
                </button>
              )}
            </div>
          )}
        </>
      )}
      <small className={styles.atenuado}>
        Se deposita 24 a 48 horas después del evento. La cuota de la pasarela de pago se define al
        elegirla.
      </small>
    </section>
  )
}
