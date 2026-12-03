import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import r from './Recorrido.module.css'

// Bloque B1 · RF-056 · Recorrido guiado del Inicio del proveedor (Figma · D04 · C4–C7): 4 pasos que
// resaltan la parte real de la pantalla. Sale una sola vez (lo decide quien lo muestra); "Ahora no",
// Escape o "¡Listo!" lo cierran.

// objetivo: lo que se resalta (si son varios, el hueco los abarca a todos).
// abrir: botón al que se da clic al llegar al paso y otra vez al salir (el menú de cuenta).
type Paso = { titulo: string; texto: string; objetivo?: string[]; abrir?: string }

const BOTON_CUENTA = 'header button[aria-label="Mi cuenta"]'

const PASOS: Paso[] = [
  {
    titulo: '¡Te damos la bienvenida a tu panel!',
    texto:
      'Desde aquí manejas tu negocio: reservas, calendario, mensajes y pagos. Te mostramos lo básico en 4 pasos; tarda menos de un minuto.',
  },
  {
    titulo: 'Cambia de modo cuando quieras',
    texto:
      'En tu menú de cuenta está el interruptor "Modo proveedor": pasas de organizar fiestas a tu panel de negocio. Es la misma cuenta; apágalo para volver a explorar.',
    objetivo: [BOTON_CUENTA, 'header [role="menu"][aria-label="Mi cuenta"]'],
    abrir: BOTON_CUENTA,
  },
  {
    titulo: 'Agrega tus servicios',
    texto:
      'En "Servicios" das de alta cada cosa que ofreces, como tu salón, la comida o el mobiliario, con su precio, fotos y anticipo. Apareces en las búsquedas cuando publicas el primero.',
    objetivo: ['a[href="/proveedor/servicios"]'],
  },
  {
    titulo: 'Mantén tu calendario al día',
    texto:
      'Bloquea las fechas que vendas fuera de ORGANICE para que nadie aparte un día ocupado. También puedes conectarlo con Google Calendar.',
    objetivo: ['a[href="/proveedor/calendario"]'],
  },
]

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((el) => {
    const b = el.getBoundingClientRect()
    return b.width > 0 && b.height > 0
  })

// El rectángulo que abarca todo lo que se resalta en el paso.
function cajaDe(selectores: string[]): DOMRect | null {
  const cajas = selectores.flatMap((s) => {
    const el = visible(s)
    return el ? [el.getBoundingClientRect()] : []
  })
  if (!cajas.length) return null
  const top = Math.min(...cajas.map((b) => b.top))
  const left = Math.min(...cajas.map((b) => b.left))
  const right = Math.max(...cajas.map((b) => b.right))
  const bottom = Math.max(...cajas.map((b) => b.bottom))
  return new DOMRect(left, top, right - left, bottom - top)
}

