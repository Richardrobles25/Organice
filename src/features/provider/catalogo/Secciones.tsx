import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { CargaArchivos, VisorFotos } from '@/features/media'
import { TextField } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import {
  agregarFoto,
  carpetaPermisos,
  fotosDelServicio,
  guardarPermiso,
  hacerPrincipal,
  misLugares,
  preguntasDeCategoria,
  quitarFoto,
  quitarPermiso,
  requisitosDelServicio,
  leerCuotas,
  type Foto,
  type Pregunta,
  type Requisito,
} from './api'
import {
  anticipo,
  comision,
  CUOTAS_INICIALES,
  DIAS,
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
  type TipoServicio,
  type Unidad,
} from './catalogo'
import {
  INCLUYE_SUGERIDO,
  MAX_FOTOS,
  MIN_FOTOS,
  faltaEnExcepcion,
  nombreCategoria,
  nuevaExcepcion,
  tarifasDe,
  type Excepcion,
  type ServicioEnEdicion,
  CAMPO_HORAS,
  textoHoras,
} from './servicio'
import styles from './Catalogo.module.css'
import e from './EditarServicio.module.css'
import a from './Asistente.module.css'

// Bloque B1 · RF-057, RF-062 y RF-063: las partes de un servicio. Las usan el asistente de 6 pasos
// y la página de edición (Figma · D04 · fila D).

type Cambiar = (cambio: Partial<ServicioEnEdicion>) => void

