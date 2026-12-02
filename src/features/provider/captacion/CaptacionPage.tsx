import { useRef } from 'react'
import { Link, useNavigate } from 'react-router'
import { esCuentaProveedor, useAuth } from '@/features/auth'
import { fotoRegistro } from '@/features/auth/assets/fotos'
import { AppHeader, BottomNav, Button } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import bell from './assets/bell.svg'
import cal from './assets/cal.svg'
import card from './assets/card.svg'
import chat from './assets/chat.svg'
import chatChico from './assets/chat-chico.svg'
import check from './assets/check.svg'
import checkBlanco from './assets/check-blanco.svg'
import clock from './assets/clock.svg'
import home from './assets/home.svg'
import image from './assets/image.svg'
import imageChico from './assets/image-chico.svg'
import info from './assets/info.svg'
import music from './assets/music.svg'
import shield from './assets/shield.svg'
import shieldBlanco from './assets/shield-blanco.svg'
import sparkle from './assets/sparkle.svg'
import star from './assets/star.svg'
import starChico from './assets/star-chico.svg'
import store from './assets/store.svg'
import styles from './Captacion.module.css'

// Bloque B1 · Página para proveedores (Figma · "Soy proveedor · página de captación"). Explica qué
// gana un negocio con ORGANICE y desde aquí se da de alta (RF-056).
//
// Textos corregidos respecto al Figma para cumplir CLAUDE.md: la reserva es instantánea (el
// proveedor no acepta ni rechaza), el anticipo es del 20 al 50 % con mínimo de $500 y todo el pago
// pasa por la app.

const PASOS = [
  { titulo: 'Registra tu negocio', texto: 'Cuéntanos qué ofreces y sube tus documentos.' },
  { titulo: 'Arma tu perfil', texto: 'Fotos, servicios, precios y calendario.' },
  {
    titulo: 'Recibe reservas',
    texto:
      'Si la fecha está libre, el cliente aparta con su anticipo y la reserva queda confirmada.',
  },
  { titulo: 'Cobra tu dinero', texto: 'La pasarela te deposita 24 a 48 horas después del evento.' },
]

const INCLUYE = [
  {
    icono: cal,
    titulo: 'Calendario sin dobles reservas',
    texto: 'Lo vendido en la app se bloquea solo, y tú bloqueas lo que vendes por fuera.',
  },
  {
    icono: chat,
    titulo: 'Cotizaciones desde el chat',
    texto: 'Responde dudas y envía tu cotización al cliente sin salir de la conversación.',
  },
  {
    icono: card,
    titulo: 'Cobro con anticipo',
    texto: 'El cliente aparta con un anticipo reembolsable y tú recibes el pago directo.',
  },
  {
    icono: image,
    titulo: 'Perfil y galería',
    texto: 'Muestra tus fotos, servicios y precios tal como los verá el cliente.',
  },
  {
    icono: check,
    titulo: 'Reservas sin perseguir a nadie',
    texto:
      'Se confirman solas con el anticipo pagado y te llega el aviso con el detalle del evento.',
  },
  {
    icono: star,
    titulo: 'Reseñas verificadas',
    texto: 'Solo opinan quienes reservaron contigo por la app.',
  },
]

const TIPOS = [
  { icono: store, nombre: 'Salones' },
  { icono: chatChico, nombre: 'Catering' },
  { icono: music, nombre: 'Espectáculos' },
  { icono: home, nombre: 'Mobiliario' },
  { icono: sparkle, nombre: 'Decoración' },
  { icono: imageChico, nombre: 'Fotografía' },
  { icono: starChico, nombre: 'Pastelería' },
]

const BENEFICIOS = [
  'Perfil, galería y catálogo',
  'Calendario con turnos y sincronización',
  'Reservas con anticipo reembolsable',
  'Pago 24 a 48 h después del evento',
]

// Ejemplo del Figma: boda con salón, DJ, decoración y meseros. El anticipo mínimo es el 20 %.
const TOTAL = 27900
const COMISION = Math.round(TOTAL * 0.07)
const ANTICIPO = Math.max(500, Math.round(TOTAL * 0.2))

const PREGUNTAS = [
  {
    pregunta: '¿Cuánto tardan en aprobar mi negocio?',
    respuesta: 'Revisamos tus documentos en 24 a 48 horas y te avisamos por correo y WhatsApp.',
  },
  {
    pregunta: '¿Cuándo recibo mi dinero?',
    respuesta:
      'La pasarela te deposita tu parte 24 a 48 horas después del evento, ya sin la comisión. ORGANICE nunca retiene tu dinero.',
  },
  {
    pregunta: '¿Qué pasa si vendo una fecha fuera de ORGANICE?',
    respuesta:
      'Bloquéala en tu calendario (o sincroniza tu Google Calendar) y nadie podrá apartarla en la app. Así tu calendario nunca miente.',
  },
]

