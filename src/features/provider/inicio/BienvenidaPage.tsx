import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AppHeader } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import { leerCatalogo, leerCuotas, type Servicio } from '../catalogo/api'
import { CUOTAS_INICIALES, porciento } from '../catalogo/catalogo'
import { marcarAprobadoVisto } from '../modo/modo'
import { useCuentaProveedor } from '../modo/useCuentaProveedor'
import b from './Bienvenida.module.css'

// Bloque B1 · RF-056 · "¡Tu negocio fue aprobado!" (Figma · D04 · C2): se llega por el aviso o por
// "Hazte proveedor" (que aparece una última vez). Confeti una sola vez —sin animación si la persona
// pidió menos movimiento— y los 4 pasos para empezar. "Ir a mi panel" abre el Inicio del proveedor
// con su recorrido.

const PASOS = [
  {
    titulo: 'Completa el perfil',
    texto: 'Logo, portada, descripción y contacto de tu negocio.',
    boton: 'Empezar',
    href: '/proveedor/negocio',
  },
  {
    titulo: 'Agrega tus servicios',
    texto: 'Tu salón, un banquete, la renta de sillas… cada uno con sus fotos, precio y anticipo.',
    boton: 'Agregar servicio',
    href: '/proveedor/servicios/nuevo',
  },
  {
    titulo: 'Sube los permisos que te pidan',
    texto:
      'Solo si tu servicio es salón o comida: la licencia o el aviso sanitario para publicarlo.',
    boton: 'Ver',
    href: '/proveedor/servicios',
  },
  {
    titulo: 'Abre tu calendario',
    texto: 'Marca tus fechas o conéctalo con Google.',
    boton: 'Ver',
    href: '/proveedor/calendario',
  },
]

// Piezas de confeti: posición final (x, y en px desde la palomita), color y giro.
const COLORES = ['#8b6f4e', '#2f9e5b', '#e8a93d', '#d93b3b', '#17181a', '#8cb2e6']
const CONFETI = Array.from({ length: 28 }, (_, i) => {
  const angulo = (-170 + (160 * i) / 27) * (Math.PI / 180)
  const distancia = 70 + ((i * 37) % 90)
  return {
    x: Math.round(Math.cos(angulo) * distancia * 1.6),
    y: Math.round(Math.sin(angulo) * distancia * 0.8),
    color: COLORES[i % COLORES.length],
    giro: (i * 47) % 180,
    redondo: i % 3 === 0,
  }
})

export function BienvenidaPage() {
  const { client, session, loading } = useAuth()
  const { cargando, negocio, estado, hazte } = useCuentaProveedor()
  const [servicios, setServicios] = useState<Servicio[]>([])
  const [cuotas, setCuotas] = useState(CUOTAS_INICIALES)
  const cuenta = session?.user.id

  useEffect(() => {
    if (cuenta && estado === 'aprobado') marcarAprobadoVisto(cuenta)
  }, [cuenta, estado])

  useEffect(() => {
    if (estado !== 'aprobado') return
    leerCatalogo(client).then(setServicios, () => undefined)
    leerCuotas(client).then(setCuotas, () => undefined)
  }, [client, estado])

  if (!loading && !session) return <Navigate to="/iniciar-sesion" replace />
  if (loading || cargando) return <div className={b.pagina} />
  if (estado !== 'aprobado' || !negocio) return <Navigate to="/proveedor/registro" replace />

  const nombre = String(
    session?.user.user_metadata?.full_name ?? session?.user.email ?? 'Mi cuenta',
  )
  const publicados = servicios.filter((s) => s.estado === 'publicado')
  const desde = publicados.map((s) => s.precioDesde ?? 0).filter(Boolean)

  return (
    <div className={b.pagina}>
      <AppHeader
        links={[
          { label: 'Explorar', href: '/' },
          { label: 'Armar mi fiesta', href: '/armar' },
          { label: 'Mis reservas', href: '/reservas' },
          { label: 'Mensajes', href: '/mensajes' },
        ]}
        hazteProveedor={hazte}
        account={{ name: nombre, onSignOut: () => void client.auth.signOut() }}
      />
      <main className={b.contenido}>
        <div className={b.columnas}>
          <div className={b.principal}>
            <section className={`${b.tarjeta} ${b.aprobado}`}>
              <div className={b.marca}>
                <span className={b.palomita} aria-hidden="true">
                  ✓
                </span>
                <span className={b.confeti} aria-hidden="true">
                  {CONFETI.map((c, i) => (
                    <i
                      key={i}
                      style={
                        {
                          '--x': `${c.x}px`,
                          '--y': `${c.y}px`,
                          '--giro': `${c.giro}deg`,
                          background: c.color,
                          borderRadius: c.redondo ? '50%' : '2px',
                          width: c.redondo ? 8 : i % 2 ? 12 : 6,
                          height: c.redondo ? 8 : i % 2 ? 6 : 12,
                          animationDelay: `${((i * 5) % 9) * 35}ms`,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </span>
              </div>
              <h1>¡Tu negocio fue aprobado!</h1>
              <p className={b.atenuado}>
                Ya tienes acceso a tu panel. Completa estos pasos y tu negocio aparecerá en las
                búsquedas.
              </p>
            </section>

            <div className={b.pasos}>
              {PASOS.map((p, i) => (
                <section
                  key={p.titulo}
                  className={b.tarjeta}
                  style={{ animationDelay: `${120 + i * 60}ms` }}
                >
                  <h2>{p.titulo}</h2>
                  <p className={b.atenuado}>{p.texto}</p>
                  <Link className={i === 1 ? b.botonOscuro : b.botonContorno} to={p.href}>
                    {p.boton}
                  </Link>
                </section>
              ))}
            </div>

            <div className={b.pie}>
              <Link className={b.botonOscuro} to="/proveedor">
                Ir a mi panel
              </Link>
              <span className={b.atenuado}>
                Comisión de {porciento(cuotas.comision)} por reserva confirmada
              </span>
            </div>
          </div>

          <aside className={b.lateral}>
            <section className={b.tarjeta}>
              <small className={b.sobretitulo}>ASÍ APARECERÁS EN LAS BÚSQUEDAS</small>
              <h3>{negocio.nombre}</h3>
              <p className={b.atenuado}>{negocio.municipio || negocio.estado}</p>
              <p className={b.atenuado}>
                {publicados.length === 0
                  ? 'Agrega tu primer servicio para aparecer en las búsquedas'
                  : `${publicados.length} ${publicados.length === 1 ? 'servicio' : 'servicios'}${desde.length ? ` · desde ${formatMoney(Math.min(...desde), { cents: false })}` : ''}`}
              </p>
            </section>
            <section className={b.privado}>
              <strong>Tu contacto está protegido</strong>
              <span>Los clientes ven tu teléfono y WhatsApp solo después de apartar contigo.</span>
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}
