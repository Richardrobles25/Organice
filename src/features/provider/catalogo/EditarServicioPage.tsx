import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { CargaArchivos } from '@/features/media'
import { Alert, TextField } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import type { MiNegocio } from '../registro/api'
import { CATEGORIAS } from '../registro/negocio'
import {
  agregarFoto,
  anticipoDelNegocio,
  fotosDelServicio,
  guardarServicio,
  leerCatalogo,
  quitarFoto,
  type Foto,
} from './api'
import {
  anticipo,
  comision,
  DIAS,
  diasDe,
  montoDesdePct,
  nombreTarifa,
  pctDesdeMonto,
  porUnidad,
  precioBase,
  revisarAnticipo,
  TEMPORADAS,
  temporadaDe,
  UNIDADES,
  type Tarifa,
  type TipoServicio,
  type Unidad,
} from './catalogo'
import styles from './Catalogo.module.css'
import e from './EditarServicio.module.css'

// Bloque B1 · RF-062 y RF-063 · Precios y anticipo · editar servicio (Figma · D04): datos del
// servicio, fotos, tarifas por temporada y día, y el anticipo en porcentaje o en pesos, enlazados.

type FilaTarifa = { clave: string; temporada: string; dias: string; monto: string }

const nuevaFila = (temporada = 'todo', dias = 'todos', monto = ''): FilaTarifa => ({
  clave: crypto.randomUUID(),
  temporada,
  dias,
  monto,
})

const aTarifa = (f: FilaTarifa, unidad: Unidad): Tarifa => {
  const t = TEMPORADAS.find((x) => x.id === f.temporada) ?? TEMPORADAS[0]
  const d = DIAS.find((x) => x.id === f.dias) ?? DIAS[0]
  return { temporada: t.nombre, meses: t.meses, dias: d.dias, unidad, monto: Number(f.monto) || 0 }
}

/** Clave nueva para cada aviso, así se vuelve a animar aunque repita el texto. */
let avisos = 0
const nuevaClave = () => ++avisos

export function EditarServicioPage() {
  return (
    <MarcoProveedor seccion="negocio">{(negocio) => <Editor negocio={negocio} />}</MarcoProveedor>
  )
}

