import { useState } from 'react'
import logo from '../assets/img/logo-tinta.png'
import partyHat from '../assets/icons/gorro.svg'
import { Icon } from './Icon'
import styles from './AppHeader.module.css'

export type NavLink = { label: string; href: string; active?: boolean; badge?: number }

type Props = {
  links: NavLink[]
  notifications?: number
  searchHref?: string
  notificationsHref?: string
  accountHref?: string
  /** Sin sesión iniciada: en lugar de notificaciones y perfil, enseña Iniciar sesión y Registrarse. */
  guest?: boolean
  /**
   * Con sesión: el botón de perfil abre el menú de cuenta con "Cerrar sesión". Al final, "Hazte
   * proveedor" (página para proveedores) o, si la cuenta ya es de proveedor, "Mi negocio".
   */
  account?: { name: string; onSignOut: () => void; proveedor?: boolean }
}

const MENU_CUENTA = [
  { label: 'Mi perfil', href: '/cuenta' },
  { label: 'Mis eventos', href: '/cuenta/eventos' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Favoritos', href: '/favoritos' },
  { label: 'Mensajes', href: '/mensajes' },
  { label: 'Mis facturas', href: '/cuenta/facturas' },
]

export function AppHeader({
  links,
  notifications = 0,
  searchHref = '/buscar',
  notificationsHref = '/notificaciones',
  accountHref = '/cuenta',
  guest = false,
  account,
}: Props) {
  const [menu, setMenu] = useState(false)
  const [cuenta, setCuenta] = useState(false)

  const avatar = (
    <>
      <span className={styles.avatar}>
        <Icon name="user" size={18} />
      </span>
      <img className={styles.hat} src={partyHat} alt="" />
    </>
  )

  return (
    <header className={styles.header}>
      <a className={styles.logo} href="/">
        <img src={logo} alt="ORGANICE" width={156} height={52} />
      </a>
      <nav className={styles.links} aria-label="Principal">
        {links.map((link) => (
          <a key={link.href} href={link.href} aria-current={link.active ? 'page' : undefined}>
            {link.label}
            {!!link.badge && <span className={styles.count}>{link.badge}</span>}
          </a>
        ))}
      </nav>
      {guest ? (
        <div className={styles.actions}>
          <a className={styles.round} href={searchHref} aria-label="Buscar">
            <Icon name="search" />
          </a>
          <a className={`${styles.pill} ${styles.soloAncho}`} href="/iniciar-sesion">
            Iniciar sesión
          </a>
          <a className={`${styles.pill} ${styles.oscura} ${styles.soloAncho}`} href="/registro">
            Registrarse
          </a>
          <button
            type="button"
            className={`${styles.round} ${styles.soloCelular}`}
            aria-label="Menú"
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          {menu && (
            <nav className={styles.menu} aria-label="Menú">
              {links.map((link) => (
                <a key={link.href} href={link.href}>
                  {link.label}
                </a>
              ))}
              <a href="/iniciar-sesion">Iniciar sesión</a>
              <a href="/registro">Registrarse</a>
            </nav>
          )}
        </div>
      ) : (
        <div className={styles.actions}>
          <a
            className={styles.round}
            href={notificationsHref}
            aria-label={
              notifications ? `Notificaciones: ${notifications} sin leer` : 'Notificaciones'
            }
          >
            <Icon name="bell" />
            {!!notifications && (
              <span className={`${styles.count} ${styles.corner}`} aria-hidden="true">
                {notifications}
              </span>
            )}
          </a>
          <a className={styles.round} href={searchHref} aria-label="Buscar">
            <Icon name="search" />
          </a>
          {account ? (
            <>
              <button
                type="button"
                className={`${styles.account} ${styles.boton}`}
                aria-label="Mi cuenta"
                aria-expanded={cuenta}
                onClick={() => setCuenta((v) => !v)}
              >
                {avatar}
              </button>
              {cuenta && (
                <div className={styles.menuCuenta} role="menu" aria-label="Mi cuenta">
                  <a className={styles.quien} href={accountHref}>
                    <span className={styles.avatar}>
                      <Icon name="user" size={18} />
                    </span>
                    <span>
                      <strong>{account.name}</strong>
                      <small>Ver mi perfil</small>
                    </span>
                  </a>
                  {MENU_CUENTA.map((item) => (
                    <a key={item.href} href={item.href} role="menuitem">
                      {item.label}
                    </a>
                  ))}
                  <hr />
                  <a href="/ayuda" role="menuitem">
                    Ayuda
                  </a>
                  <p>
                    Idioma y moneda <span>Español (MX) · MXN</span>
                  </p>
                  <hr />
                  <button type="button" role="menuitem" onClick={account.onSignOut}>
                    Cerrar sesión
                  </button>
                  <hr />
                  <a
                    className={styles.proveedor}
                    href={account.proveedor ? '/proveedor/registro' : '/proveedores'}
                    role="menuitem"
                  >
                    <span>
                      <strong>{account.proveedor ? 'Mi negocio' : 'Hazte proveedor'}</strong>
                      <small>
                        {account.proveedor
                          ? 'Sigue con los datos de tu negocio'
                          : 'Publica tu negocio y recibe reservas'}
                      </small>
                    </span>
                    <span aria-hidden="true">›</span>
                  </a>
                </div>
              )}
            </>
          ) : (
            <a className={styles.account} href={accountHref} aria-label="Mi cuenta">
              {avatar}
            </a>
          )}
        </div>
      )}
    </header>
  )
}
