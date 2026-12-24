import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import logo from '../assets/img/logo-tinta.png'
import partyHat from '../assets/icons/gorro.svg'
import { Campana } from './Campana'
import { Icon } from './Icon'
import { inicial } from '../lib/inicial'
import { PerfilCelular } from './PerfilCelular'
import { BarraContext, usePublicar } from './barra-fija'
import fija from './BarraFija.module.css'
import styles from './AppHeader.module.css'
import cel from './Celular.module.css'

export type NavLink = { label: string; href: string; active?: boolean; badge?: number }

/** Otro modo de la misma cuenta, como el panel de administración o el modo cliente. */
export type OtroModo = { label: string; detalle: string; onElegir: () => void }

/**
 * Arriba del menú de cuenta: el interruptor "Modo proveedor" (solo con el negocio aprobado, con
 * `onCambiar`) y los otros modos de la cuenta (por ejemplo, administración).
 */
export type MenuProveedor = {
  activo: boolean
  /** Cambia de pantalla en cuanto termina `animacion`. */
  onCambiar?: (activo: boolean, animacion?: Promise<void>) => void
  otros?: OtroModo[]
}

export type EncabezadoProps = {
  links: NavLink[]
  notifications?: number
  searchHref?: string
  /** Si se da, la lupa abre el buscador en la misma página en vez de ir a `searchHref`. */
  onSearch?: () => void
  notificationsHref?: string
  accountHref?: string
  /** Inicio al que lleva el logo ("/" o, en modo proveedor, "/proveedor"). */
  logoHref?: string
  /** Etiqueta junto al logo, como "Proveedor" en el modo proveedor. */
  etiqueta?: string
  /**
   * "Hazte proveedor": enlace de texto beige junto a la lupa (sin sesión o cuenta de cliente sin
   * negocio aprobado). Es a dónde lleva: la página para proveedores o el punto del registro.
   */
  hazteProveedor?: string
  /** Sin sesión iniciada: en lugar de notificaciones y perfil, enseña Iniciar sesión y Registrarse. */
  guest?: boolean
  /**
   * Con sesión: el botón de perfil abre el menú de cuenta con "Cerrar sesión". `items` reemplaza
   * las opciones (las del modo proveedor) y `proveedor` agrega el interruptor "Modo proveedor".
   */
  account?: {
    name: string
    /** Foto o logo en lugar del ícono de persona. */
    foto?: string
    /** Debajo del nombre; por defecto "Ver mi perfil". */
    subtitle?: string
    onSignOut: () => void
    proveedor?: MenuProveedor
    items?: { label: string; href: string; badge?: number }[]
  }
  /**
   * Diseño propio de celular (menos de 900 px): en lugar de este encabezado, una barra con
   * "atrás" y el título; o, en las pestañas principales, el título grande y el avatar que abre el
   * perfil. Sin `celular`, el encabezado se ve igual en todos los tamaños.
   */
  celular?: { titulo?: string; atras?: string; pestana?: boolean; oculto?: boolean }
}

// Al cambiar de modo, la página cambia pero el menú de cuenta no se cierra: el encabezado de la
// página nueva lo abre de nuevo si el cambio fue hace un momento.
const cambioDeModo = { cuando: 0 }
const sigueAbierto = () => Date.now() - cambioDeModo.cuando < 2000

/** Lo que tarda el interruptor en deslizarse antes de cambiar de página (`--mov-medio`). */
const ANIMACION_INTERRUPTOR = 260

