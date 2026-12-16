import { ViewTransition, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BottomNav } from '@/shared/components'
import logoBlanco from '@/shared/assets/img/logo-blanco.png'
import logoTinta from '@/shared/assets/img/logo-tinta.png'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { precargarFotosAcceso, type FotoAcceso } from './assets/fotos'
import styles from './AuthLayout.module.css'
import './transiciones.css'

// Marco de las pantallas de acceso (Figma · "Cuenta y acceso"): foto con tarjeta a la izquierda y
// formulario a la derecha. En celular, la foto queda arriba y la navegación inferior abajo.

type Props = {
  /** Foto completa y su versión diminuta, que se ve mientras carga la completa. */
  foto: FotoAcceso
  /** Tarjeta blanca sobre la foto (testimonio, beneficios o avance). */
  tarjeta: ReactNode
  /** Texto y enlace de la esquina: "¿Ya tienes cuenta? Inicia sesión". */
  enlace: { texto: string; etiqueta: string; a: string }
  /** Centra el contenido (pantallas de verificación). */
  centrado?: boolean
  children: ReactNode
}

const PESTANAS = [
  { label: 'Explorar', href: '/', icon: 'explore' as const },
  { label: 'Favoritos', href: '/favoritos', icon: 'heart' as const },
  { label: 'Reservas', href: '/reservas', icon: 'calendar' as const },
  { label: 'Perfil', href: '/cuenta', icon: 'profile' as const, active: true },
]

export function AuthLayout({ foto, tarjeta, enlace, centrado, children }: Props) {
  precargarFotosAcceso()
  const celular = useEsCelular()
  // En celular, diseño propio (Figma · "D01 · CELULAR · Cuenta y acceso (diseño propio)"): arriba
  // cerrar y el logo, el formulario de inmediato y el enlace para cambiar de pantalla al final.
  // Sin foto, sin tarjeta y sin barra inferior, como el acceso de las apps.
  if (celular)
    return (
      <div className={styles.paginaCelular}>
        <header className={styles.barraCelular}>
          <Link to="/" className={styles.cerrar} aria-label="Cerrar y volver al inicio">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M3 3l10 10M13 3L3 13"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </Link>
          <img src={logoTinta} alt="ORGANICE" width={108} height={36} />
          <span aria-hidden="true" />
        </header>
        <main className={styles.contenidoCelular}>
          <div className={centrado ? `${styles.formulario} ${styles.centrado}` : styles.formulario}>
            {children}
          </div>
          <p className={styles.enlaceCelular}>
            <span>{enlace.texto}</span> <Link to={enlace.a}>{enlace.etiqueta}</Link>
          </p>
        </main>
      </div>
    )
  return (
    <div className={styles.pagina}>
      {/* Al pasar de una pantalla de acceso a otra, la foto se funde y el panel se desliza
          (React <ViewTransition>; estilos en transiciones.css). */}
      <ViewTransition name="acceso-foto">
        <aside
          className={styles.foto}
          style={{ backgroundImage: `url("${foto.src}"), url("${foto.previa}")` }}
        >
          <Link to="/" className={styles.logo}>
            <img src={logoBlanco} alt="ORGANICE" width={156} height={52} />
          </Link>
          <div className={styles.tarjeta}>{tarjeta}</div>
        </aside>
      </ViewTransition>
      <ViewTransition name="acceso-panel">
        <main className={styles.contenido}>
          <p className={styles.enlace}>
            <span>{enlace.texto}</span> <Link to={enlace.a}>{enlace.etiqueta}</Link>
          </p>
          <div className={centrado ? `${styles.formulario} ${styles.centrado}` : styles.formulario}>
            {children}
          </div>
        </main>
      </ViewTransition>
      <BottomNav tabs={PESTANAS} />
    </div>
  )
}

/** Separador "o con tu correo". */
export function Separador({ children }: { children: ReactNode }) {
  return (
    <div className={styles.separador}>
      <span>{children}</span>
    </div>
  )
}

/** Título y descripción de cada pantalla. */
export function Encabezado({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <header className={styles.encabezado}>
      <h1>{titulo}</h1>
      {children && <p>{children}</p>}
    </header>
  )
}

/** Ícono redondo grande de las pantallas de verificación. */
export function IconoGrande({ src }: { src: string }) {
  return (
    <div className={styles.iconoGrande}>
      <img src={src} alt="" width={34} height={34} />
    </div>
  )
}