// ============================================================ Datos
export function SeccionDatos({ s, cambiar }: { s: ServicioEnEdicion; cambiar: Cambiar }) {
  const [nuevo, setNuevo] = useState('')
  const sugeridos = (INCLUYE_SUGERIDO[s.categoria] ?? []).filter((x) => !s.incluye.includes(x))
  const agregar = (x: string) => {
    const t = x.trim()
    if (t && !s.incluye.includes(t) && s.incluye.length < 15)
      cambiar({ incluye: [...s.incluye, t] })
    setNuevo('')
  }
  return (
    <section className={e.tarjeta}>
      <h2>Datos del servicio</h2>
      <TextField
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
              ['extra', 'Extra', 'Se agrega a otro servicio: meseros, horas extra, pista.'],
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

// ============================================================ Fotos
export function SeccionFotos({
  negocio,
  servicio,
  fotos,
  alCambiar,
  alError,
}: {
  negocio: string
  servicio: string
  fotos: Foto[]
  alCambiar: (fotos: Foto[]) => void
  alError: (texto: string) => void
}) {
  const { client } = useAuth()
  const [viendo, setViendo] = useState<number | null>(null)
  const recargar = async () => alCambiar(await fotosDelServicio(client, servicio))

  async function subida(ruta: string) {
    try {
      const actuales = await fotosDelServicio(client, servicio)
      await agregarFoto(client, negocio, servicio, ruta, actuales.length === 0, actuales.length)
      await recargar()
    } catch {
      alError('La foto se subió pero no pudimos guardarla. Inténtalo de nuevo.')
    }
  }
  async function quitar(f: Foto) {
    try {
      await quitarFoto(client, f)
      // Si era la principal, la siguiente toma su lugar.
      const quedan = await fotosDelServicio(client, servicio)
      if (f.principal && quedan.length && !quedan.some((x) => x.principal))
        await hacerPrincipal(client, servicio, quedan[0].id)
      await recargar()
    } catch {
      alError('No pudimos quitar la foto. Inténtalo de nuevo.')
    }
  }
  async function principal(f: Foto) {
    try {
      await hacerPrincipal(client, servicio, f.id)
      await recargar()
      setViendo((v) => (v === null ? null : 0))
    } catch {
      alError('No pudimos cambiar la foto principal. Inténtalo de nuevo.')
    }
  }
  const lleno = fotos.length >= MAX_FOTOS
  return (
    <section className={e.tarjeta}>
      <h2>Fotos del servicio</h2>
      <p className={styles.atenuado}>
        JPG, PNG o WebP, hasta 10 MB cada una. Las reducimos para que carguen rápido y pasan por una
        revisión rápida antes de mostrarse. Elige cuál es la principal: es la que se ve primero en
        la búsqueda. Da clic en una foto para verla en grande.
      </p>
      {!lleno && (
        <CargaArchivos
          cubeta="publico"
          carpeta={`proveedores/${negocio}/servicios/${servicio}`}
          tipo="foto"
          multiple
          restantes={MAX_FOTOS - fotos.length}
          textoBoton="Subir fotos"
          onSubido={(ruta) => void subida(ruta)}
        />
      )}
      <p className={a.conteo}>
        {fotos.length} de {MAX_FOTOS} fotos · mínimo {MIN_FOTOS}
        {lleno && ' · quita una para subir otra'}
      </p>
      {fotos.length > 0 && (
        <ul className={e.fotos}>
          {fotos.map((f, i) => (
            <li key={f.id} data-principal={f.principal || undefined}>
              <button
                type="button"
                className={e.verFoto}
                aria-label={`Ver foto ${i + 1} en grande`}
                onClick={() => setViendo(i)}
              >
                <img src={f.url} alt="" />
              </button>
              {f.principal ? (
                <span className={e.principalFoto}>Principal</span>
              ) : (
                <button
                  type="button"
                  className={e.hacerPrincipal}
                  onClick={() => void principal(f)}
                >
                  Hacer principal
                </button>
              )}
              <button
                type="button"
                className={e.quitarFoto}
                aria-label={`Quitar foto ${i + 1}`}
                onClick={() => void quitar(f)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {viendo !== null && fotos.length > 0 && (
        <VisorFotos
          // Al cambiar la principal, las fotos se reordenan: el visor vuelve a abrir en ella.
          key={fotos.find((f) => f.principal)?.id}
          fotos={fotos.map((f) => ({ ...f, texto: f.principal ? 'Principal' : undefined }))}
          inicio={viendo}
          alCerrar={() => setViendo(null)}
          acciones={(v) => {
            const f = fotos.find((x) => x.id === v.id)
            return f && !f.principal ? (
              <button type="button" className={e.botonVisor} onClick={() => void principal(f)}>
                Hacer principal
              </button>
            ) : (
              <span className={e.esPrincipal}>Es la foto principal</span>
            )
          }}
        />
      )}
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
  guardarRespuestas: (cambio: Pick<ServicioEnEdicion, 'respuestas' | 'lugar'>) => Promise<void>
  alError: (texto: string) => void
  alCargar?: (requisitos: Requisito[], preguntas: Pregunta[]) => void
}) {
  const { client } = useAuth()
  const [requisitos, setRequisitos] = useState<Requisito[]>()
  const [preguntas, setPreguntas] = useState<Pregunta[]>([])
  const [lugares, setLugares] = useState<string[]>([])
  const [otroLugar, setOtroLugar] = useState(false)

  useEffect(() => {
    let vigente = true
    Promise.all([
      requisitosDelServicio(client, servicio),
      preguntasDeCategoria(client, s.categoria),
      misLugares(client),
    ])
      .then(([r, p, l]) => {
        if (!vigente) return
        setRequisitos(r)
        setPreguntas(p)
        setLugares(l)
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
    await guardarRespuestas({ respuestas, lugar: s.lugar })
    await recargar()
  }

  async function elegirLugar(lugar: string) {
    cambiar({ lugar })
    await guardarRespuestas({ respuestas: s.respuestas, lugar })
    await recargar()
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

  if (!requisitos) return <section className={e.tarjeta} aria-busy="true" />
  const porLugar = requisitos.some((r) => r.porLugar)
  const sinNada = requisitos.length === 0 && preguntas.length === 0

  return (
    <>
      {porLugar && (
        <section className={e.tarjeta}>
          <h2>
            ¿Dónde está este {nombreCategoria(s.categoria) === 'Salones' ? 'salón' : 'lugar'}?
          </h2>
          <p className={styles.atenuado}>
            Estos permisos son del lugar: si tienes otro en otra dirección, ese lleva los suyos.
          </p>
          {lugares.length > 0 && !otroLugar ? (
            <div className={a.lugar}>
              <label className={e.selector}>
                <span>Lugar</span>
                <select
                  value={s.lugar}
                  onChange={(x) =>
                    x.target.value === '__otro'
                      ? setOtroLugar(true)
                      : void elegirLugar(x.target.value)
                  }
                >
                  <option value="">Elige el lugar</option>
                  {lugares.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                  <option value="__otro">Otro lugar…</option>
                </select>
              </label>
            </div>
          ) : (
            <TextField
              label="Dirección del lugar"
              value={s.lugar}
              maxLength={120}
              placeholder="Ej. Av. Insurgentes 120, Col. Centro, Tepic"
              onChange={(x) => cambiar({ lugar: x.target.value })}
              onBlur={() => void elegirLugar(s.lugar)}
            />
          )}
        </section>
      )}

      <section className={e.tarjeta}>
        <h2>Permisos y documentos legales</h2>
        {sinNada ? (
          <p className={styles.atenuado}>
            {nombreCategoria(s.categoria)} no pide permisos: basta con los documentos de tu negocio.
            Se publica en cuanto lo envías.
          </p>
        ) : (
          <p className={styles.atenuado}>
            Sube cada documento en PDF, JPG o PNG (hasta 10 MB). Solo los ve nuestro equipo. Un
            permiso sirve para todos tus servicios a los que aplica.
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

        {requisitos.map((r) => (
          <div key={r.id} className={a.requisito}>
            <div className={a.requisitoTexto}>
              <p>
                <strong>{r.nombre}</strong>{' '}
                <small>{r.obligatorio ? 'Obligatorio' : 'Opcional'}</small>
              </p>
              {r.emisor && <span>{r.emisor}</span>}
              {r.archivo && <span className={a.archivo}>{r.archivo}</span>}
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
                  textoBoton={r.ruta ? 'Subir de nuevo' : 'Subir'}
                  onSubido={(ruta, archivo) => void subido(r, ruta, archivo)}
                />
              </div>
            ) : r.ruta && r.estado !== 'aprobado' ? (
              <button type="button" className={a.enlace} onClick={() => void quitar(r)}>
                Quitar
              </button>
            ) : null}
          </div>
        ))}
        {porLugar && !s.lugar && <p className={a.notaError}>Primero indica dónde está el lugar.</p>}
      </section>
    </>
  )
}

// ============================================================ Precios y anticipo
const pesos = (n: number) => formatMoney(n, { cents: false })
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

/** "Te quedan $4,650 (comisión de 7 %)" debajo de cada precio. */
function TeQueda({ monto, cuotas }: { monto: string; cuotas: Cuotas }) {
  const n = Number(monto)
  if (!(n > 0)) return null
  return (
    <p className={e.teQueda}>
      Te quedan <strong>{pesos(teQueda(n, cuotas.comision))}</strong> después de la comisión de{' '}
      {porciento(cuotas.comision)}
    </p>
  )
}

function FilaExcepcion({
  x,
  numero,
  cuotas,
  cambiar,
  quitar,
}: {
  x: Excepcion
  numero: number
  cuotas: Cuotas
  cambiar: (cambio: Partial<Excepcion>) => void
  quitar: () => void
}) {
  const falta = faltaEnExcepcion(x)
  return (
    <div className={e.excepcion}>
      <div className={e.excepcionTitulo}>
        <TextField
          label={`Excepción ${numero}`}
          value={x.nombre}
          maxLength={40}
          placeholder="Ej. Semana Santa, 14 de febrero, fines de semana"
          onChange={(v) => cambiar({ nombre: v.target.value })}
        />
        <button type="button" className={e.quitar} aria-label="Quitar excepción" onClick={quitar}>
          ×
        </button>
      </div>
      <div className={e.excepcionFechas}>
        <TextField
          label="Del"
          type="date"
          value={x.desde}
          onChange={(v) =>
            cambiar({
              desde: v.target.value,
              // Un solo día: la fecha final sigue a la inicial hasta que se cambie.
              hasta:
                !x.hasta || x.hasta === x.desde || x.hasta < v.target.value
                  ? v.target.value
                  : x.hasta,
            })
          }
        />
        <TextField
          label="Al"
          type="date"
          value={x.hasta}
          min={x.desde || undefined}
          onChange={(v) => cambiar({ hasta: v.target.value })}
        />
        <label className={e.selector}>
          <span>Días</span>
          <select value={x.dias} onChange={(v) => cambiar({ dias: v.target.value })}>
            {DIAS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.texto}
              </option>
            ))}
          </select>
        </label>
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
    </div>
  )
}

export function SeccionPrecios({ s, cambiar }: { s: ServicioEnEdicion; cambiar: Cambiar }) {
  /** Mientras se escribe en pesos, ese texto manda; al salir, se vuelve a calcular del porcentaje. */
  const [montoEscrito, setMontoEscrito] = useState<string | null>(null)
  const cuotas = useCuotas()
  const tarifas = tarifasDe(s)
  const base = precioBase(tarifas)
  const pctNum = Number(s.pct)
  const revision = revisarAnticipo(pctNum, base)
  const montoMostrado = montoEscrito ?? (base ? String(montoDesdePct(pctNum, base)) : '')
  const cambiarExcepcion = (clave: string, cambio: Partial<Excepcion>) =>
    cambiar({
      excepciones: s.excepciones.map((x) => (x.clave === clave ? { ...x, ...cambio } : x)),
    })

  return (
    <>
      <section className={e.tarjeta}>
        <h2>Tarifas</h2>
        <p className={styles.atenuado}>
          Tu precio normal aplica cualquier día. Si en ciertas fechas o días cobras distinto,
          agrégalas como excepciones.
        </p>
        <div className={e.fila}>
          <label className={e.selector}>
            <span>Cobras</span>
            <select
              value={s.unidad}
              onChange={(x) => cambiar({ unidad: x.target.value as Unidad })}
            >
              {UNIDADES.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.texto}
                </option>
              ))}
            </select>
          </label>
          {CAMPO_HORAS[s.unidad] && (
            <TextField
              label={CAMPO_HORAS[s.unidad]!}
              inputMode="decimal"
              value={s.duracion}
              trailing={<span className={e.sufijo}>horas</span>}
              onChange={(x) =>
                cambiar({ duracion: x.target.value.replace(/[^\d.]/g, '').slice(0, 4) })
              }
            />
          )}
        </div>
        <div className={e.normal}>
          <TextField
            label={`Precio normal · por ${porUnidad(s.unidad)}`}
            inputMode="numeric"
            value={conSigno(s.normal)}
            placeholder="Escríbelo"
            onChange={(x) => cambiar({ normal: soloNumeros(x.target.value) })}
          />
          <TeQueda monto={s.normal} cuotas={cuotas} />
        </div>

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

      <section className={e.tarjeta}>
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
        <div className={e.calculo} data-error={revision.ok ? undefined : true}>
          <p className={e.regla} role={revision.ok ? undefined : 'alert'}>
            {base || !revision.ok
              ? revision.mensaje
              : 'Escribe el precio normal para calcular el anticipo en pesos.'}
          </p>
          {base > 0 && (
            <>
              <p className={styles.atenuado}>
                Pesos calculados sobre el precio normal ({pesos(base)}). En cada tarifa el cliente
                pagará:
              </p>
              <ul>
                {tarifas
                  .filter((t) => t.monto > 0)
                  .map((t, i) => (
                    <li key={i}>
                      {nombreTarifa(t)} · {formatMoney(t.monto, { cents: false })} →{' '}
                      <strong>
                        {formatMoney(anticipo(t.monto, pctNum || 0), { cents: false })}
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
        <div className={e.reembolso}>
          <strong>Reembolsable durante 7 días</strong>
          <span>
            Si el cliente cancela en los 7 días siguientes a apartar, se le devuelve el anticipo
            completo.
          </span>
        </div>
      </section>
    </>
  )
}

// ============================================================ Vista del cliente y lo que recibes
export function VistaCliente({
  s,
  fotos,
  conPrecio,
}: {
  s: ServicioEnEdicion
  fotos: Foto[]
  /** El precio y el anticipo se muestran hasta el paso 5. */
  conPrecio: boolean
}) {
  const cuotas = useCuotas()
  const base = precioBase(tarifasDe(s))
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
        <img src={fotos[0].url} alt="" />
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
            <p className={e.aparta}>
              Aparta hoy con{' '}
              <strong>{formatMoney(anticipo(base, Number(s.pct) || 0), { cents: false })}</strong>
            </p>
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
  const base = precioBase(tarifas)
  const excepciones = tarifas.filter((t) => !esNormal(t) && t.monto > 0)
  const cargo = pagaCliente(base, cuotas) - base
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
              <dt>Precio normal</dt>
              <dd>{pesos(base)}</dd>
            </div>
            <div>
              <dt>Comisión ORGANICE ({porciento(cuotas.comision)})</dt>
              <dd>menos {pesos(comision(base, cuotas.comision))}</dd>
            </div>
            <div className={e.total}>
              <dt>Tú recibes</dt>
              <dd>{pesos(teQueda(base, cuotas.comision))}</dd>
            </div>
          </dl>
          {excepciones.length > 0 && (
            <ul className={e.recibesExcepciones}>
              {excepciones.map((t, i) => (
                <li key={i}>
                  <span>{nombreTarifa(t)}</span>
                  <span>
                    {pesos(t.monto)}, te quedan{' '}
                    <strong>{pesos(teQueda(t.monto, cuotas.comision))}</strong>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className={e.cliente}>
            <strong>El cliente paga {pesos(base + cargo)}</strong>
            <span>
              {cuotas.tarifaServicioActiva
                ? `Tu precio más la tarifa de servicio de ${porciento(cuotas.tarifaServicio)} (${pesos(cargo)}), que cobra ORGANICE aparte; no sale de lo tuyo.`
                : `Tu precio, sin cargos extra. La tarifa de servicio de ${porciento(cuotas.tarifaServicio)} al cliente no se cobra durante la beta, y cuando se active tampoco sale de lo tuyo.`}
            </span>
          </div>
        </>
      )}
      <small className={styles.atenuado}>
        Se deposita 24 a 48 horas después del evento. La cuota de la pasarela de pago se define al
        elegirla.
      </small>
    </section>
  )
}
