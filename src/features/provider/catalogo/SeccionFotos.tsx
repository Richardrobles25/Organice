import { useEffect, useRef, useState, type HTMLAttributes } from 'react'
import { useAuth } from '@/features/auth'
import { CargaArchivos, MAS_FOTOS, porSeccion, SECCIONES, VisorFotos } from '@/features/media'
import { Alert } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { AvisoFijo } from './Avisos'
import {
  acomodarFotos,
  agregarFoto,
  fotosDelServicio,
  hacerPrincipal,
  quitarFoto,
  type Foto,
} from './api'
import { enOrden, MAX_SECCION, mover, revisarSeccion } from './fotos'
import { MAX_FOTOS, MIN_FOTOS } from './servicio'
import e from './EditarServicio.module.css'
import f from './SeccionFotos.module.css'

// Bloque B1 · RF-060 · Fotos de un servicio, por secciones (Cocina, Pista de baile…). La portada va
// aparte, con su botón. En computadora se acomodan arrastrando; todo se puede hacer también sin
// arrastrar, que es como se usa en el teléfono. Cada cambio se guarda al momento.

/** Tiempo para deshacer una foto quitada. */
const PARA_DESHACER = 10_000

const ARRASTRE = 'application/x-organice-foto'

export function SeccionFotos({
  negocio,
  servicio,
  categoria,
  publicado = false,
  fotos,
  alCambiar,
  alError,
}: {
  negocio: string
  servicio: string
  categoria: string
  /** Un servicio publicado no se puede quedar con menos fotos que el mínimo. */
  publicado?: boolean
  fotos: Foto[]
  alCambiar: (fotos: Foto[]) => void
  alError: (texto: string) => void
}) {
  const { client } = useAuth()
  const [viendo, setViendo] = useState<string | null>(null)
  const [eligiendo, setEligiendo] = useState(false)
  const [destino, setDestino] = useState<string | null>(null)
  // Los cambios van en fila: varias fotos que terminan de subir a la vez no se pisan.
  const fila = useRef(Promise.resolve())

  // Lo que se quita desaparece al momento, pero se borra de verdad hasta que se cierra su aviso: si
  // fue sin querer, "Deshacer" la regresa tal como estaba.
  const quitadas = useRef<Foto[]>([])
  const [avisoQuitar, setAvisoQuitar] = useState<{ cuantas: number; clave: number }>()

  const leer = async () =>
    (await fotosDelServicio(client, servicio)).filter(
      (x) => !quitadas.current.some((q) => q.id === x.id),
    )

  function enFila(trabajo: () => Promise<void>, falla: string) {
    fila.current = fila.current
      .then(trabajo)
      .catch(() => alError(falla))
      .then(async () => alCambiar(await leer()))
      .catch(() => undefined)
    return fila.current
  }

  /** Borra de verdad las que se quitaron. */
  async function borrarQuitadas() {
    const lista = quitadas.current
    if (!lista.length) return
    try {
      for (const foto of lista) await quitarFoto(client, foto)
    } finally {
      quitadas.current = quitadas.current.filter((q) => !lista.includes(q))
    }
    // Si se fue la portada, la siguiente toma su lugar.
    const quedan = enOrden(await leer(), categoria)
    if (quedan.length && !quedan.some((x) => x.principal))
      await hacerPrincipal(client, servicio, quedan[0].id)
  }
  function terminarDeQuitar() {
    setAvisoQuitar(undefined)
    if (quitadas.current.length)
      enFila(borrarQuitadas, 'No pudimos quitar la foto. Inténtalo de nuevo.')
  }
  function deshacer() {
    quitadas.current = []
    setAvisoQuitar(undefined)
    enFila(async () => {}, '')
  }

  // Al salir de aquí ya no hay dónde deshacer.
  const alSalir = useRef(terminarDeQuitar)
  useEffect(() => {
    alSalir.current = terminarDeQuitar
  })
  useEffect(() => () => alSalir.current(), [])

  const subida = (ruta: string, seccion: string | null) =>
    enFila(async () => {
      let actuales = await fotosDelServicio(client, servicio)
      // Con el servicio lleno, la que se quitó tiene que dejar su lugar.
      if (actuales.length >= MAX_FOTOS && quitadas.current.length) {
        setAvisoQuitar(undefined)
        await borrarQuitadas()
        actuales = await fotosDelServicio(client, servicio)
      }
      await agregarFoto(client, negocio, servicio, ruta, {
        principal: !actuales.some((x) => x.principal),
        posicion: Math.max(-1, ...actuales.map((x) => x.posicion)) + 1,
        seccion,
      })
    }, 'La foto se subió pero no pudimos guardarla. Inténtalo de nuevo.')

  function quitar(foto: Foto) {
    if (publicado && fotos.length <= MIN_FOTOS)
      return alError(
        `Un servicio publicado necesita al menos ${MIN_FOTOS} fotos. Sube otra antes de quitar esta.`,
      )
    if (fotos.length === 1) setViendo(null)
    quitadas.current = [...quitadas.current, foto]
    alCambiar(fotos.filter((x) => x.id !== foto.id))
    setAvisoQuitar((a) => ({ cuantas: quitadas.current.length, clave: (a?.clave ?? 0) + 1 }))
  }

  function portada(id: string) {
    setEligiendo(false)
    if (fotos.find((x) => x.id === id)?.principal) return
    alCambiar(fotos.map((x) => ({ ...x, principal: x.id === id })))
    enFila(
      () => hacerPrincipal(client, servicio, id),
      'No pudimos cambiar la portada. Inténtalo de nuevo.',
    )
  }

  function acomodar(id: string, seccion: string | null, antesDe?: string) {
    const nuevas = mover(fotos, categoria, id, seccion, antesDe)
    if (nuevas === fotos) return
    alCambiar(nuevas)
    enFila(
      () => acomodarFotos(client, fotos, nuevas),
      'No pudimos acomodar las fotos. Inténtalo de nuevo.',
    )
  }

  const orden = enOrden(fotos, categoria)
  const grupos = porSeccion(orden, categoria)
  const principal = fotos.find((x) => x.principal) ?? orden[0]
  const opciones = [
    ...new Set([
      ...(SECCIONES[categoria] ?? []),
      ...grupos.flatMap((g) => g.seccion ?? []),
      ...(destino ? [destino] : []),
    ]),
  ]
  const faltan = (SECCIONES[categoria] ?? []).filter((x) => !grupos.some((g) => g.seccion === x))
  const lleno = fotos.length >= MAX_FOTOS
  const porAprobar = fotos.filter((x) => x.estado === 'pendiente').length

  return (
    <section data-indice="Fotos" className={e.tarjeta}>
      <h2>Fotos del servicio</h2>
      <p className={f.ayuda}>
        Ponlas en secciones para que el cliente encuentre rápido lo que busca.
      </p>
      {!lleno && (
        <>
          <div className={f.destino}>
            <span>¿De qué son las fotos que vas a subir?</span>
            <SelectorSeccion
              etiqueta="¿De qué son las fotos que vas a subir?"
              valor={destino}
              opciones={opciones}
              alElegir={setDestino}
            />
          </div>
          <CargaArchivos
            cubeta="publico"
            carpeta={`proveedores/${negocio}/servicios/${servicio}`}
            tipo="foto"
            multiple
            restantes={MAX_FOTOS - fotos.length}
            textoBoton="Subir fotos"
            onSubido={(ruta) => subida(ruta, destino)}
          />
        </>
      )}
      <p className={f.conteo}>
        {fotos.length} de {MAX_FOTOS} fotos · mínimo {MIN_FOTOS}
        {lleno && ' · quita una para subir otra'}
      </p>
      {porAprobar > 0 && (
        <div className={f.porAprobar} role="status">
          <strong>
            {porAprobar === 1
              ? 'Tienes 1 foto por aprobar'
              : `Tienes ${porAprobar} fotos por aprobar`}
          </strong>
          <span>
            {porAprobar === 1
              ? 'Ya se guardó, pero el cliente todavía no la ve. Nuestro equipo la revisa y sale sola en cuanto la apruebe.'
              : 'Ya se guardaron, pero el cliente todavía no las ve. Nuestro equipo las revisa y salen solas en cuanto las apruebe.'}
          </span>
        </div>
      )}

      {principal && (
        <Recibe como="div" className={f.portada} alSoltar={portada}>
          <div className={f.foto}>
            <img src={fotoChica(principal.url)} alt="Portada del servicio" draggable={false} />
            <EstadoFoto foto={principal} />
          </div>
          <div>
            <h3>Portada</h3>
            <p>Es la foto que se ve primero en la búsqueda.</p>
            {fotos.length > 1 && (
              <button
                type="button"
                className={f.boton}
                aria-expanded={eligiendo}
                onClick={() => setEligiendo((x) => !x)}
              >
                {eligiendo ? 'Cancelar' : 'Cambiar portada'}
              </button>
            )}
          </div>
          {eligiendo && (
            <div className={f.elegir} role="group" aria-label="Elige la portada">
              {orden.map((x, i) => (
                <button
                  key={x.id}
                  type="button"
                  aria-label={`Usar la foto ${i + 1} como portada`}
                  aria-pressed={x.principal}
                  onClick={() => portada(x.id)}
                >
                  <img src={fotoChica(x.url)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </Recibe>
      )}

      {grupos.map((g) => {
        const nombre = g.seccion ?? (grupos.length > 1 ? MAS_FOTOS : 'Sin sección')
        return (
          <Recibe
            como="section"
            key={nombre}
            className={f.grupo}
            aria-label={nombre}
            alSoltar={(id) => acomodar(id, g.seccion)}
          >
            <h3>
              {nombre} <span>{g.fotos.length}</span>
            </h3>
            <ul className={f.fotos}>
              {g.fotos.map((x) => {
                const n = orden.indexOf(x) + 1
                return (
                  <Recibe
                    como="li"
                    key={x.id}
                    draggable
                    onDragStart={(ev) => {
                      ev.dataTransfer.setData(ARRASTRE, x.id)
                      ev.dataTransfer.effectAllowed = 'move'
                    }}
                    alSoltar={(id) => acomodar(id, g.seccion, x.id)}
                  >
                    <div className={f.foto}>
                      <button
                        type="button"
                        aria-label={`Ver foto ${n} en grande`}
                        onClick={() => setViendo(x.id)}
                      >
                        <img src={fotoChica(x.url)} alt="" loading="lazy" draggable={false} />
                      </button>
                      <button
                        type="button"
                        className={f.quitar}
                        aria-label={`Quitar foto ${n}`}
                        onClick={() => quitar(x)}
                      >
                        ×
                      </button>
                      <EstadoFoto foto={x} />
                    </div>
                    <SelectorSeccion
                      etiqueta={`Sección de la foto ${n}`}
                      valor={x.seccion}
                      opciones={opciones}
                      alElegir={(seccion) => acomodar(x.id, seccion)}
                    />
                    {x.estado === 'rechazado' && x.nota && (
                      <small className={f.nota}>{x.nota}</small>
                    )}
                  </Recibe>
                )
              })}
            </ul>
          </Recibe>
        )
      })}
      {fotos.length > 0 && faltan.length > 0 && !lleno && (
        <p className={f.ayuda}>Todavía sin fotos: {faltan.join(', ')}.</p>
      )}

      {avisoQuitar && (
        <AvisoFijo>
          <Alert
            key={avisoQuitar.clave}
            type="info"
            title={
              avisoQuitar.cuantas === 1
                ? 'Quitaste una foto'
                : `Quitaste ${avisoQuitar.cuantas} fotos`
            }
            duracion={PARA_DESHACER}
            onCerrar={terminarDeQuitar}
          >
            <button type="button" className={f.deshacer} onClick={deshacer}>
              {avisoQuitar.cuantas === 1 ? 'Deshacer' : 'Deshacer todas'}
            </button>
          </Alert>
        </AvisoFijo>
      )}

      {viendo && fotos.length > 0 && (
        <VisorFotos
          fotos={orden.map((x) => ({ ...x, texto: x.principal ? 'Portada' : undefined }))}
          inicio={Math.max(
            0,
            orden.findIndex((x) => x.id === viendo),
          )}
          alCerrar={() => setViendo(null)}
          acciones={(v) => {
            const x = orden.find((y) => y.id === v.id)
            if (!x) return null
            const suyas = grupos.find((g) => g.seccion === (x.seccion || null))?.fotos ?? []
            const i = suyas.indexOf(x)
            return (
              <>
                {!x.principal && (
                  <button type="button" className={e.botonVisor} onClick={() => portada(x.id)}>
                    Usar como portada
                  </button>
                )}
                {i > 0 && (
                  <button
                    type="button"
                    className={e.botonVisor}
                    onClick={() => acomodar(x.id, x.seccion, suyas[i - 1].id)}
                  >
                    Mover antes
                  </button>
                )}
                {i < suyas.length - 1 && (
                  <button
                    type="button"
                    className={e.botonVisor}
                    onClick={() => acomodar(x.id, x.seccion, suyas[i + 2]?.id)}
                  >
                    Mover después
                  </button>
                )}
              </>
            )
          }}
        />
      )}
    </section>
  )
}

/** Encima de la foto y siempre en el mismo lugar: así todas las listas de abajo quedan parejas. */
function EstadoFoto({ foto }: { foto: Foto }) {
  if (foto.estado === 'aprobado') return null
  return (
    <span className={f.estado} data-estado={foto.estado}>
      {foto.estado === 'pendiente' ? 'Por aprobar' : 'No aprobada'}
    </span>
  )
}

/** Un lugar donde se puede soltar una foto que se arrastra. */
function Recibe({
  como: Como,
  alSoltar,
  ...resto
}: HTMLAttributes<HTMLElement> & {
  como: 'div' | 'section' | 'li'
  alSoltar: (id: string) => void
}) {
  const [encima, setEncima] = useState(false)
  return (
    <Como
      {...resto}
      data-encima={encima || undefined}
      onDragOver={(ev) => {
        if (!ev.dataTransfer.types.includes(ARRASTRE)) return
        ev.preventDefault()
        ev.stopPropagation()
        setEncima(true)
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={(ev) => {
        setEncima(false)
        const id = ev.dataTransfer.getData(ARRASTRE)
        if (!id) return
        ev.preventDefault()
        ev.stopPropagation()
        alSoltar(id)
      }}
    />
  )
}

const OTRA = '\u0000otra'

/** Lista de secciones, con "Otra…" para escribir una propia. */
function SelectorSeccion({
  etiqueta,
  valor,
  opciones,
  alElegir,
}: {
  etiqueta: string
  valor: string | null
  opciones: string[]
  alElegir: (seccion: string | null) => void
}) {
  const [texto, setTexto] = useState<string | null>(null)
  const [error, setError] = useState('')

  function usar() {
    const r = revisarSeccion(texto!)
    if ('error' in r) return setError(r.error)
    // Si ya existe escrita distinto ("jardin"), se usa la que hay.
    const igual = opciones.find(
      (o) => o.localeCompare(r.nombre, 'es', { sensitivity: 'base' }) === 0,
    )
    alElegir(igual ?? r.nombre)
    cerrar()
  }
  function cerrar() {
    setTexto(null)
    setError('')
  }

  // La lista sigue a la vista mientras se escribe: con elegir otra opción se regresa.
  const lista = (
    <select
      className={f.selector}
      aria-label={etiqueta}
      value={texto === null ? (valor ?? '') : OTRA}
      onChange={(ev) => {
        if (ev.target.value === OTRA) return setTexto('')
        cerrar()
        if ((ev.target.value || null) !== valor) alElegir(ev.target.value || null)
      }}
    >
      <option value="">Sin sección</option>
      {opciones.map((o) => (
        <option key={o}>{o}</option>
      ))}
      <option value={OTRA}>Otra…</option>
    </select>
  )
  if (texto === null) return lista
  return (
    <>
      {lista}
      <span className={f.otra}>
        <input
          autoFocus
          aria-label="Nombre de la sección"
          placeholder="Por ejemplo, Terraza"
          maxLength={MAX_SECCION}
          value={texto}
          onChange={(ev) => setTexto(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === 'Escape') cerrar()
            if (ev.key !== 'Enter') return
            ev.preventDefault()
            usar()
          }}
        />
        <button type="button" className={f.boton} onClick={usar}>
          Usar
        </button>
        {error && <small role="alert">{error}</small>}
      </span>
    </>
  )
}
