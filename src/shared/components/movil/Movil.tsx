import { useEffect, useId, type ReactNode } from 'react'
import { Link } from 'react-router'
import s from './movil.module.css'

// Piezas del diseño propio de celular del cliente (Figma · página Cliente · secciones
// "CELULAR · … (nuevo, diseño propio)"): barra de arriba, pie con el botón principal, filas de
// lista, renglones de cuenta, hojas que suben y capas a pantalla completa. Pantallas blancas, un
// solo botón principal y el detalle a un toque.

type Trazo = 'atras' | 'cerrar' | 'derecha' | 'compartir' | 'corazon' | 'corazonLleno' | 'mas'

const TRAZOS: Record<Trazo, ReactNode> = {
  atras: <path d="M15 5l-7 7 7 7" />,
  cerrar: <path d="M6 6l12 12M18 6L6 18" />,
  derecha: <path d="M9 5l7 7-7 7" />,
  compartir: <path d="M12 15V4m0 0L8 8m4-4l4 4M5 12v7h14v-7" />,
  corazon: <path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" />,
  corazonLleno: (
    <path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" fill="currentColor" />
  ),
  mas: (
    <>
      <circle cx="6" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="18" cy="12" r="1.2" fill="currentColor" />
    </>
  ),
}

/** Trazo lineal de 24 px que toma el color del texto. */
export function Trazo({ nombre, tamano = 20 }: { nombre: Trazo; tamano?: number }) {
  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {TRAZOS[nombre]}
    </svg>
  )
}

/** Botón redondo de la barra (atrás, cerrar, compartir…). */
export function Redondo({
  trazo,
  etiqueta,
  onClick,
  a,
  claro,
}: {
  trazo: Trazo
  etiqueta: string
  onClick?: () => void
  a?: string
  /** Sobre una foto: fondo blanco sin borde. */
  claro?: boolean
}) {
  const clase = `${s.redondo} ${claro ? s.claro : ''}`
  return a ? (
    <Link to={a} className={clase} aria-label={etiqueta}>
      <Trazo nombre={trazo} />
    </Link>
  ) : (
    <button type="button" className={clase} aria-label={etiqueta} onClick={onClick}>
      <Trazo nombre={trazo} />
    </button>
  )
}

/** Barra de arriba de una capa o de una hoja a pantalla completa. */
export function BarraMovil({
  titulo,
  izquierda,
  derecha,
}: {
  titulo?: ReactNode
  izquierda?: ReactNode
  derecha?: ReactNode
}) {
  return (
    <div className={s.barra}>
      <span>{izquierda}</span>
      <h2 className={s.tituloBarra}>{titulo}</h2>
      <span>{derecha}</span>
    </div>
  )
}

/**
 * Pie fijo: a la izquierda el precio o lo que se aparta, a la derecha el botón principal. Sin
 * `precio`, los botones van a todo lo ancho, uno debajo de otro.
 */
export function PieMovil({
  precio,
  nota,
  children,
  fijo = true,
}: {
  precio?: ReactNode
  nota?: ReactNode
  children: ReactNode
  /** Dentro de una capa el pie va al final de la capa, no de la pantalla. */
  fijo?: boolean
}) {
  return (
    <div className={`${s.pie} ${fijo ? s.pieFijo : ''}`} data-ancho={precio ? undefined : ''}>
      {precio !== undefined && (
        <p className={s.piePrecio}>
          <strong>{precio}</strong>
          {nota && <small>{nota}</small>}
        </p>
      )}
      <div className={s.pieBotones}>{children}</div>
    </div>
  )
}

/** Espacio al final de la pantalla para que el pie fijo no tape lo último. */
export function HuecoPie() {
  return <div className={s.huecoPie} aria-hidden="true" />
}

type PropsBoton = {
  children: ReactNode
  secundario?: boolean
  peligro?: boolean
  a?: string
  onClick?: () => void
  disabled?: boolean
  type?: 'button' | 'submit'
}

