import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import logo from '@/shared/assets/img/logo-tinta.png'
import { nombreRoles, puede, type Permisos } from '../team/api'
import { Buscador } from '../team/Buscador'
import { DosPasos } from '../team/DosPasos'
import { useCierrePorInactividad } from '../team/inactividad'
import { MODULOS, menuDe } from '../team/modulos'
import { PermisosEquipo, usePanel } from '../team/usePanel'
import { leerFotosPorRevisar, repartirFotos } from '../fotos/api'
import { leerPermisosPorRevisar, leerSolicitudes } from './api'
import { leerReclamacionesPago } from './reclamaciones'
import m from '../team/Marco.module.css'
import s from './Admin.module.css'

// Bloque B1 · RF-085 y RF-095, pieza 1.11 (RF-122) · Marco del panel del equipo interno: barra
// superior delgada (buscador ⌘K y cuenta) y, a la izquierda, el menú de módulos de su rol con lo que
// espera revisión. Antes de mostrar nada pide el código de dos pasos. Cada función de la base vuelve
// a revisar el permiso. Las cuentas del equipo son solo para trabajar: sin modo cliente ni proveedor.

/** El `id` del módulo de la página (ver `team/modulos.ts`). */
export type SeccionAdmin = string

// Los números del menú se quedan al cambiar de módulo, mientras se vuelven a contar.
let conteosRecordados = { solicitudes: 0, permisos: 0, fotos: 0 }
let reclamacionesRecordadas = 0