export function Recorrido({ alTerminar }: { alTerminar: () => void }) {
  const [paso, setPaso] = useState(0)
  const [caja, setCaja] = useState<DOMRect | null>(null)
  const tarjeta = useRef<HTMLDivElement>(null)
  const p = PASOS[paso]

  const medir = useCallback(() => {
    setCaja(p.objetivo ? cajaDe(p.objetivo) : null)
  }, [p.objetivo])

  useLayoutEffect(() => {
    // Abre el menú que se explica (y lo cierra al cambiar de paso o terminar). El clic va en el
    // siguiente cuadro, fuera del render, y solo si hace falta: así nunca se abre y cierra de más.
    const boton = p.abrir ? visible(p.abrir) : undefined
    const abierto = () => boton?.getAttribute('aria-expanded') === 'true'
    // Si lo que se explica quedó fuera de la vista (la página llega con el scroll de la anterior),
    // se trae a la vista antes de medir.
    const el = p.objetivo ? visible(p.objetivo[0]) : undefined
    if (el) {
      const b = el.getBoundingClientRect()
      // Solo en vertical: en pantallas angostas el encabezado puede desbordarse a lo ancho.
      if (b.top < 0 || b.bottom > window.innerHeight)
        window.scrollTo({ top: Math.max(0, window.scrollY + b.top - window.innerHeight / 3) })
    }
    // En el siguiente cuadro: la página ya está acomodada y el hueco cae justo.
    let medida = 0
    const id = requestAnimationFrame(() => {
      if (boton && !abierto()) boton.click()
      // Un cuadro más para medir ya con el menú abierto.
      medida = requestAnimationFrame(medir)
    })
    return () => {
      cancelAnimationFrame(id)
      cancelAnimationFrame(medida)
      // Se cierra como con cualquier clic fuera del menú.
      if (boton && abierto())
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    }
  }, [medir, p.objetivo, p.abrir])

  useEffect(() => {
    tarjeta.current?.focus()
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && alTerminar()
    window.addEventListener('resize', medir)
    window.addEventListener('scroll', medir, true)
    document.addEventListener('keydown', alTeclear)
    return () => {
      window.removeEventListener('resize', medir)
      window.removeEventListener('scroll', medir, true)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [medir, alTerminar, paso])

  const ancho = Math.min(360, window.innerWidth - 32)
  const ALTO = 220 // alto aproximado de la tarjeta
  const cabeAbajo = caja && caja.bottom + 14 + ALTO < window.innerHeight
  const cabeArriba = caja && caja.top - 14 - ALTO > 0
  const cabeAlLado = caja && caja.left - 24 - ancho > 16
  const centrada = caja
    ? Math.max(16, Math.min(caja.left + caja.width / 2 - ancho / 2, window.innerWidth - ancho - 16))
    : 0
  const pos: React.CSSProperties = !caja
    ? { width: Math.min(440, window.innerWidth - 32) }
    : cabeAbajo
      ? { width: ancho, top: caja.bottom + 14, left: centrada }
      : cabeArriba
        ? { width: ancho, bottom: window.innerHeight - caja.top + 14, left: centrada }
        : cabeAlLado
          ? // Lo resaltado es muy alto (el menú de cuenta abierto): la tarjeta va a su izquierda.
            { width: ancho, top: Math.max(16, caja.top), left: caja.left - 24 - ancho }
          : { width: ancho, bottom: 16, left: centrada }

  return (
    <div
      className={r.capa}
      data-centrado={caja ? undefined : true}
      // Los clics en el recorrido no cuentan como "clic fuera" del menú de cuenta que está abierto.
      onPointerDown={(e) => e.stopPropagation()}
    >
      {caja && (
        <div
          className={r.hueco}
          style={{
            top: caja.top - 8,
            left: caja.left - 10,
            width: caja.width + 20,
            height: caja.height + 16,
          }}
        />
      )}
      <div
        ref={tarjeta}
        className={r.tarjeta}
        style={pos}
        role="dialog"
        aria-modal="true"
        aria-labelledby="recorrido-titulo"
        tabIndex={-1}
      >
        <h2 id="recorrido-titulo">{p.titulo}</h2>
        <p>{p.texto}</p>
        <div className={r.pie}>
          <span className={r.avance} aria-label={`Paso ${paso + 1} de ${PASOS.length}`}>
            {PASOS.map((_, i) => (
              <i key={i} data-actual={i === paso || undefined} />
            ))}
            <small>
              {paso + 1} de {PASOS.length}
            </small>
          </span>
          <span className={r.botones}>
            {paso === 0 ? (
              <button type="button" className={r.secundario} onClick={alTerminar}>
                Ahora no
              </button>
            ) : (
              <button type="button" className={r.secundario} onClick={() => setPaso(paso - 1)}>
                Atrás
              </button>
            )}
            <button
              type="button"
              className={r.primario}
              onClick={() => (paso === PASOS.length - 1 ? alTerminar() : setPaso(paso + 1))}
            >
              {paso === 0 ? 'Empezar' : paso === PASOS.length - 1 ? '¡Listo!' : 'Siguiente'}
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}
