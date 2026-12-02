import iconoCalendario from './assets/icono-calendario.svg'
import iconoCorreo from './assets/icono-correo.svg'
import iconoCandado from './assets/icono-candado.svg'
import iconoLlave from './assets/icono-llave.svg'
import iconoRelojChico from './assets/icono-reloj-chico.svg'
import iconoCorazon from './assets/icono-corazon.svg'
import iconoMensaje from './assets/icono-mensaje.svg'
import styles from './Tarjetas.module.css'

// Tarjetas sobre la foto de las pantallas de acceso (Figma · Cuenta y acceso).

export { TarjetaTestimonio } from './TarjetaTestimonio'

const BENEFICIOS = [
  {
    icono: iconoCalendario,
    titulo: 'Tus reservas y pagos',
    texto: 'Estado, comprobantes y saldo pendiente.',
  },
  { icono: iconoCorazon, titulo: 'Tus favoritos', texto: 'Los salones y servicios que guardaste.' },
  {
    icono: iconoMensaje,
    titulo: 'Tus chats con proveedores',
    texto: 'Conversaciones y cotizaciones.',
  },
]

const PASOS_NEGOCIO = [
  { icono: iconoCorreo, titulo: 'Crea tu cuenta', texto: 'Y confirma tu correo con un clic.' },
  {
    icono: iconoMensaje,
    titulo: 'Cuéntanos de tu negocio',
    texto: 'Qué ofreces, dónde estás y tus documentos.',
  },
  { icono: iconoRelojChico, titulo: 'Revisamos tu solicitud', texto: 'Tarda de 24 a 48 horas.' },
  {
    icono: iconoCalendario,
    titulo: 'Publica y recibe reservas',
    texto: 'Cada cliente llega con su anticipo pagado.',
  },
]

/** Registro de negocio: lo que sigue para publicarse (en lugar de reseñas de clientes). */
export function TarjetaNegocio() {
  return (
    <>
      <p className={styles.etiqueta}>PARA TU NEGOCIO</p>
      <p className={styles.tituloTarjeta}>Registrarte toma 10 minutos</p>
      <ul className={styles.lista}>
        {PASOS_NEGOCIO.map((b) => (
          <li key={b.titulo}>
            <span className={styles.icono}>
              <img src={b.icono} alt="" width={22} height={22} />
            </span>
            <span className={styles.textos}>
              <strong>{b.titulo}</strong>
              <span>{b.texto}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

const MOTIVOS_BLOQUEO = [
  {
    icono: iconoCandado,
    titulo: 'Detectamos 5 intentos fallidos',
    texto: 'Puede ser alguien más intentando entrar.',
  },
  {
    icono: iconoRelojChico,
    titulo: 'Se desbloquea sola',
    texto: 'En 15 minutos podrás intentar de nuevo.',
  },
  {
    icono: iconoLlave,
    titulo: 'O recupera tu contraseña',
    texto: 'Con un enlace seguro a tu correo.',
  },
]

/** Inicio de sesión bloqueado (RF-006): por qué y qué puede hacer. */
export function TarjetaBloqueo() {
  return (
    <>
      <p className={styles.etiqueta}>POR QUÉ BLOQUEAMOS TU ACCESO</p>
      <p className={styles.tituloTarjeta}>Cuidamos tu cuenta</p>
      <ul className={styles.lista}>
        {MOTIVOS_BLOQUEO.map((b) => (
          <li key={b.titulo}>
            <span className={styles.icono}>
              <img src={b.icono} alt="" width={22} height={22} />
            </span>
            <span className={styles.textos}>
              <strong>{b.titulo}</strong>
              <span>{b.texto}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Inicio de sesión: lo que tiene la persona al entrar. */
export function TarjetaBeneficios() {
  return (
    <>
      <p className={styles.etiqueta}>AL INICIAR SESIÓN TIENES</p>
      <p className={styles.tituloTarjeta}>Todo tu evento en un solo lugar</p>
      <ul className={styles.lista}>
        {BENEFICIOS.map((b) => (
          <li key={b.titulo}>
            <span className={styles.icono}>
              <img src={b.icono} alt="" width={22} height={22} />
            </span>
            <span className={styles.textos}>
              <strong>{b.titulo}</strong>
              <span>{b.texto}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

const PROTECCIONES = [
  'Enlace de un solo uso',
  'Vence en 1 hora',
  'Cerramos tus otras sesiones al cambiarla',
]

/** Recuperar contraseña: cómo se protege la cuenta. */
export function TarjetaProteccion() {
  return (
    <>
      <p className={styles.etiqueta}>TU CUENTA, PROTEGIDA</p>
      <p className={styles.tituloProteccion}>Recuperarla toma menos de un minuto</p>
      <ul className={styles.protecciones}>
        {PROTECCIONES.map((texto) => (
          <li key={texto}>
            <span className={styles.palomita} aria-hidden="true">
              ✓
            </span>
            {texto}
          </li>
        ))}
      </ul>
    </>
  )
}

const PASOS = ['Crear tu cuenta', 'Verificar tu correo', 'Empezar a apartar']

/** Verificar correo: en qué paso va la persona (1, 2 o 3). */
export function TarjetaAvance({ paso }: { paso: 1 | 2 | 3 }) {
  return (
    <>
      <p className={styles.etiqueta}>TU AVANCE</p>
      <ol className={styles.pasos}>
        {PASOS.map((titulo, i) => {
          const n = i + 1
          const estado = n < paso ? 'listo' : n === paso ? 'actual' : 'siguiente'
          return (
            <li
              key={titulo}
              data-estado={estado}
              aria-current={estado === 'actual' ? 'step' : undefined}
            >
              <span className={styles.numero}>{estado === 'listo' ? '✓' : n}</span>
              <span className={styles.textos}>
                <strong>{titulo}</strong>
                <span>
                  {estado === 'listo' ? 'Listo' : estado === 'actual' ? 'Estás aquí' : 'Sigue'}
                </span>
              </span>
            </li>
          )
        })}
      </ol>
    </>
  )
}
