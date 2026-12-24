import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { EstrellasFijas, leerRecibidas, type ResenasRecibidas } from '@/features/reviews'
import { formatDate } from '@/shared/lib/formato'
import { leerCatalogo } from '../catalogo/api'
import { marcarRecorridoVisto, recorridoVisto } from '../modo/modo'
import { MarcoProveedor, type SeccionProveedor } from './MarcoProveedor'
import { Recorrido } from './Recorrido'
import { lunesDeLaSemana, saludo } from './tiempo'
import styles from './InicioProveedor.module.css'

// Bloque B1 · Inicio del proveedor (Figma · "Inicio del proveedor · escritorio"): la pantalla
// principal del modo proveedor. Tiene la estructura completa del diseño; cada sección cuyo bloque
// aún no existe (reservas A2, pagos A3, chat A5, calendario B2…) muestra un estado
// vacío en lugar de datos inventados, y se llena sola cuando ese bloque llegue.

const ACCESOS = [
  { id: 'estadisticas', label: 'Estadísticas', icono: 'M5 20V10M12 20V4M19 20v-7' },
  {
    id: 'resenas',
    label: 'Reseñas',
    icono: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  },
  { id: 'plan', label: 'Comisión y contrato', icono: 'M3 6h18v12H3zM3 10h18' },
  {
    id: 'cuenta-de-pago',
    label: 'Cuenta de pago',
    icono: 'M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18',
  },
  { id: 'reclamaciones', label: 'Reclamaciones', icono: 'M12 4l9 16H3zM12 10v4M12 17h.01' },
  { id: 'exportacion', label: 'Exportación', icono: 'M12 4v11M7 10l5 5 5-5M5 20h14' },
  {
    id: 'integraciones',
    label: 'Integraciones',
    icono:
      'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  },
  { id: 'turnos', label: 'Turnos', icono: 'M4 6h16v14H4zM8 3v4M16 3v4M4 10h16' },
]

function Vacio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className={styles.vacio}>
      <strong>{titulo}</strong>
      <span>{texto}</span>
    </div>
  )
}

