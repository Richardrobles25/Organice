import { useEffect, useState } from 'react'
import { inicial } from '../lib/inicial'
import type { MenuProveedor } from './AppHeader'
import styles from './Celular.module.css'

// Perfil en celular (Figma · "Perfil (se abre desde el avatar)"): se abre encima de la pantalla
// desde el avatar de arriba. Reúne la cuenta, "Hazte proveedor" o el cambio a modo proveedor.

const OPCIONES = [
  { label: 'Mis eventos', href: '/cuenta/eventos' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mis visitas', href: '/visitas' },
  { label: 'Favoritos', href: '/favoritos' },
  { label: 'Mensajes', href: '/mensajes' },
  { label: 'Notificaciones', href: '/notificaciones' },
  { label: 'Privacidad', href: '/cuenta/privacidad' },
]

export type DatosPerfil = {
  /** Nombre a mostrar; sin él, la vista es la de "sin sesión". */
  nombre?: string
  foto?: string
  onSalir?: () => void
  /** A dónde lleva "Hazte proveedor" (sin negocio aprobado). */
  hazte?: string
  proveedor?: MenuProveedor
}

export function PerfilCelular({ datos, onCerrar }: { datos: DatosPerfil; onCerrar: () => void }) {
  useEffect(() => {
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', tecla)
    return () => {
      document.body.style.overflow = antes
      window.removeEventListener('keydown', tecla)
    }
  }, [onCerrar])
  const { nombre, foto, onSalir, hazte, proveedor } = datos
  const [cambiando, setCambiando] = useState(false)
  return (
    <div className={styles.capa} role="dialog" aria-modal="true" aria-label="Perfil">
      <div className={styles.capaCabecera}>
        <button type="button" className={styles.redondo} onClick={onCerrar} aria-label="Cerrar">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M3 3l10 10M13 3L3 13"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <div className={styles.perfil}>
        <h1>Perfil</h1>
        {nombre ? (
          <a href="/cuenta" className={styles.tarjetaPerfil}>
            {foto ? (
              <img className={styles.avatarGrande} src={foto} alt="" />
            ) : (
              <span className={styles.avatarGrande}>{inicial(nombre)}</span>
            )}
            <span>
              <strong>{nombre}</strong>
              <small>Ver mi perfil</small>
            </span>
          </a>
        ) : (
          <div className={styles.tarjetaPerfil} data-columna="true">
            <strong>Entra para apartar y guardar favoritos</strong>
            <a href="/iniciar-sesion" className={styles.botonOscuro}>
              Iniciar sesión
            </a>
            <a href="/registro" className={styles.enlace}>
              Crear cuenta
            </a>
          </div>
        )}
        {hazte && (
          <a href={hazte} className={styles.hazte}>
            <strong>Hazte proveedor</strong>
            <small>Publica tu negocio y recibe reservas</small>
          </a>
        )}
        {nombre && (
          <ul className={styles.lista}>
            {OPCIONES.map((o) => (
              <li key={o.href}>
                <a href={o.href}>{o.label}</a>
              </li>
            ))}
          </ul>
        )}
        <ul className={styles.lista}>
          <li>
            <a href="/terminos">Términos y privacidad</a>
          </li>
        </ul>
        {nombre && onSalir && (
          <button type="button" className={styles.enlace} onClick={onSalir}>
            Cerrar sesión
          </button>
        )}
      </div>
      {proveedor?.onCambiar && (
        <button
          type="button"
          className={styles.flotante}
          disabled={cambiando}
          onClick={() => {
            setCambiando(true)
            proveedor.onCambiar!(true)
          }}
        >
          {cambiando ? 'Abriendo tu negocio…' : 'Cambiar a modo proveedor'}
        </button>
      )}
    </div>
  )
}