/** Botón en píldora: negro el principal; con borde el secundario. */
export function BotonMovil({
  children,
  secundario,
  peligro,
  a,
  onClick,
  disabled,
  type,
}: PropsBoton) {
  const clase = `${s.boton} ${secundario ? s.secundario : ''} ${peligro ? s.peligro : ''}`
  if (a)
    return (
      <Link to={a} className={clase}>
        {children}
      </Link>
    )
  return (
    <button type={type ?? 'button'} className={clase} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

/** Encabezado de pantalla: título grande y una línea de apoyo. */
export function TituloMovil({ children, apoyo }: { children: ReactNode; apoyo?: ReactNode }) {
  return (
    <header className={s.titulo}>
      <h1>{children}</h1>
      {apoyo && <p>{apoyo}</p>}
    </header>
  )
}

/**
 * Fila de lista: título y una línea debajo; a la derecha una flecha (si lleva a otra pantalla), un
 * enlace de texto o un dato. Con `imagen`, una miniatura cuadrada a la izquierda.
 */
export function FilaMovil({
  titulo,
  detalle,
  extra,
  imagen,
  a,
  onClick,
  accion,
  dato,
}: {
  titulo: ReactNode
  detalle?: ReactNode
  /** Tercera línea, en negritas (estado o precio). */
  extra?: ReactNode
  imagen?: string | null
  a?: string
  onClick?: () => void
  /** Enlace de texto a la derecha ("Cambiar", "Quitar"). */
  accion?: { texto: string; a?: string; onClick?: () => void }
  /** Dato a la derecha (un monto, un estado). */
  dato?: ReactNode
}) {
  const cuerpo = (
    <>
      {imagen !== undefined && (
        <span className={s.miniatura}>{imagen && <img src={imagen} alt="" loading="lazy" />}</span>
      )}
      <span className={s.filaTexto}>
        <strong>{titulo}</strong>
        {detalle && <small>{detalle}</small>}
        {extra && <em>{extra}</em>}
      </span>
      {dato !== undefined && <span className={s.dato}>{dato}</span>}
      {(a || onClick) && !accion && (
        <span className={s.flecha}>
          <Trazo nombre="derecha" tamano={18} />
        </span>
      )}
    </>
  )
  return (
    <li className={s.fila}>
      {a && !accion ? (
        <Link to={a} className={s.filaToque}>
          {cuerpo}
        </Link>
      ) : onClick && !accion ? (
        <button type="button" className={s.filaToque} onClick={onClick}>
          {cuerpo}
        </button>
      ) : (
        <div className={s.filaToque}>
          {cuerpo}
          {accion &&
            (accion.a ? (
              <Link to={accion.a} className={s.accion}>
                {accion.texto}
              </Link>
            ) : (
              <button type="button" className={s.accion} onClick={accion.onClick}>
                {accion.texto}
              </button>
            ))}
        </div>
      )}
    </li>
  )
}

/** Lista de filas separadas por una línea. */
export function ListaMovil({ titulo, children }: { titulo?: ReactNode; children: ReactNode }) {
  return (
    <section className={s.seccion}>
      {titulo && <h2 className={s.subtitulo}>{titulo}</h2>}
      <ul className={s.lista}>{children}</ul>
    </section>
  )
}

/** Renglones de cuenta: concepto a la izquierda, monto a la derecha; `fuerte` en negritas. */
export function Cuentas({
  renglones,
}: {
  renglones: { concepto: ReactNode; monto: ReactNode; fuerte?: boolean }[]
}) {
  return (
    <dl className={s.cuentas}>
      {renglones.map((r, i) => (
        <div key={i} data-fuerte={r.fuerte || undefined}>
          <dt>{r.concepto}</dt>
          <dd>{r.monto}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Recuadro gris de aviso; `atencion` lo pinta beige (pide hacer algo). */
export function AvisoMovil({
  children,
  titulo,
  atencion,
}: {
  children?: ReactNode
  titulo?: ReactNode
  atencion?: boolean
}) {
  return (
    <div className={s.aviso} data-atencion={atencion || undefined}>
      {titulo && <strong>{titulo}</strong>}
      {children}
    </div>
  )
}

/** Pastillas que filtran (Activas, Pasadas…). */
export function Pastillas<T extends string>({
  opciones,
  valor,
  onCambio,
  etiqueta,
}: {
  opciones: { valor: T; texto: string }[]
  valor: T
  onCambio: (v: T) => void
  etiqueta: string
}) {
  return (
    <div className={s.pastillas} role="tablist" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="tab"
          aria-selected={o.valor === valor}
          onClick={() => onCambio(o.valor)}
        >
          {o.texto}
        </button>
      ))}
    </div>
  )
}

/** Opción grande con su círculo de elegir (formas de pago, turnos, eventos). */
export function OpcionMovil({
  titulo,
  detalle,
  dato,
  elegida,
  onElegir,
  nombre,
}: {
  titulo: ReactNode
  detalle?: ReactNode
  dato?: ReactNode
  elegida: boolean
  onElegir: () => void
  nombre: string
}) {
  return (
    <label className={s.opcion} data-elegida={elegida || undefined}>
      <span className={s.filaTexto}>
        <strong>{titulo}</strong>
        {detalle && <small>{detalle}</small>}
      </span>
      {dato && <span className={s.dato}>{dato}</span>}
      <input type="radio" name={nombre} checked={elegida} onChange={onElegir} />
    </label>
  )
}

/** Mientras se cierra la hoja o la capa, el fondo no se mueve y Esc la cierra. */
function useEncima(abierta: boolean, onCerrar: () => void) {
  useEffect(() => {
    if (!abierta) return
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
  }, [abierta, onCerrar])
}

/** Hoja que sube desde abajo: oscurece la pantalla; se cierra con la X, tocando afuera o con Esc. */
export function HojaMovil({
  abierta,
  titulo,
  onCerrar,
  children,
}: {
  abierta: boolean
  titulo: string
  onCerrar: () => void
  children: ReactNode
}) {
  const id = useId()
  useEncima(abierta, onCerrar)
  if (!abierta) return null
  return (
    <div className={s.velo} onClick={onCerrar}>
      <div
        className={s.hoja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={s.hojaArriba}>
          <h2 id={id}>{titulo}</h2>
          <Redondo trazo="cerrar" etiqueta="Cerrar" onClick={onCerrar} />
        </div>
        {children}
      </div>
    </div>
  )
}

/** Pantalla encima de la actual (fecha y turno, fotos…), con su barra y su pie. */
export function CapaMovil({
  abierta,
  titulo,
  onCerrar,
  pie,
  children,
  oscura,
  derecha,
}: {
  abierta: boolean
  titulo: ReactNode
  onCerrar: () => void
  pie?: ReactNode
  children: ReactNode
  oscura?: boolean
  derecha?: ReactNode
}) {
  useEncima(abierta, onCerrar)
  if (!abierta) return null
  return (
    <div className={s.capa} role="dialog" aria-modal="true" data-oscura={oscura || undefined}>
      <BarraMovil
        titulo={titulo}
        izquierda={<Redondo trazo="cerrar" etiqueta="Cerrar" onClick={onCerrar} />}
        derecha={derecha}
      />
      <div className={s.capaCuerpo}>{children}</div>
      {pie}
    </div>
  )
}

/** Pantalla vacía: título, explicación y hasta dos botones. */
export function VacioMovil({
  titulo,
  children,
  acciones,
}: {
  titulo: string
  children: ReactNode
  acciones: ReactNode
}) {
  return (
    <section className={s.vacio}>
      <h2>{titulo}</h2>
      <p>{children}</p>
      <div className={s.vacioBotones}>{acciones}</div>
    </section>
  )
}