/** "Tu negocio ya está aprobado": mientras no tenga servicios publicados, invita a darlos de alta. */
function AvisoAprobado() {
  const { client } = useAuth()
  const [sinServicios, setSinServicios] = useState(false)
  useEffect(() => {
    let vigente = true
    leerCatalogo(client).then(
      (s) => vigente && setSinServicios(!s.some((x) => x.estado === 'publicado')),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client])
  return (
    <div className={styles.aviso} role="status">
      <span className={styles.avisoTexto}>
        <strong>Tu negocio ya está aprobado</strong>
        <span>
          {sinServicios
            ? 'Ahora agrega tus servicios, como tu salón, la comida o el mobiliario, para aparecer en las búsquedas y recibir reservas.'
            : 'Aquí verás cada reserva nueva en cuanto llegue, con el tiempo que tienes para cancelarla sin penalización.'}
        </span>
      </span>
      {sinServicios && (
        <Link className={styles.botonOscuro} to="/proveedor/servicios/nuevo">
          Dar de alta tus servicios
        </Link>
      )}
    </div>
  )
}

/** La reseña más reciente, con el enlace a todas. */
function UltimaResena() {
  const { client } = useAuth()
  const [datos, setDatos] = useState<ResenasRecibidas | null>(null)
  useEffect(() => {
    let vigente = true
    leerRecibidas(client).then(
      (d) => vigente && setDatos(d),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client])
  const r = datos?.resenas?.[0]
  if (!r)
    return (
      <p className={styles.atenuado}>
        Aún no tienes reseñas. Solo opinan quienes reservaron contigo por la app.
      </p>
    )
  return (
    <>
      <EstrellasFijas valor={r.estrellas} />
      <p className={styles.ultimaResena}>{r.comentario}</p>
      <p className={styles.atenuado}>
        {r.autor} · {formatDate(r.publicada)}
      </p>
      <Link to="/proveedor/resenas">
        {r.respondida ? 'Ver mis reseñas' : 'Responder y ver todas'}
      </Link>
    </>
  )
}

/** El recorrido sale una sola vez por cuenta. */
function RecorridoUnaVez({ cuenta }: { cuenta: string }) {
  const [abierto, setAbierto] = useState(() => !recorridoVisto(cuenta))
  if (!abierto) return null
  return (
    <Recorrido
      alTerminar={() => {
        marcarRecorridoVisto(cuenta)
        setAbierto(false)
      }}
    />
  )
}

export function InicioProveedorPage() {
  const { session, nombre } = useAuth()
  // Sin nombre en su perfil, `nombre` trae el correo: se saluda sin él.
  const persona = nombre.includes('@') ? '' : nombre.trim().split(/\s+/)[0]
  return (
    <MarcoProveedor seccion="inicio">
      {(negocio) => {
        const semana = formatDate(lunesDeLaSemana(negocio.zonaHoraria))
        return (
          <>
            <section className={styles.cabecera}>
              <div>
                <h1>
                  {saludo(negocio.zonaHoraria)}
                  {persona && `, ${persona}`}
                </h1>
                <p className={styles.atenuado}>
                  {negocio.nombre} · semana del {semana} · esto es lo que pasa hoy
                </p>
              </div>
              <div className={styles.botones}>
                <Link className={styles.botonContorno} to="/proveedor/calendario">
                  Bloquear fecha
                </Link>
                <Link className={styles.botonOscuro} to="/proveedor/calendario">
                  Ver calendario
                </Link>
              </div>
            </section>

            <AvisoAprobado />

            <section className={styles.cifras} aria-label="Resumen">
              <div className={styles.tarjeta}>
                <span>Reservas nuevas</span>
                <strong>0</strong>
                <small>Aún sin reservas</small>
              </div>
              <div className={styles.tarjeta}>
                <span>Reservas esta semana</span>
                <strong>0</strong>
                <small>Sin eventos esta semana</small>
              </div>
              <div className={styles.tarjeta}>
                <span>Ingresos del mes</span>
                <strong>$0</strong>
                <small>Sin cobros este mes</small>
              </div>
              <div className={styles.tarjeta}>
                <span>Próximo pago</span>
                <strong>Sin fecha</strong>
                <small>Llega 24 a 48 h después del evento</small>
              </div>
            </section>

            <nav className={styles.accesos} aria-label="Accesos del negocio">
              {ACCESOS.map((a) => (
                <Link key={a.id} to={`/proveedor/${a.id}`}>
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d={a.icono} />
                  </svg>
                  {a.label}
                </Link>
              ))}
              <Link className={styles.ajustes} to="/proveedor/ajustes">
                Ajustes
              </Link>
            </nav>

            <section className={styles.seccion} aria-labelledby="por-atender">
              <h2 id="por-atender">Por atender</h2>
              <Vacio
                titulo="Nada por atender"
                texto="Aquí aparecerán las reservas nuevas, los anticipos por cobrar y los pagos recibidos."
              />
            </section>

            <section className={styles.seccion} aria-labelledby="proximas">
              <h2 id="proximas">Próximas reservas</h2>
              <Vacio
                titulo="Todavía no tienes reservas"
                texto="Cuando un cliente aparte una fecha contigo, la verás aquí con su estado y su saldo."
              />
            </section>

            <section className={styles.seccion} aria-labelledby="hoy">
              <h2 id="hoy">Hoy en tu negocio</h2>
              <div className={styles.hoy}>
                <div className={styles.tarjeta}>
                  <h3>Para hoy</h3>
                  <p className={styles.atenuado}>Todo al día. Aquí verás lo que te toca atender.</p>
                </div>
                <div className={styles.tarjeta}>
                  <h3>Próximos eventos</h3>
                  <p className={styles.atenuado}>Sin eventos próximos.</p>
                </div>
                <div className={styles.tarjeta}>
                  <h3>Última reseña</h3>
                  <UltimaResena />
                </div>
              </div>
            </section>
            {session && <RecorridoUnaVez cuenta={session.user.id} />}
          </>
        )
      }}
    </MarcoProveedor>
  )
}

const PENDIENTES: Record<string, { titulo: string; texto: string; seccion?: SeccionProveedor }> = {
  calendario: {
    titulo: 'Calendario',
    texto:
      'Aquí verás tus turnos, bloquearás fechas vendidas por fuera y sincronizarás tu Google Calendar.',
    seccion: 'calendario',
  },
  reservas: {
    titulo: 'Reservas',
    texto:
      'Aquí verás cada reserva con su estado, su anticipo y el contacto del cliente una vez pagado.',
    seccion: 'reservas',
  },
  mensajes: {
    titulo: 'Mensajes',
    texto: 'Aquí platicarás con tus clientes y les enviarás cotizaciones.',
    seccion: 'mensajes',
  },
  negocio: {
    titulo: 'Mi negocio y precios',
    texto: 'Aquí editarás tu perfil, tu galería, tus servicios y tus precios.',
    seccion: 'negocio',
  },
  estadisticas: {
    titulo: 'Estadísticas',
    texto: 'Aquí verás visitas, reservas y tu tasa de cierre.',
  },
  plan: { titulo: 'Comisión y contrato', texto: 'Aquí verás tu comisión y tu contrato.' },
  'cuenta-de-pago': {
    titulo: 'Cuenta de pago',
    texto: 'Aquí darás de alta la cuenta donde recibes tus pagos.',
  },
  exportacion: { titulo: 'Exportación', texto: 'Aquí descargarás tus reservas y cobros.' },
  integraciones: {
    titulo: 'Integraciones',
    texto: 'Aquí conectarás tu Google Calendar y otras herramientas.',
  },
  turnos: {
    titulo: 'Turnos',
    texto: 'Aquí definirás los turnos de tu negocio (mañana, tarde, noche…).',
  },
  ajustes: { titulo: 'Ajustes', texto: 'Aquí cambiarás las preferencias de tu negocio.' },
}

/** Secciones del modo proveedor que todavía no existen: mismo marco, aviso honesto. */
export function SeccionPendientePage() {
  const { seccion = '' } = useParams()
  const info = PENDIENTES[seccion] ?? {
    titulo: 'Sección no encontrada',
    texto: 'Esta sección no existe.',
  }
  return (
    <MarcoProveedor seccion={info.seccion}>
      {() => (
        <section className={styles.seccion}>
          <h1 className={styles.tituloSeccion}>{info.titulo}</h1>
          <Vacio titulo="Muy pronto" texto={info.texto} />
          <Link to="/proveedor">Volver al inicio</Link>
        </section>
      )}
    </MarcoProveedor>
  )
}