const MENU_CUENTA: { label: string; href: string; badge?: number }[] = [
  { label: 'Mi perfil', href: '/cuenta' },
  { label: 'Mis eventos', href: '/cuenta/eventos' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mis visitas', href: '/visitas' },
  { label: 'Favoritos', href: '/favoritos' },
  { label: 'Mensajes', href: '/mensajes' },
  { label: 'Mis facturas', href: '/cuenta/facturas' },
]

/**
 * Encabezado de la app. En las pantallas de la app solo aparta su espacio: quien lo dibuja es
 * `BarrasFijas`, una sola vez, para que no se vuelva a crear al cambiar de pantalla.
 */
export function AppHeader(props: EncabezadoProps) {
  if (usePublicar(BarraContext, props)) {
    if (props.celular?.oculto) return <div className={`${fija.hueco} ${cel.ocultoEnCelular}`} />
    return <div className={fija.hueco} />
  }
  return <Encabezado {...props} />
}

/** Enlaces del centro, con una línea que se desliza hasta el de la pantalla actual. */
function Enlaces({ links }: { links: NavLink[] }) {
  const nav = useRef<HTMLElement>(null)
  const linea = useRef<HTMLSpanElement>(null)
  const activo = links.find((l) => l.active)?.href

  useLayoutEffect(() => {
    const n = nav.current
    const l = linea.current
    if (!n || !l) return
    const colocar = (deslizar: boolean) => {
      const a = n.querySelector<HTMLElement>('[aria-current="page"]')
      // Si no había ninguna marcada, aparece en su lugar en vez de llegar desde otro lado.
      l.dataset.deslizar = String(deslizar && l.dataset.visible === 'true')
      l.dataset.visible = String(Boolean(a))
      if (!a) return
      l.style.left = `${a.offsetLeft}px`
      l.style.top = `${a.offsetTop + a.offsetHeight - 2}px`
      l.style.width = `${a.offsetWidth}px`
    }
    colocar(true)
    if (typeof ResizeObserver === 'undefined') return
    let primera = true
    const o = new ResizeObserver(() => {
      if (!primera) colocar(false)
      primera = false
    })
    o.observe(n)
    return () => o.disconnect()
  }, [activo])

  return (
    <nav ref={nav} className={styles.links} aria-label="Principal">
      {links.map((link) => (
        <a key={link.href} href={link.href} aria-current={link.active ? 'page' : undefined}>
          <span className={styles.texto} data-texto={link.label}>
            {link.label}
          </span>
          {!!link.badge && <span className={styles.count}>{link.badge}</span>}
        </a>
      ))}
      <span ref={linea} className={styles.linea} aria-hidden="true" />
    </nav>
  )
}

export function Encabezado({
  links,
  notifications = 0,
  searchHref = '/buscar',
  onSearch,
  notificationsHref = '/notificaciones',
  accountHref = '/cuenta',
  logoHref = '/',
  etiqueta,
  hazteProveedor,
  guest = false,
  account,
  celular,
  ruta,
}: EncabezadoProps & { ruta?: string }) {
  const [perfil, setPerfil] = useState(false)
  const [menu, setMenu] = useState(false)
  const [cuenta, setCuenta] = useState(sigueAbierto)
  // Muestra el modo al que va hasta que llega la pantalla nueva: si se soltara antes, el interruptor
  // regresaría a su lugar un instante.
  const [cambiando, setCambiando] = useState<boolean | null>(null)
  // La barra no se vuelve a crear al cambiar de pantalla: sus menús se cierran aquí. Al cambiar de
  // modo, el de cuenta se queda abierto.
  const [enRuta, setEnRuta] = useState(ruta)
  if (ruta !== enRuta) {
    setEnRuta(ruta)
    setPerfil(false)
    setMenu(false)
    setCambiando(null)
    if (!sigueAbierto()) setCuenta(false)
  }
  const botonCuenta = useRef<HTMLButtonElement>(null)
  const menuCuenta = useRef<HTMLDivElement>(null)

  useEffect(() => {
    cambioDeModo.cuando = 0
  }, [ruta])

  // El menú de cuenta se cierra con un clic fuera de él o con Escape.
  useEffect(() => {
    if (!cuenta) return
    const alTocar = (e: PointerEvent) => {
      const donde = e.target as Node
      if (!menuCuenta.current?.contains(donde) && !botonCuenta.current?.contains(donde))
        setCuenta(false)
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setCuenta(false)
      botonCuenta.current?.focus()
    }
    document.addEventListener('pointerdown', alTocar)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('pointerdown', alTocar)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [cuenta])

  const foto = account?.foto ? (
    <img className={styles.foto} src={account.foto} alt="" />
  ) : (
    <span className={styles.avatar}>
      <Icon name="user" size={18} />
    </span>
  )

  const avatar = (
    <>
      {foto}
      <img className={styles.hat} src={partyHat} alt="" />
    </>
  )

  const barraCelular = celular && !celular.oculto && (
    <div className={cel.barra} data-pestana={celular.pestana || undefined}>
      {!celular.pestana && (
        <a
          href={celular.atras ?? '/'}
          className={cel.redondo}
          aria-label="Regresar"
          onClick={(e) => {
            if (window.history.length > 1 && !celular.atras) {
              e.preventDefault()
              window.history.back()
            }
          }}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path
              d="M11 4L6 9l5 5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
      )}
      <span key={celular.titulo} className={cel.titulo}>
        {celular.titulo}
      </span>
      {celular.pestana ? (
        <button
          type="button"
          className={cel.avatar}
          data-sesion={Boolean(account) || undefined}
          aria-label="Abrir mi perfil"
          onClick={() => setPerfil(true)}
        >
          {account?.foto ? (
            <img src={account.foto} alt="" />
          ) : account ? (
            inicial(account.name)
          ) : (
            <Icon name="user" size={22} />
          )}
        </button>
      ) : (
        <span aria-hidden="true" />
      )}
    </div>
  )

  return (
    <>
      {barraCelular}
      {perfil &&
        createPortal(
          <PerfilCelular
            datos={{
              nombre: account?.name,
              foto: account?.foto,
              onSalir: account?.onSignOut,
              hazte: hazteProveedor,
              proveedor: account?.proveedor,
            }}
            onCerrar={() => setPerfil(false)}
          />,
          document.body,
        )}
      <header className={celular ? `${styles.header} ${cel.ocultoEnCelular}` : styles.header}>
        <a className={styles.logo} href={logoHref}>
          <img src={logo} alt="ORGANICE" width={156} height={52} />
          {etiqueta && <span className={styles.etiqueta}>{etiqueta}</span>}
        </a>
        {/* Otra lista (al cambiar de modo) entra con su propia línea. */}
        <Enlaces key={links.map((l) => l.href).join()} links={links} />
        {guest ? (
          <div className={styles.actions}>
            {hazteProveedor && (
              <a className={`${styles.hazte} ${styles.soloAncho}`} href={hazteProveedor}>
                Hazte proveedor
              </a>
            )}
            <a
              className={styles.round}
              href={searchHref}
              aria-label="Buscar"
              onClick={
                onSearch &&
                ((e) => {
                  e.preventDefault()
                  onSearch()
                })
              }
            >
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
                {hazteProveedor && (
                  <a className={styles.hazte} href={hazteProveedor}>
                    Hazte proveedor
                  </a>
                )}
              </nav>
            )}
          </div>
        ) : (
          <div className={styles.actions}>
            {hazteProveedor && (
              <a className={`${styles.hazte} ${styles.soloAncho}`} href={hazteProveedor}>
                Hazte proveedor
              </a>
            )}
            <Campana key={ruta} href={notificationsHref} cuantas={notifications} />
            <a
              className={styles.round}
              href={searchHref}
              aria-label="Buscar"
              onClick={
                onSearch &&
                ((e) => {
                  e.preventDefault()
                  onSearch()
                })
              }
            >
              <Icon name="search" />
            </a>
            {account ? (
              <>
                <button
                  ref={botonCuenta}
                  type="button"
                  className={`${styles.account} ${styles.boton}`}
                  aria-label="Mi cuenta"
                  aria-expanded={cuenta}
                  onClick={() => setCuenta((v) => !v)}
                >
                  {avatar}
                </button>
                {cuenta && (
                  <div
                    ref={menuCuenta}
                    className={styles.menuCuenta}
                    role="menu"
                    aria-label="Mi cuenta"
                  >
                    <a className={styles.quien} href={accountHref}>
                      {foto}
                      <span>
                        <strong>{account.name}</strong>
                        <small>{account.subtitle ?? 'Ver mi perfil'}</small>
                      </span>
                    </a>
                    {account.proveedor?.otros?.map((m) => (
                      <button
                        key={m.label}
                        type="button"
                        role="menuitem"
                        className={styles.modo}
                        onClick={() => {
                          cambioDeModo.cuando = Date.now()
                          m.onElegir()
                        }}
                      >
                        <span>
                          <strong>{m.label}</strong>
                          <small>{m.detalle}</small>
                        </span>
                        <span aria-hidden="true">›</span>
                      </button>
                    ))}
                    {account.proveedor?.onCambiar && (
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={cambiando ?? account.proveedor.activo}
                        className={styles.modo}
                        onClick={() => {
                          const p = account.proveedor
                          if (!p?.onCambiar || cambiando !== null) return
                          // Primero se desliza el interruptor; luego cambia la página con el menú abierto.
                          setCambiando(!p.activo)
                          cambioDeModo.cuando = Date.now()
                          const espera = window.matchMedia?.('(prefers-reduced-motion: reduce)')
                            ?.matches
                            ? 0
                            : ANIMACION_INTERRUPTOR
                          p.onCambiar(
                            !p.activo,
                            new Promise((listo) => window.setTimeout(listo, espera)),
                          )
                        }}
                      >
                        <span>
                          <strong>Modo proveedor</strong>
                          <small>
                            {(cambiando ?? account.proveedor.activo)
                              ? 'Administrando tu negocio'
                              : 'Administra tu negocio'}
                          </small>
                        </span>
                        <span className={styles.interruptor} aria-hidden="true" />
                      </button>
                    )}
                    {(account.items ?? MENU_CUENTA).map((item) => (
                      <a key={item.href} href={item.href} role="menuitem">
                        {item.label}
                        {!!item.badge && <span className={styles.count}>{item.badge}</span>}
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
                    {hazteProveedor && (
                      // En celular no cabe en el encabezado: va al final del menú (Figma · menú lateral).
                      <a
                        className={`${styles.proveedor} ${styles.soloMovil}`}
                        href={hazteProveedor}
                        role="menuitem"
                      >
                        <span>
                          <strong>Hazte proveedor</strong>
                          <small>Publica tu negocio y recibe reservas</small>
                        </span>
                        <span aria-hidden="true">›</span>
                      </a>
                    )}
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
    </>
  )
}