export function CaptacionPage() {
  const { client, session, loading } = useAuth()
  const navigate = useNavigate()
  const aviso = useRef<HTMLDialogElement>(null)

  /** "Registrar mi negocio": crea la cuenta, sigue con el registro o explica que hace falta otra. */
  function registrar() {
    if (!session) return navigate('/registro?tipo=proveedor')
    if (esCuentaProveedor(session)) return navigate('/proveedor/registro')
    aviso.current?.showModal()
  }

  async function cambiarDeCuenta() {
    await client.auth.signOut()
    navigate('/registro?tipo=proveedor')
  }

  const botonRegistrar = (claro = false) => (
    <Button variant={claro ? 'claro' : 'primary'} onClick={registrar}>
      Registrar mi negocio
    </Button>
  )

  return (
    <div className={styles.pagina}>
      <AppHeader
        links={[
          { label: 'Explorar', href: '/' },
          { label: 'Armar mi fiesta', href: '/armar' },
        ]}
        guest={!loading && !session}
        account={
          session
            ? {
                name:
                  (session.user.user_metadata as { full_name?: string }).full_name ||
                  session.user.email ||
                  'Mi cuenta',
                onSignOut: () => void client.auth.signOut(),
              }
            : undefined
        }
      />

      <main>
        <section className={styles.hero}>
          <div className={styles.columna}>
            <p className={styles.etiqueta}>
              <span className={styles.punto} aria-hidden="true" />
              Para proveedores · salones, catering, música y más
            </p>
            <h1>Llena tu calendario con fiestas que sí van a ocurrir</h1>
            <p className={styles.subtitulo}>
              Publica tu negocio, recibe reservas con anticipo y cobra directo a tu cuenta. Tu
              calendario se actualiza solo y nadie puede apartar una fecha que ya vendiste.
            </p>
            <div className={styles.botones}>
              {botonRegistrar()}
              <a href="#como-funciona" className={styles.botonContorno}>
                Ver cómo funciona
              </a>
            </div>
            <ul className={styles.garantias}>
              <li>
                <img src={shield} alt="" width={16} height={16} />
                Sin costo de registro
              </li>
              <li>
                <img src={clock} alt="" width={16} height={16} />
                Aprobación en 24 a 48 horas
              </li>
            </ul>
          </div>

          <div className={styles.collage}>
            <img
              className={styles.foto}
              src={fotoRegistro.src}
              alt="Salón de fiestas montado para una boda"
            />
            <div className={`${styles.flotante} ${styles.flotanteArriba}`}>
              <span className={styles.flotanteIcono}>
                <img src={shieldBlanco} alt="" width={18} height={18} />
              </span>
              <span>
                <strong>Sin dobles reservas</strong>
                Tu calendario siempre al día
              </span>
            </div>
            <div className={`${styles.flotante} ${styles.flotanteAbajo}`}>
              <span className={styles.flotanteIcono}>
                <img src={bell} alt="" width={18} height={18} />
              </span>
              <span>
                <strong>Nueva reserva · dom 14 feb</strong>
                Anticipo recibido {formatMoney(ANTICIPO, { cents: false })}
              </span>
            </div>
          </div>
        </section>

        <section className={styles.seccion} aria-label="ORGANICE en cifras">
          <div className={styles.cifras}>
            <div className={styles.tarjeta}>
              <strong>7%</strong>
              <span>de comisión solo por reserva confirmada</span>
            </div>
            <div className={styles.tarjeta}>
              <strong>20–50%</strong>
              <span>de anticipo que tú decides, con mínimo de $500</span>
            </div>
            <div className={styles.tarjeta}>
              <strong>24–48 h</strong>
              <span>después del evento recibes tu pago</span>
            </div>
          </div>
        </section>

        <section className={styles.seccion} id="como-funciona" aria-labelledby="titulo-como">
          <h2 id="titulo-como">Cómo funciona</h2>
          <p className={styles.bajada}>Cuatro pasos desde tu registro hasta tu primer cobro.</p>
          <ol className={styles.pasos}>
            {PASOS.map((p, i) => (
              <li key={p.titulo} className={styles.tarjeta}>
                <span className={styles.numero}>{i + 1}</span>
                <strong>{p.titulo}</strong>
                <span>{p.texto}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.seccion} aria-labelledby="titulo-incluye">
          <h2 id="titulo-incluye">Todo lo que necesitas en un solo panel</h2>
          <p className={styles.bajada}>
            Menos tiempo cotizando y respondiendo, más fechas vendidas.
          </p>
          <ul className={styles.incluye}>
            {INCLUYE.map((c) => (
              <li key={c.titulo} className={styles.tarjeta}>
                <span className={styles.icono}>
                  <img src={c.icono} alt="" width={20} height={20} />
                </span>
                <strong>{c.titulo}</strong>
                <span>{c.texto}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.seccion} aria-labelledby="titulo-tipos">
          <h2 id="titulo-tipos">Hay un lugar para cada tipo de negocio</h2>
          <ul className={styles.tipos}>
            {TIPOS.map((t) => (
              <li key={t.nombre}>
                <img src={t.icono} alt="" width={18} height={18} />
                {t.nombre}
              </li>
            ))}
          </ul>
        </section>

        <section className={`${styles.seccion} ${styles.precio}`} aria-label="Cuánto cuesta">
          <div className={styles.plan}>
            <p className={styles.sobretitulo}>PAGA SOLO CUANDO VENDES</p>
            <p className={styles.porcentaje}>
              <strong>7%</strong> por reserva confirmada
            </p>
            <p>Sin mensualidad ni costo de registro. Si no vendes, no pagas.</p>
            <ul>
              {BENEFICIOS.map((b) => (
                <li key={b}>
                  <img src={checkBlanco} alt="" width={16} height={16} />
                  {b}
                </li>
              ))}
            </ul>
            {botonRegistrar(true)}
          </div>

          <div className={`${styles.tarjeta} ${styles.ejemplo}`}>
            <h3>Un ejemplo con números reales</h3>
            <p className={styles.bajada}>
              Así se vería una boda con salón, DJ, decoración y meseros.
            </p>
            <dl>
              <div>
                <dt>Total del evento</dt>
                <dd>{formatMoney(TOTAL, { cents: false })}</dd>
              </div>
              <div>
                <dt>Comisión ORGANICE (7%)</dt>
                <dd>− {formatMoney(COMISION, { cents: false })}</dd>
              </div>
              <div className={styles.recibes}>
                <dt>Tú recibes</dt>
                <dd>{formatMoney(TOTAL - COMISION, { cents: false })}</dd>
              </div>
            </dl>
            <div className={styles.nota}>
              <img src={info} alt="" width={16} height={16} />
              <p>
                <strong>El anticipo llega primero</strong>
                El cliente aparta con {formatMoney(ANTICIPO, { cents: false })} (20 %) y el resto lo
                paga por la app antes del evento.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.seccion} aria-labelledby="titulo-preguntas">
          <h2 id="titulo-preguntas">Preguntas frecuentes</h2>
          <div className={`${styles.tarjeta} ${styles.preguntas}`}>
            {PREGUNTAS.map((p, i) => (
              <details key={p.pregunta} open={i === 0}>
                <summary>{p.pregunta}</summary>
                <p>{p.respuesta}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={`${styles.seccion} ${styles.cierre}`}>
          <div>
            <h2>Empieza hoy y aprueba tu negocio esta semana</h2>
            <p>
              Registrarte toma 10 minutos. Necesitarás tu INE, comprobante de domicilio y datos
              fiscales.
            </p>
          </div>
          {botonRegistrar(true)}
        </section>
      </main>

      <footer className={styles.pie}>
        <span>© 2026 ORGANICE. Todos los derechos reservados.</span>
        <span>
          <Link to="/terminos">Términos</Link> · <Link to="/privacidad">Aviso de privacidad</Link> ·{' '}
          <Link to="/ayuda">Ayuda</Link>
        </span>
      </footer>

      <dialog ref={aviso} className={styles.aviso} aria-labelledby="titulo-aviso">
        <h2 id="titulo-aviso">Tu negocio necesita su propia cuenta</h2>
        <p>
          Estás dentro con tu cuenta para organizar fiestas. Para registrar tu negocio crea una
          cuenta de proveedor con otro correo; la de organizador sigue igual.
        </p>
        <div className={styles.avisoBotones}>
          <Button variant="secondary" onClick={() => aviso.current?.close()}>
            Cancelar
          </Button>
          <Button onClick={() => void cambiarDeCuenta()}>
            Cerrar sesión y registrar mi negocio
          </Button>
        </div>
      </dialog>

      <BottomNav
        tabs={[
          { label: 'Explorar', href: '/', icon: 'search' },
          { label: 'Favoritos', href: '/favoritos', icon: 'heart' },
          { label: 'Reservas', href: '/reservas', icon: 'calendar' },
          { label: 'Perfil', href: '/cuenta', icon: 'user' },
        ]}
      />
    </div>
  )
}
