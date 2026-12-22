import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type TouchEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { fotoChica } from '@/shared/lib/archivos'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { esAfuera } from './afuera'
import { acercar, distancia, ZOOM_DOBLE_TOQUE } from './acercar'
import { MAS_FOTOS } from './secciones'
import s from './Galeria.module.css'

// Visor de fotos (compartido, `media`), el mismo diseño en teléfono y computadora. Dos vistas: el
// recorrido (todas, por sección) y una foto en grande. En el teléfono se pasa deslizando, se acerca
// con dos dedos o dos toques y se cierra jalándola hacia abajo; en la computadora hay flechas,
// miniaturas y teclado (← → Escape), y se acerca con un clic. Abajo van las acciones que pase quien
// lo abre (p. ej. "Usar como portada").

export type FotoVisor = { id: string; url: string; texto?: string; seccion?: string | null }

type Props = {
  fotos: FotoVisor[]
  inicio: number
  alCerrar: () => void
  /** Botones para la foto que se está viendo. */
  acciones?: (foto: FotoVisor) => ReactNode
  /** Abre primero todas las fotos, por sección. Con una sola foto se ve en grande de una vez. */
  recorrido?: boolean
}

export function VisorFotos({ fotos, inicio, alCerrar, acciones, recorrido: conTodas }: Props) {
  const recorrido = conTodas && fotos.length > 1
  const [viendo, setViendo] = useState<string | null>(
    recorrido ? null : (fotos[inicio]?.id ?? null),
  )

  useEffect(() => {
    // La página de atrás no se mueve mientras la galería está abierta.
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = antes
    }
  }, [])

  const regresar = () => (recorrido ? setViendo(null) : alCerrar())
  useAtras(() => {
    if (viendo === null || !recorrido) return alCerrar()
    setViendo(null)
    apuntar()
  })

  return createPortal(
    <>
      {recorrido && (
        <Recorrido
          fotos={fotos}
          inicio={inicio}
          tapado={viendo !== null}
          alElegir={setViendo}
          alCerrar={alCerrar}
        />
      )}
      {viendo !== null && fotos.length > 0 && (
        <EnGrande
          fotos={fotos}
          id={viendo}
          alCambiar={setViendo}
          alCerrar={regresar}
          acciones={acciones}
        />
      )}
    </>,
    document.body,
  )
}

/** Deja una marca en el historial, para que "atrás" tenga algo que quitar antes que la página. */
function apuntar() {
  const estado = window.history.state as { galeria?: boolean } | null
  if (!estado?.galeria) window.history.pushState({ ...estado, galeria: true }, '')
}

/** El "atrás" del navegador cierra la foto o la galería; no se sale de la página. */
function useAtras(alRegresar: () => void) {
  const regresar = useEffectEvent(alRegresar)
  const abierta = useRef(false)
  useEffect(() => {
    abierta.current = true
    apuntar()
    const atras = () => regresar()
    window.addEventListener('popstate', atras)
    return () => {
      window.removeEventListener('popstate', atras)
      abierta.current = false
      // Si se cerró con su botón, la marca se quita; si ya se fue a otra página, no hay nada que quitar.
      setTimeout(() => {
        const estado = window.history.state as { galeria?: boolean } | null
        if (!abierta.current && estado?.galeria) window.history.back()
      }, 0)
    }
  }, [])
}