export function MarcoAdmin({
  seccion,
  version = 0,
  ancho = 'normal',
  children,
}: {
  seccion: SeccionAdmin
  /** Cambia después de una decisión para volver a contar lo que falta revisar. */
  version?: number
  /** `completo` quita el margen del contenido (pantallas de tres columnas). */
  ancho?: 'normal' | 'completo'
  children: ReactNode
}) {
  const { client } = useAuth()
  const { cargandoSesion, session, permisos, conDosPasos } = usePanel()
  const [conteos, setConteos] = useState(conteosRecordados)
  const [reclamaciones, setReclamaciones] = useState(reclamacionesRecordadas)
  const [menuMovil, setMenuMovil] = useState(false)
  const revisa = !!permisos && conDosPasos === true && puede(permisos, 'aprobar_negocios')
  const atiendePagos =
    !!permisos && conDosPasos === true && puede(permisos, 'atender_reclamaciones')
  useCierrePorInactividad(client, session, !!permisos)

  useEffect(() => {
    if (!revisa) return
    Promise.all([
      leerSolicitudes(client),
      leerPermisosPorRevisar(client),
      leerFotosPorRevisar(client).catch(() => []),
    ]).then(
      ([sol, per, fotos]) => {
        conteosRecordados = {
          solicitudes: sol.filter((x) => x.status === 'pendiente').length,
          permisos: per.length + repartirFotos(fotos).serviciosNuevos,
          fotos: repartirFotos(fotos).sueltas,
        }
        setConteos(conteosRecordados)
      },
      () => undefined,
    )
  }, [client, revisa, version])

  // RF-076 · Aviso a Finanzas: las reclamaciones de pago sin resolver se cuentan en el menú.
  useEffect(() => {
    if (!atiendePagos) return
    leerReclamacionesPago(client).then(
      (l) => {
        reclamacionesRecordadas = l.filter((x) => x.estado !== 'resuelta').length
        setReclamaciones(reclamacionesRecordadas)
      },
      () => undefined,
    )
  }, [client, atiendePagos, version])

  if (!cargandoSesion && !session) return <Navigate to="/iniciar-sesion" replace />
  if (permisos === null) return <Navigate to="/" replace />
  const modulo = MODULOS.find((x) => x.id === seccion)
  if (permisos && permisos.estado === 'activo' && modulo && !modulo.ver(permisos)) {
    return <Navigate to="/admin/inicio" replace />
  }

  const nombre = String(session?.user.user_metadata?.full_name ?? session?.user.email ?? '')
  const listo = !!permisos && conDosPasos === true && permisos.estado === 'activo'
  const cuenta = {
    solicitudes: conteos.solicitudes,
    permisos: conteos.permisos,
    fotos: conteos.fotos,
    reclamaciones,
    bandeja:
      permisos && !permisos.roles.includes('dueno')
        ? conteos.solicitudes + conteos.permisos + conteos.fotos
        : 0,
  }

  let contenido: ReactNode
  if (!permisos || conDosPasos === undefined) contenido = <div className={s.cargando} />
  else if (permisos.estado === 'suspendido')
    contenido = (
      <p className={s.vacio}>
        Tu cuenta del equipo está suspendida. Si crees que es un error, habla con Ricardo o Nicolás.
      </p>
    )
  else if (!conDosPasos) contenido = <DosPasos />
  else contenido = <PermisosEquipo value={permisos}>{children}</PermisosEquipo>

  return (
    <div className={m.panel}>
      <header className={m.barra}>
        {listo && (
          <button
            type="button"
            className={m.botonMenu}
            aria-label="Menú"
            aria-expanded={menuMovil}
            onClick={() => setMenuMovil((v) => !v)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 7h16M4 12h16M4 17h16"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
        <Link to="/admin/inicio" className={m.logo}>
          <img src={logo} alt="ORGANICE" width={105} height={35} />
          <span>Equipo</span>
        </Link>
        {listo && permisos && <Buscador permisos={permisos} />}
        <Cuenta
          nombre={nombre}
          rol={permisos?.roles.length ? nombreRoles(permisos.roles) : 'Equipo'}
          alSalir={() => void client.auth.signOut({ scope: 'local' })}
        />
      </header>
      <div className={m.cuerpo} data-sin-menu={!listo || undefined}>
        {listo && permisos && (
          <MenuLateral
            permisos={permisos}
            seccion={seccion}
            cuenta={cuenta}
            abierto={menuMovil}
            alElegir={() => setMenuMovil(false)}
          />
        )}
        <main className={m.contenido} data-ancho={ancho}>
          {contenido}
        </main>
      </div>
    </div>
  )
}

// Dónde quedó el menú lateral: en memoria mientras se navega y en la pestaña por si se recarga.
let posicionMenu: number | undefined
const CLAVE_MENU = 'organice.equipo.menu'
function leerPosicionMenu(): number {
  if (posicionMenu !== undefined) return posicionMenu
  try {
    return Number(sessionStorage.getItem(CLAVE_MENU)) || 0
  } catch {
    return 0
  }
}
function guardarPosicionMenu(y: number) {
  posicionMenu = y
  try {
    sessionStorage.setItem(CLAVE_MENU, String(Math.round(y)))
  } catch {
    // Sin almacenamiento: basta con la memoria.
  }
}

function MenuLateral({
  permisos,
  seccion,
  cuenta,
  abierto,
  alElegir,
}: {
  permisos: Permisos
  seccion: string
  cuenta: Record<string, number>
  abierto: boolean
  alElegir: () => void
}) {
  const nav = useRef<HTMLElement>(null)
  // Cada pantalla monta su propio marco; el menú vuelve a donde estaba antes de pintarse, para que
  // elegir un módulo de abajo no lo regrese hasta arriba. Si el módulo elegido no se ve, se acerca.
  useLayoutEffect(() => {
    const el = nav.current
    if (!el) return
    el.scrollTop = leerPosicionMenu()
    const activo = el.querySelector<HTMLElement>('[aria-current="page"]')
    if (activo && typeof activo.scrollIntoView === 'function') {
      const caja = el.getBoundingClientRect()
      const item = activo.getBoundingClientRect()
      if (item.top < caja.top || item.bottom > caja.bottom)
        activo.scrollIntoView({ block: 'nearest' })
    }
  }, [])
  return (
    <nav
      ref={nav}
      className={m.lateral}
      aria-label="Módulos"
      data-abierto={abierto || undefined}
      onScroll={(e) => guardarPosicionMenu(e.currentTarget.scrollTop)}
    >
      {menuDe(permisos).map((g) => (
        <div key={g.grupo} className={m.grupo}>
          <h2>{g.grupo}</h2>
          {g.modulos.map((x) => {
            const n = x.cuenta ? cuenta[x.cuenta] : 0
            return (
              <Link
                key={x.id}
                to={x.href}
                className={m.item}
                aria-current={x.id === seccion ? 'page' : undefined}
                onClick={alElegir}
              >
                <span>{x.label}</span>
                {!!n && <span className={m.cuenta}>{n}</span>}
              </Link>
            )
          })}
        </div>
      ))}
      <div className={m.pieLateral}>
        <strong>Dos pasos activos</strong>
        <span>Todo lo que haces queda en la bitácora</span>
      </div>
    </nav>
  )
}

function Cuenta({ nombre, rol, alSalir }: { nombre: string; rol: string; alSalir: () => void }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('pointerdown', fuera)
    return () => document.removeEventListener('pointerdown', fuera)
  }, [abierto])
  return (
    <div className={m.cuentaCaja} ref={caja}>
      <button
        type="button"
        className={m.cuentaBoton}
        aria-label="Mi cuenta"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <span className={m.avatar}>{(nombre[0] ?? '?').toUpperCase()}</span>
        <span className={m.cuentaTexto}>
          <strong>{nombre}</strong>
          <small>{rol}</small>
        </span>
      </button>
      {abierto && (
        <div className={m.cuentaMenu} role="menu" aria-label="Mi cuenta">
          <Link to="/admin/contrasena" role="menuitem">
            Cambiar contraseña
          </Link>
          <a href="/ayuda" role="menuitem">
            Ayuda
          </a>
          <button type="button" role="menuitem" onClick={alSalir}>
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  )
}