function Editor({ negocio }: { negocio: MiNegocio }) {
  const { id: param } = useParams()
  const id = param && param !== 'nuevo' ? param : null
  const { client } = useAuth()
  const navigate = useNavigate()

  const misCategorias = CATEGORIAS.filter((c) => negocio.categorias.includes(c.slug))
  const [cargando, setCargando] = useState(true)
  const [nombre, setNombre] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [categoria, setCategoria] = useState(misCategorias[0]?.slug ?? 'salones')
  const [tipo, setTipo] = useState<TipoServicio>('principal')
  const [capacidad, setCapacidad] = useState('')
  const [duracion, setDuracion] = useState('')
  const [unidad, setUnidad] = useState<Unidad>('fijo')
  const [filas, setFilas] = useState<FilaTarifa[]>([
    nuevaFila('todo', 'lun-jue'),
    nuevaFila('todo', 'vie-dom'),
  ])
  const [pct, setPct] = useState('30')
  /** Mientras se escribe en pesos, ese texto manda; al salir, se vuelve a calcular del porcentaje. */
  const [montoEscrito, setMontoEscrito] = useState<string | null>(null)
  const [exige, setExige] = useState(true)
  const [publicado, setPublicado] = useState(false)
  const [fotos, setFotos] = useState<Foto[]>([])
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  // Cargar: un servicio existente, o el anticipo del negocio para uno nuevo.
  useEffect(() => {
    let vigente = true
    async function cargar() {
      if (id) {
        const s = (await leerCatalogo(client)).find((x) => x.id === id)
        if (!vigente) return
        if (!s) {
          navigate('/proveedor/negocio', { replace: true })
          return
        }
        setNombre(s.nombre)
        setDescripcion(s.descripcion)
        setCategoria(s.categoria)
        setTipo(s.tipo)
        setCapacidad(s.capacidadMax ? String(s.capacidadMax) : '')
        setDuracion(s.duracionHoras ? String(s.duracionHoras) : '')
        setUnidad(s.tarifas[0]?.unidad ?? 'fijo')
        setFilas(
          s.tarifas.length
            ? s.tarifas.map((t) => nuevaFila(temporadaDe(t).id, diasDe(t).id, String(t.monto)))
            : [nuevaFila()],
        )
        setPct(String(s.anticipoPctEfectivo))
        setExige(s.exigeAnticipoEfectivo)
        setPublicado(s.publicado)
        setFotos(await fotosDelServicio(client, id))
      } else {
        const def = await anticipoDelNegocio(client, negocio.id)
        if (!vigente) return
        setPct(String(def.pct))
        setExige(def.exige)
      }
      if (vigente) setCargando(false)
    }
    cargar().catch(() => vigente && setCargando(false))
    return () => {
      vigente = false
    }
  }, [client, id, negocio.id, navigate])

  const tarifas = filas.map((f) => aTarifa(f, unidad))
  const base = precioBase(tarifas)
  const pctNum = Number(pct)
  const revision = revisarAnticipo(pctNum, base)
  const montoMostrado = montoEscrito ?? (base ? String(montoDesdePct(pctNum, base)) : '')
  const anticipoBase = base ? anticipo(base, pctNum) : 0

  function cambiarPct(valor: string) {
    setMontoEscrito(null)
    setPct(valor.replace(/[^\d.]/g, '').slice(0, 5))
  }

  function cambiarMonto(valor: string) {
    const limpio = valor.replace(/[^\d]/g, '').slice(0, 9)
    setMontoEscrito(limpio)
    if (base && limpio) setPct(String(pctDesdeMonto(Number(limpio), base)))
  }

  const cambiarFila = (clave: string, cambio: Partial<FilaTarifa>) =>
    setFilas((fs) => fs.map((f) => (f.clave === clave ? { ...f, ...cambio } : f)))

  async function guardar(publicar: boolean) {
    const clave = nuevaClave()
    if (nombre.trim().length < 2)
      return setAviso({ tipo: 'error', texto: 'Escribe el nombre del servicio.', clave })
    const conPrecio = tarifas.filter((t) => t.monto > 0)
    if (publicar && conPrecio.length === 0)
      return setAviso({
        tipo: 'error',
        texto: 'Agrega al menos una tarifa con precio para publicar.',
        clave,
      })
    if (!revision.ok)
      return setAviso({ tipo: 'error', texto: `Anticipo: ${revision.mensaje}`, clave })
    setGuardando(true)
    setAviso(undefined)
    try {
      const guardado = await guardarServicio(client, id, {
        nombre: nombre.trim(),
        descripcion,
        categoria,
        tipo,
        capacidadMax: capacidad ? Number(capacidad) : null,
        duracionHoras: duracion ? Number(duracion) : null,
        incluye: [],
        anticipoPct: Math.round(pctNum),
        exigeAnticipo: exige,
        tarifas: conPrecio,
        publicar,
      })
      setPublicado(publicar)
      setAviso({
        tipo: 'success',
        texto: publicar ? 'Servicio publicado.' : 'Guardado como borrador.',
        clave: nuevaClave(),
      })
      if (!id) navigate(`/proveedor/negocio/servicios/${guardado}`, { replace: true })
    } catch (err) {
      const msg = (err as { message?: string }).message
      setAviso({
        tipo: 'error',
        texto: msg ? `${msg}.` : 'No pudimos guardar. Inténtalo de nuevo.',
        clave: nuevaClave(),
      })
    } finally {
      setGuardando(false)
    }
  }

  async function fotoSubida(ruta: string) {
    if (!id) return
    try {
      await agregarFoto(client, negocio.id, id, ruta, fotos.length === 0, fotos.length)
      setFotos(await fotosDelServicio(client, id))
    } catch {
      setAviso({
        tipo: 'error',
        texto: 'La foto se subió pero no pudimos guardarla. Inténtalo de nuevo.',
        clave: nuevaClave(),
      })
    }
  }

  async function borrarFoto(f: Foto) {
    if (!id) return
    await quitarFoto(client, f)
    setFotos(await fotosDelServicio(client, id))
  }

  function enviar(ev: FormEvent) {
    ev.preventDefault()
    void guardar(true)
  }

  if (cargando) return <div className={e.cargando} aria-busy="true" />

  return (
    <form className={e.pagina} onSubmit={enviar} noValidate>
      <nav className={e.migas} aria-label="Ruta">
        <Link to="/proveedor/negocio">Catálogo y precios</Link> <span aria-hidden="true">›</span>{' '}
        <strong>{nombre.trim() || 'Servicio nuevo'}</strong>
      </nav>

      <header className={styles.cabecera}>
        <div>
          <h1>{id ? 'Precios y anticipo' : 'Nuevo servicio'}</h1>
          <p className={styles.atenuado}>
            Define cuánto cuesta tu servicio y cuánto pedirás para apartar la fecha.
          </p>
        </div>
        <div className={e.acciones}>
          <Link className={styles.botonContorno} to="/proveedor/negocio">
            Cancelar
          </Link>
          {!publicado && (
            <button
              type="button"
              className={styles.botonContorno}
              disabled={guardando}
              onClick={() => void guardar(false)}
            >
              Guardar borrador
            </button>
          )}
          <button type="submit" className={styles.botonOscuro} disabled={guardando}>
            {publicado ? 'Guardar cambios' : 'Publicar'}
          </button>
        </div>
      </header>

      {aviso && (
        <Alert
          key={aviso.clave}
          type={aviso.tipo}
          title={aviso.texto}
          duracion={aviso.tipo === 'success' ? 5000 : undefined}
          onCerrar={aviso.tipo === 'success' ? () => setAviso(undefined) : undefined}
        />
      )}

      <div className={e.columnas}>
        <div className={e.principal}>
          <section className={e.tarjeta}>
            <h2>Servicio</h2>
            <TextField
              label="Nombre del servicio"
              value={nombre}
              maxLength={80}
              placeholder="Ej. Renta del salón · turno noche"
              onChange={(x) => setNombre(x.target.value)}
            />
            <div className={e.fila}>
              <label className={e.selector}>
                <span>Categoría</span>
                <select value={categoria} onChange={(x) => setCategoria(x.target.value)}>
                  {(misCategorias.length ? misCategorias : CATEGORIAS).map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className={e.selector}>
                <span>Tipo</span>
                <select value={tipo} onChange={(x) => setTipo(x.target.value as TipoServicio)}>
                  <option value="principal">Servicio principal</option>
                  <option value="extra">Extra (DJ, meseros…)</option>
                </select>
              </label>
            </div>
            <div className={e.fila}>
              <TextField
                label="Capacidad máxima"
                inputMode="numeric"
                value={capacidad}
                placeholder="250"
                trailing={<span className={e.sufijo}>personas</span>}
                onChange={(x) => setCapacidad(x.target.value.replace(/\D/g, '').slice(0, 5))}
              />
              <TextField
                label="Duración"
                inputMode="decimal"
                value={duracion}
                placeholder="7"
                trailing={<span className={e.sufijo}>horas</span>}
                onChange={(x) => setDuracion(x.target.value.replace(/[^\d.]/g, '').slice(0, 4))}
              />
            </div>
            <label className={e.selector}>
              <span>Descripción</span>
              <textarea
                rows={2}
                maxLength={300}
                value={descripcion}
                placeholder="Ej. Hasta 250 personas, 7 horas de uso, mesas, sillas y mantelería."
                onChange={(x) => setDescripcion(x.target.value)}
              />
            </label>
          </section>

          <section className={e.tarjeta}>
            <h2>Fotos</h2>
            <p className={styles.atenuado}>
              La primera es la principal. Se ven en tu perfil cuando las aprobamos.
            </p>
            {fotos.length > 0 && (
              <ul className={e.fotos}>
                {fotos.map((f) => (
                  <li key={f.id}>
                    <img src={f.url} alt="" />
                    {f.principal && <span className={e.principalFoto}>Principal</span>}
                    <button
                      type="button"
                      className={e.quitarFoto}
                      aria-label="Quitar foto"
                      onClick={() => void borrarFoto(f)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {id ? (
              <CargaArchivos
                cubeta="publico"
                carpeta={`proveedores/${negocio.id}/servicios/${id}`}
                tipo="foto"
                multiple
                textoBoton="Subir fotos"
                onSubido={(ruta) => void fotoSubida(ruta)}
              />
            ) : (
              <p className={e.nota}>
                Guarda el servicio (aunque sea como borrador) para agregarle fotos.
              </p>
            )}
          </section>

          <section className={e.tarjeta}>
            <h2>Tarifas</h2>
            <p className={styles.atenuado}>El precio base y los ajustes por temporada o día.</p>
            <label className={`${e.selector} ${e.unidad}`}>
              <span>Cobras</span>
              <select value={unidad} onChange={(x) => setUnidad(x.target.value as Unidad)}>
                {UNIDADES.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.texto}
                  </option>
                ))}
              </select>
            </label>
            <div className={e.tarifas}>
              {filas.map((f) => (
                <div key={f.clave} className={e.tarifa}>
                  <label className={e.selector}>
                    <span>Temporada</span>
                    <select
                      value={f.temporada}
                      onChange={(x) => cambiarFila(f.clave, { temporada: x.target.value })}
                    >
                      {TEMPORADAS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.texto}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={e.selector}>
                    <span>Días</span>
                    <select
                      value={f.dias}
                      onChange={(x) => cambiarFila(f.clave, { dias: x.target.value })}
                    >
                      {DIAS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.texto}
                        </option>
                      ))}
                    </select>
                  </label>
                  <TextField
                    label="Precio"
                    inputMode="numeric"
                    value={f.monto ? `$${Number(f.monto).toLocaleString('es-MX')}` : ''}
                    placeholder="$18,000"
                    onChange={(x) =>
                      cambiarFila(f.clave, { monto: x.target.value.replace(/\D/g, '').slice(0, 9) })
                    }
                  />
                  <button
                    type="button"
                    className={e.quitar}
                    aria-label="Quitar tarifa"
                    disabled={filas.length === 1}
                    onClick={() => setFilas((fs) => fs.filter((x) => x.clave !== f.clave))}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className={`${styles.botonContorno} ${e.agregarTarifa}`}
              onClick={() => setFilas((fs) => [...fs, nuevaFila()])}
            >
              + Agregar tarifa
            </button>
          </section>

          <section className={e.tarjeta}>
            <h2>Anticipo para apartar</h2>
            <p className={styles.atenuado}>
              Tú decides cuánto pides para apartar: entre 20 % y 50 % del precio, con mínimo de
              $500. Escríbelo en porcentaje o en pesos; el otro se calcula solo.
            </p>
            <div className={e.enlazados}>
              <TextField
                label="Porcentaje"
                inputMode="decimal"
                value={pct}
                trailing={<span className={e.sufijo}>%</span>}
                onChange={(x) => cambiarPct(x.target.value)}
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
                onChange={(x) => cambiarMonto(x.target.value)}
                onBlur={() => setMontoEscrito(null)}
              />
            </div>
            <div className={e.calculo} data-error={revision.ok ? undefined : true}>
              <p className={e.regla} role={revision.ok ? undefined : 'alert'}>
                {revision.mensaje}
              </p>
              {base > 0 && (
                <>
                  <p className={styles.atenuado}>
                    Pesos calculados sobre el precio base ({formatMoney(base, { cents: false })}).
                    En cada tarifa el cliente pagará:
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
                  Encendido: la fecha se aparta al pagar. Apagado: el cliente aparta sin pagar y
                  tiene 24 horas para pagar el anticipo.
                </small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={exige}
                onChange={(x) => setExige(x.target.checked)}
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
        </div>

        <aside className={e.lateral}>
          <section className={`${e.tarjeta} ${e.vista}`}>
            {fotos[0] ? (
              <img src={fotos[0].url} alt="" />
            ) : (
              <div className={e.vistaSinFoto}>Sin foto</div>
            )}
            <div>
              <small className={e.sobretitulo}>LO QUE VERÁ EL CLIENTE</small>
              <h3>{nombre.trim() || 'Tu servicio'}</h3>
              <p className={e.vistaPrecio}>
                <strong>{formatMoney(base, { cents: false })}</strong> por {porUnidad(unidad)}
              </p>
              <p className={e.aparta}>
                Aparta hoy con <strong>{formatMoney(anticipoBase, { cents: false })}</strong>
              </p>
            </div>
          </section>
          <section className={e.tarjeta}>
            <small className={e.sobretitulo}>LO QUE RECIBIRÁS</small>
            <dl className={e.recibes}>
              <div>
                <dt>Precio del servicio</dt>
                <dd>{formatMoney(base, { cents: false })}</dd>
              </div>
              <div>
                <dt>Comisión ORGANICE (7%)</dt>
                <dd>− {formatMoney(comision(base), { cents: false })}</dd>
              </div>
              <div className={e.total}>
                <dt>Tú recibes</dt>
                <dd>{formatMoney(base - comision(base), { cents: false })}</dd>
              </div>
            </dl>
            <small className={styles.atenuado}>Se deposita 24 a 48 horas después del evento.</small>
          </section>
        </aside>
      </div>
    </form>
  )
}