// ------------------------------------------------------------ Todas, por sección
function Recorrido({
  fotos,
  inicio,
  tapado,
  alElegir,
  alCerrar,
}: {
  fotos: FotoVisor[]
  inicio: number
  tapado: boolean
  alElegir: (id: string) => void
  alCerrar: () => void
}) {
  const celular = useEsCelular()
  const conSecciones = fotos.some((f) => f.seccion)
  const grupos = [...new Set(fotos.map((f) => f.seccion || null))].map((seccion) => ({
    seccion,
    fotos: fotos.filter((f) => (f.seccion || null) === seccion),
  }))
  const [activa, setActiva] = useState(0)
  const caja = useRef<HTMLDivElement>(null)
  const barra = useRef<HTMLElement>(null)
  const tira = useRef<HTMLElement>(null)
  const cerrar = useRef<HTMLButtonElement>(null)

  const irA = (n: number, behavior: ScrollBehavior) => {
    const c = caja.current
    const seccion = c?.querySelectorAll('section')[n]
    if (!c || !seccion) return
    c.scrollTo?.({ top: n ? seccion.offsetTop - (barra.current?.offsetHeight ?? 0) : 0, behavior })
  }
  // Si se tocó una sección en la ficha, se abre ahí.
  const primera = grupos.findIndex((g) => g.fotos.includes(fotos[inicio]))
  const alAbrir = useRef(() => irA(Math.max(0, primera), 'instant'))
  useLayoutEffect(() => {
    alAbrir.current()
    cerrar.current?.focus()
  }, [])

  useEffect(() => {
    if (tapado) return
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar()
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [tapado, alCerrar])

  // La sección que se está viendo queda marcada arriba, y su miniatura a la vista.
  const alBajar = () => {
    const c = caja.current
    if (!c || !conSecciones) return
    const linea = c.scrollTop + (barra.current?.offsetHeight ?? 0) + 40
    const alFinal = c.scrollTop + c.clientHeight >= c.scrollHeight - 2
    const todas = [...c.querySelectorAll('section')]
    const n = alFinal ? todas.length - 1 : todas.findLastIndex((x) => x.offsetTop <= linea)
    setActiva(Math.max(0, n))
  }
  useEffect(() => {
    const t = tira.current
    const boton = t?.children[activa] as HTMLElement | undefined
    if (t && boton)
      t.scrollTo?.({
        left: boton.offsetLeft - (t.clientWidth - boton.offsetWidth) / 2,
        behavior: 'smooth',
      })
  }, [activa])

  return (
    <div
      ref={caja}
      className={s.recorrido}
      role="dialog"
      aria-modal="true"
      aria-label="Fotos"
      inert={tapado}
      onScroll={alBajar}
    >
      <header ref={barra} className={s.barra}>
        <div className={s.titulo}>
          <button
            ref={cerrar}
            type="button"
            className={s.redondo}
            aria-label="Cerrar"
            onClick={alCerrar}
          >
            <Trazo d="M14 5l-7 7 7 7" />
          </button>
          <h2>Fotos</h2>
          <span>{fotos.length} fotos</span>
        </div>
        {conSecciones && (
          <nav ref={tira} className={s.secciones} aria-label="Secciones">
            {grupos.map((g, n) => (
              <button
                key={g.seccion ?? ''}
                type="button"
                aria-current={n === activa || undefined}
                onClick={() => irA(n, 'smooth')}
              >
                <img src={fotoChica(g.fotos[0].url)} alt="" />
                <span>{g.seccion ?? MAS_FOTOS}</span>
              </button>
            ))}
          </nav>
        )}
      </header>
      {grupos.map((g) => (
        <section key={g.seccion ?? ''} className={s.grupo} data-solo={!conSecciones || undefined}>
          {conSecciones && <h3>{g.seccion ?? MAS_FOTOS}</h3>}
          <ul>
            {g.fotos.map((f, n) => (
              <li key={f.id}>
                <button
                  type="button"
                  aria-label={`Ver foto ${fotos.indexOf(f) + 1} de ${fotos.length}`}
                  onClick={() => alElegir(f.id)}
                >
                  {/* En computadora, las que van a todo lo ancho necesitan la grande. */}
                  <img src={celular || n % 3 ? fotoChica(f.url) : f.url} alt="" loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

// ------------------------------------------------------------ Una en grande
/** Cuánto hay que jalar la foto hacia abajo para cerrarla. */
const PARA_CERRAR = 110
const DOBLE_TOQUE_MS = 280

type Gesto =
  | { tipo: 'toque' | 'jalar'; x: number; y: number }
  | { tipo: 'pellizco'; separacion: number; zoom: number }
  | null

function EnGrande({
  fotos,
  id,
  alCambiar,
  alCerrar,
  acciones,
}: {
  fotos: FotoVisor[]
  id: string
  alCambiar: (id: string) => void
  alCerrar: () => void
  acciones?: (foto: FotoVisor) => ReactNode
}) {
  // Si quitan la que se ve, se queda en la que tomó su lugar.
  const [lugar, setLugar] = useState(0)
  const hallada = fotos.findIndex((f) => f.id === id)
  const i = hallada >= 0 ? hallada : Math.min(lugar, fotos.length - 1)
  if (hallada >= 0 && hallada !== lugar) setLugar(hallada)
  const actual = fotos[i]

  const visor = useRef<HTMLDivElement>(null)
  const riel = useRef<HTMLDivElement>(null)
  const cerrar = useRef<HTMLButtonElement>(null)
  const tira = useRef<HTMLDivElement>(null)
  const [cerca, setCerca] = useState(false)
  const celular = useEsCelular()

  useEffect(() => cerrar.current?.focus(), [])

  // El dedo mueve el riel y el riel dice cuál es; si cambia por otra cosa, el riel la alcanza.
  const anterior = useRef<number | null>(null)
  useLayoutEffect(() => {
    const r = riel.current
    const antes = anterior.current
    anterior.current = i
    if (!r?.clientWidth || Math.round(r.scrollLeft / r.clientWidth) === i) return
    r.scrollTo({ left: i * r.clientWidth, behavior: 'instant' })
    // Con flecha, teclado o miniatura, la foto entra desde el lado hacia donde se va.
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (antes === null || quieto) return
    r.children[i]?.querySelector('img')?.animate?.(
      [
        { opacity: 0, transform: `translateX(${i > antes ? 32 : -32}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [i])
  // Al cambiar el tamaño de la ventana, el riel se queda en la misma foto.
  const acomodar = useEffectEvent(() => {
    const r = riel.current
    r?.scrollTo?.({ left: i * r.clientWidth, behavior: 'instant' })
  })
  useEffect(() => {
    const alCambiarTamano = () => acomodar()
    window.addEventListener('resize', alCambiarTamano)
    return () => window.removeEventListener('resize', alCambiarTamano)
  }, [])
  // La miniatura de la que se ve queda al centro de la tira.
  useEffect(() => {
    const t = tira.current
    const boton = t?.children[i] as HTMLElement | undefined
    if (t && boton)
      t.scrollTo?.({
        left: boton.offsetLeft - (t.clientWidth - boton.offsetWidth) / 2,
        behavior: 'smooth',
      })
  }, [i])
  const ir = (n: number) => alCambiar(fotos[(n + fotos.length) % fotos.length].id)
  const alDeslizar = () => {
    const r = riel.current
    if (!r?.clientWidth) return
    const n = Math.round(r.scrollLeft / r.clientWidth)
    if (n !== i && fotos[n]) alCambiar(fotos[n].id)
  }

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') alCerrar()
      const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (paso) alCambiar(fotos[(i + paso + fotos.length) % fotos.length].id)
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [i, fotos, alCambiar, alCerrar])

  // ---- Gestos. Pasar de foto y mover la foto acercada son desplazamientos del propio teléfono.
  const gesto = useRef<Gesto>(null)
  const ultimoToque = useRef({ cuando: 0, x: 0, y: 0 })
  const hoja = () => riel.current?.children[i] as HTMLElement | undefined
  const zoom = () => Number(hoja()?.dataset.zoom ?? 1)
  const poner = (z: number, x: number, y: number) => {
    const h = hoja()
    if (h) setCerca(acercar(h, z, x, y) > 1)
  }

  const alTocar = (e: TouchEvent) => {
    if (e.touches.length === 2) {
      gesto.current = { tipo: 'pellizco', separacion: distancia(e.touches), zoom: zoom() }
      return
    }
    const t = e.touches[0]
    gesto.current = e.touches.length === 1 ? { tipo: 'toque', x: t.clientX, y: t.clientY } : null
  }
  const alMover = (e: TouchEvent) => {
    const g = gesto.current
    if (!g) return
    if (g.tipo === 'pellizco') {
      if (e.touches.length !== 2) return
      const [a, b] = [e.touches[0], e.touches[1]]
      poner(
        (g.zoom * distancia(e.touches)) / g.separacion,
        (a.clientX + b.clientX) / 2,
        (a.clientY + b.clientY) / 2,
      )
      return
    }
    const dx = e.touches[0].clientX - g.x
    const dy = e.touches[0].clientY - g.y
    if (g.tipo === 'toque') {
      if (Math.hypot(dx, dy) < 10) return
      // Hacia abajo se jala para cerrar; a los lados, el riel ya se está moviendo solo.
      if (zoom() > 1 || dy < Math.abs(dx) * 1.2) return void (gesto.current = null)
      g.tipo = 'jalar'
    }
    const v = visor.current
    if (!v) return
    const baja = Math.max(0, dy)
    v.style.transition = 'none'
    v.style.transform = `translateY(${baja}px)`
    v.style.opacity = String(Math.max(0.4, 1 - baja / 500))
  }
  const alSoltar = (e: TouchEvent) => {
    const g = gesto.current
    if (e.touches.length) return
    gesto.current = null
    const t = e.changedTouches[0]
    if (g?.tipo === 'jalar') {
      const v = visor.current
      if (t.clientY - g.y > PARA_CERRAR || !v) return alCerrar()
      v.style.transition = ''
      v.style.transform = ''
      v.style.opacity = ''
      return
    }
    if (g?.tipo !== 'toque') return
    const antes = ultimoToque.current
    const ahora = performance.now()
    const doble =
      ahora - antes.cuando < DOBLE_TOQUE_MS &&
      Math.hypot(t.clientX - antes.x, t.clientY - antes.y) < 40
    ultimoToque.current = { cuando: doble ? 0 : ahora, x: t.clientX, y: t.clientY }
    if (doble) poner(zoom() > 1 ? 1 : ZOOM_DOBLE_TOQUE, t.clientX, t.clientY)
  }

  // ---- Con el mouse: un clic acerca y otro aleja; acercada, se recorre moviendo el mouse.
  const conMouse = useRef(false)
  const recorrer = (e: MouseEvent) => {
    const h = hoja()
    if (!h || !conMouse.current || zoom() === 1) return
    const caja = h.getBoundingClientRect()
    h.scrollLeft = ((e.clientX - caja.left) / caja.width) * (h.scrollWidth - h.clientWidth)
    h.scrollTop = ((e.clientY - caja.top) / caja.height) * (h.scrollHeight - h.clientHeight)
  }
  const alClic = (e: MouseEvent) => {
    if (!conMouse.current) return
    if (zoom() > 1) return poner(1, e.clientX, e.clientY)
    if (esAfuera(e)) return alCerrar()
    poner(ZOOM_DOBLE_TOQUE, e.clientX, e.clientY)
    recorrer(e)
  }

  // Al pasar a otra foto, la anterior vuelve a su tamaño.
  useEffect(() => {
    const h = riel.current?.children[i] as HTMLElement | undefined
    return () => {
      if (h) acercar(h, 1, 0, 0)
      setCerca(false)
    }
  }, [i])

  const titulo = [actual.seccion, actual.texto].filter(Boolean).join(' · ')
  return (
    <div
      ref={visor}
      className={s.grande}
      role="dialog"
      aria-modal="true"
      aria-label={`Foto ${i + 1} de ${fotos.length}`}
    >
      <div className={s.arriba}>
        <button
          ref={cerrar}
          type="button"
          className={s.redondo}
          aria-label="Cerrar"
          onClick={alCerrar}
        >
          <Trazo d="M6 6l12 12M18 6 6 18" />
        </button>
        <div>
          {!celular && titulo && <strong>{titulo}</strong>}
          <span>
            {i + 1} de {fotos.length}
          </span>
        </div>
      </div>
      <div className={s.escenario}>
        {!celular && fotos.length > 1 && (
          <>
            <button
              type="button"
              className={s.flecha}
              aria-label="Foto anterior"
              onClick={() => ir(i - 1)}
            >
              <Trazo d="M14 5l-7 7 7 7" />
            </button>
            <button
              type="button"
              className={s.flecha}
              data-lado="siguiente"
              aria-label="Foto siguiente"
              onClick={() => ir(i + 1)}
            >
              <Trazo d="M10 5l7 7-7 7" />
            </button>
          </>
        )}
        <div
          ref={riel}
          className={s.riel}
          data-cerca={cerca || undefined}
          onScroll={alDeslizar}
          onPointerDown={(e) => (conMouse.current = e.pointerType === 'mouse')}
          onClick={alClic}
          onMouseMove={recorrer}
          onTouchStart={alTocar}
          onTouchMove={alMover}
          onTouchEnd={alSoltar}
          onTouchCancel={() => (gesto.current = null)}
        >
          {fotos.map((f, n) => (
            <div key={f.id} className={s.hoja} aria-hidden={n !== i}>
              {/* La chica ya está en el teléfono: se ve mientras llega la grande. */}
              <img
                src={f.url}
                alt=""
                loading={Math.abs(n - i) <= 1 ? 'eager' : 'lazy'}
                style={{ backgroundImage: `url("${fotoChica(f.url)}")` }}
                draggable={false}
                onLoad={(e) => {
                  const { naturalWidth: ancho, naturalHeight: alto, style } = e.currentTarget
                  if (alto) style.setProperty('--proporcion', String(ancho / alto))
                }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className={s.abajo}>
        {celular && titulo && <strong>{titulo}</strong>}
        {celular && (
          <small>{cerca ? 'Toca dos veces para alejar' : 'Toca dos veces para acercar'}</small>
        )}
        {acciones && <div className={s.acciones}>{acciones(actual)}</div>}
        {!celular && fotos.length > 1 && (
          <div ref={tira} className={s.tira}>
            {fotos.map((f, n) => (
              <button
                key={f.id}
                type="button"
                aria-label={`Ver foto ${n + 1}`}
                aria-current={n === i || undefined}
                onClick={() => ir(n)}
              >
                <img src={fotoChica(f.url)} alt="" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function Trazo({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d={d}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
