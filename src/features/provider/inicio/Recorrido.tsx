import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import r from './Recorrido.module.css'

// Bloque B1 · RF-056 · Recorrido guiado del Inicio del proveedor (Figma · D04 · C4–C7): 4 pasos que
// resaltan la parte real de la pantalla. Sale una sola vez (lo decide quien lo muestra); "Ahora no",
// Escape o "¡Listo!" lo cierran.

type Paso = { titulo: string; texto: string; objetivo?: string }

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
    objetivo: 'header button[aria-label="Mi cuenta"]',
  },
  {
    titulo: 'Agrega tus servicios',
    texto:
      'En "Servicios" das de alta cada cosa que ofreces —tu salón, la comida, el mobiliario—, con su precio, fotos y anticipo. Apareces en las búsquedas cuando publicas el primero.',
    objetivo: 'a[href="/proveedor/servicios"]',
  },
  {
    titulo: 'Mantén tu calendario al día',
    texto:
      'Bloquea las fechas que vendas fuera de ORGANICE para que nadie aparte un día ocupado. También puedes conectarlo con Google Calendar.',
    objetivo: 'a[href="/proveedor/calendario"]',
  },
]

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((el) => {
    const b = el.getBoundingClientRect()
    return b.width > 0 && b.height > 0
  })

export function Recorrido({ alTerminar }: { alTerminar: () => void }) {
  const [paso, setPaso] = useState(0)
  const [caja, setCaja] = useState<DOMRect | null>(null)
  const tarjeta = useRef<HTMLDivElement>(null)
  const p = PASOS[paso]

  const medir = useCallback(() => {
    const el = p.objetivo ? visible(p.objetivo) : undefined
    setCaja(el ? el.getBoundingClientRect() : null)
  }, [p.objetivo])

  useLayoutEffect(() => {
    // Si lo que se explica quedó fuera de la vista (la página llega con el scroll de la anterior),
    // se trae a la vista antes de medir.
    const el = p.objetivo ? visible(p.objetivo) : undefined
    if (el) {
      const b = el.getBoundingClientRect()
      // Solo en vertical: en pantallas angostas el encabezado puede desbordarse a lo ancho.
      if (b.top < 0 || b.bottom > window.innerHeight)
        window.scrollTo({ top: Math.max(0, window.scrollY + b.top - window.innerHeight / 3) })
    }
    // En el siguiente cuadro: la página ya está acomodada y el hueco cae justo.
    const id = requestAnimationFrame(medir)
    return () => cancelAnimationFrame(id)
  }, [medir, p.objetivo])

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
  const pos: React.CSSProperties = caja
    ? {
        width: ancho,
        // Debajo del elemento si cabe; si no, encima (en celular el objetivo está abajo).
        top: caja.bottom + 14 + 220 < window.innerHeight ? caja.bottom + 14 : undefined,
        bottom:
          caja.bottom + 14 + 220 < window.innerHeight
            ? undefined
            : window.innerHeight - caja.top + 14,
        left: Math.max(
          16,
          Math.min(caja.left + caja.width / 2 - ancho / 2, window.innerWidth - ancho - 16),
        ),
      }
    : { width: Math.min(440, window.innerWidth - 32) }

  return (
    <div className={r.capa} data-centrado={caja ? undefined : true}>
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
