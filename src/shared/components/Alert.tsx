import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { entrar, renovar, salir, SALIDA_MS } from '../lib/movimiento'
import styles from './Alert.module.css'

const ICON = { info: 'i', success: '✓', warning: '!', error: '!' }

// El último aviso que se quitó y de dónde: si otro llega ahí mismo en ese momento, lo reemplaza sin
// volver a entrar (así un segundo intento fallido no parpadea).
let quitado: { aviso: HTMLElement; lugar: HTMLElement; cuando: number } | undefined

type Props = {
  type?: keyof typeof ICON
  title: string
  children?: ReactNode
  /**
   * Milisegundos antes de ocultarse solo (confirmaciones de éxito: 4000 a 6000). Muestra una barra
   * de tiempo y se pausa al pasar el cursor, al enfocarlo o si la pestaña no está visible. Los
   * errores no deben ocultarse solos: pueden no alcanzar a leerse.
   */
  duracion?: number
  /** Muestra el botón de cerrar y se llama cuando el aviso termina de salir. */
  onCerrar?: () => void
}

export function Alert({ type = 'info', title, children, duracion, onCerrar }: Props) {
  const [saliendo, setSaliendo] = useState(false)
  const [oculto, setOculto] = useState(false)
  const [pausado, setPausado] = useState(false)
  const restante = useRef(duracion ?? 0)
  const alCerrar = useRef(onCerrar)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    alCerrar.current = onCerrar
  }, [onCerrar])

  useLayoutEffect(() => {
    const aviso = caja.current
    const lugar = aviso?.parentElement
    if (!aviso || !lugar) return
    const reemplaza =
      quitado?.lugar === lugar && quitado.aviso !== aviso && performance.now() - quitado.cuando < 60
    if (reemplaza) renovar(aviso)
    else entrar(aviso)
    return () => {
      quitado = { aviso, lugar, cuando: performance.now() }
    }
  }, [])

  // Cuenta regresiva que se detiene mientras está en pausa y continúa con el tiempo que faltaba.
  useEffect(() => {
    if (!duracion || pausado || saliendo) return
    const inicio = Date.now()
    const t = setTimeout(() => setSaliendo(true), restante.current)
    return () => {
      clearTimeout(t)
      restante.current -= Date.now() - inicio
    }
  }, [duracion, pausado, saliendo])

  // En otra pestaña no corre el tiempo.
  useEffect(() => {
    if (!duracion) return
    const revisar = () => setPausado(document.hidden)
    document.addEventListener('visibilitychange', revisar)
    return () => document.removeEventListener('visibilitychange', revisar)
  }, [duracion])

  // Al salir: espera la animación y luego se quita.
  useEffect(() => {
    if (!saliendo) return
    void salir(caja.current)
    const t = setTimeout(() => {
      setOculto(true)
      alCerrar.current?.()
    }, SALIDA_MS)
    return () => clearTimeout(t)
  }, [saliendo])

  if (oculto) return null

  const pausar = duracion ? () => setPausado(true) : undefined
  const seguir = duracion ? () => setPausado(false) : undefined

  return (
    <div
      ref={caja}
      className={`${styles.alert} ${styles[type]}`}
      role={type === 'error' ? 'alert' : 'status'}
      data-saliendo={saliendo || undefined}
      onMouseEnter={pausar}
      onMouseLeave={seguir}
      onFocus={pausar}
      onBlur={seguir}
    >
      <span className={styles.icon} aria-hidden="true">
        {ICON[type]}
      </span>
      <div className={styles.cuerpo}>
        <p className={styles.title}>{title}</p>
        {children && <div className={styles.text}>{children}</div>}
      </div>
      {onCerrar && (
        <button
          type="button"
          className={styles.cerrar}
          aria-label="Cerrar aviso"
          onClick={() => setSaliendo(true)}
        >
          ×
        </button>
      )}
      {duracion ? (
        <span
          className={styles.tiempo}
          style={{ '--duracion': `${duracion}ms` } as CSSProperties}
          data-pausado={pausado || undefined}
          aria-hidden="true"
        />
      ) : null}
    </div>
  )
}
