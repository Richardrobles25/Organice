// Partes de la ficha que ya están en el Figma pero todavía no funcionan: se ven, no hacen nada.
// Los datos inventados llevan la etiqueta "Ejemplo" y solo salen en local (ver ejemplos.ts).
// Cada bloque que llegue reemplaza la suya.
import { useState } from 'react'
import { useFavoritos, type Negocio } from '@/features/favorites'
import { Button, Checkbox, Icon } from '@/shared/components'
import type { Foto } from './api'
import { verEjemplos } from './ejemplos'
import s from './ficha.module.css'

export function Ejemplo() {
  return <span className={s.ejemplo}>Ejemplo</span>
}

/** Compartir la ficha y guardarla en favoritos (RF-026). */
export function AccionesTitulo({ negocio }: { negocio: Negocio }) {
  const { esFavorito, alternar } = useFavoritos()
  const [copiado, setCopiado] = useState(false)
  const guardado = esFavorito(negocio.id)

  const compartir = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: negocio.name, url: location.href })
        return
      }
      await navigator.clipboard.writeText(location.href)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      // Se cerró la hoja de compartir o el navegador no deja copiar: no pasa nada.
    }
  }

  return (
    <div className={s.acciones}>
      <button type="button" onClick={() => void compartir()}>
        <span role="status">{copiado ? 'Enlace copiado' : 'Compartir'}</span>
      </button>
      <button type="button" aria-pressed={guardado} onClick={() => alternar(negocio)}>
        <Icon name="heart" size={16} />
        {guardado ? 'Guardado' : 'Guardar'}
      </button>
    </div>
  )
}

/** Video, tour 360° (RF-022 y 023) y simulador de acomodo. */
export function ConoceElLugar({ fotos }: { fotos: Foto[] }) {
  const tarjetas = [
    ['▶', 'Video del lugar', 'Recorrido corto por el salón y el jardín.', 'Ver video'],
    ['360°', 'Tour virtual 360°', 'Camina el salón desde tu celular o computadora.', 'Abrir tour'],
    ['2D', 'Simulador de acomodo', 'Prueba mesas, pista y escenario.', 'Probar simulador'],
  ]
  return (
    <section className={s.caja}>
      <h2>
        Conoce el lugar <Ejemplo />
      </h2>
      <p>Mira cómo es antes de visitarlo.</p>
      <ul className={s.tour}>
        {tarjetas.map(([marca, titulo, texto, boton], i) => (
          <li key={titulo}>
            <span className={s.miniatura}>
              {fotos.length > 0 && <img src={fotos[i % fotos.length].url} alt="" loading="lazy" />}
              <span aria-hidden="true">{marca}</span>
            </span>
            <strong>{titulo}</strong>
            <p>{texto}</p>
            <Button variant="secondary">{boton}</Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const EXTRAS = [
  ['Meseros', 'Hasta 6 meseros para atender a tus invitados.', '+$3,600'],
  ['Barra de bebidas', 'Barra con bartender por 4 horas. Bebidas aparte.', '+$4,800'],
  ['DJ y sonido', 'Equipo de audio, luces y DJ durante 5 horas.', '+$5,500'],
  ['Decoración de mesas', 'Centros de mesa y mantelería a elegir.', '+$2,800'],
  ['Hora extra', 'Una hora más de uso del salón.', '+$1,500'],
]

export function ServiciosExtra() {
  return (
    <section className={s.caja}>
      <h2>
        Servicios extra <Ejemplo />
      </h2>
      <p>Marca los que quieras sumar a tu reserva.</p>
      <ul className={s.extras}>
        {EXTRAS.map(([nombre, texto, precio]) => (
          <li key={nombre}>
            <Checkbox>
              <strong>{nombre}</strong>
              <span>{texto}</span>
            </Checkbox>
            <span className={s.extraPrecio}>{precio}</span>
            <button type="button" className={s.pildora}>
              Ver detalles
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const RESENAS = [
  [
    'Andrea M.',
    'XV años',
    'El jardín se vio hermoso y el equipo estuvo al pendiente toda la noche.',
  ],
  [
    'Luis H.',
    'boda',
    'Muy buen lugar para 180 invitados. Estacionamiento amplio y personal amable.',
  ],
]

export function Resenas() {
  return (
    <section className={s.caja}>
      <h2>
        Reseñas <Ejemplo />
      </h2>
      <p>Solo opinan clientes que apartaron por ORGANICE.</p>
      <div className={s.resenas}>
        <div>
          <p className={s.promedio}>
            <strong>4.9</strong> de 5 · 28 reseñas
          </p>
          {[88, 9, 3, 0, 0].map((pct, i) => (
            <p key={i} className={s.barra}>
              <span>{5 - i}</span>
              <meter min={0} max={100} value={pct} aria-label={`${5 - i} estrellas`} />
              <span>{pct}%</span>
            </p>
          ))}
        </div>
        <ul>
          {RESENAS.map(([nombre, evento, texto]) => (
            <li key={nombre}>
              <strong>{nombre}</strong> <span>· {evento} · ★ 5.0</span>
              <p>{texto}</p>
              <button type="button" className={s.enlace}>
                Reportar reseña
              </button>
            </li>
          ))}
          <li>
            <Button variant="secondary">Ver las 28 reseñas</Button>
          </li>
        </ul>
      </div>
    </section>
  )
}

/** Chat (A5) y comparador (A4). */
export function Organizador({ nombre }: { nombre: string }) {
  return (
    <>
      <section className={`${s.caja} ${s.organizador}`}>
        <span className={s.sobre}>Organizado por</span>
        <h2>{nombre}</h2>
        {verEjemplos() && (
          <p>
            58 eventos realizados · responde en menos de 1 hora. <Ejemplo />
          </p>
        )}
        <Button fullWidth>Enviar mensaje por el chat</Button>
      </section>
      <section className={s.caja}>
        <Checkbox>Comparar este negocio</Checkbox>
        <p className={s.nota}>Agrega hasta 3 y compáralos lado a lado.</p>
      </section>
    </>
  )
}

export function DondeQueda({ colonia }: { colonia: string | null }) {
  return (
    <section className={s.caja}>
      <h2>Dónde queda</h2>
      <p>{colonia ? `Zona ${colonia}. ` : ''}La dirección exacta se muestra al apartar.</p>
      <div className={s.mapa}>Aquí irá el mapa</div>
    </section>
  )
}

const PREGUNTAS = [
  '¿Qué incluye el precio del turno?',
  '¿Hasta qué hora puede durar el evento?',
  '¿Puedo entrar con mis propios proveedores?',
  '¿Qué pasa si llueve?',
  '¿Cuántos autos caben en el estacionamiento?',
]

export function QuePreguntar() {
  return (
    <section className={s.caja}>
      <h2>Qué preguntar al visitar</h2>
      <p>Marca lo que ya preguntaste.</p>
      <div className={s.preguntas}>
        {PREGUNTAS.map((p) => (
          <Checkbox key={p}>{p}</Checkbox>
        ))}
      </div>
      <Button fullWidth>Agendar una visita</Button>
      <Button variant="secondary" fullWidth>
        Agregar una pregunta
      </Button>
    </section>
  )
}

const FRECUENTES = [
  ['¿Puedo llevar mi propia comida o bebida?', 'Sí, con un cargo de descorche.'],
  ['¿Hasta qué hora puede durar el evento?', 'Hasta las 2:00 en el turno de noche.'],
  ['¿Hay costo por hora extra?', 'Sí, se cobra por cada hora adicional.'],
  ['¿Puedo visitar antes de apartar?', 'Sí, agendando una visita.'],
  ['¿Cómo recibo el contacto?', 'El teléfono y el WhatsApp aparecen al apartar con anticipo.'],
]

export function Frecuentes() {
  const [abierta, setAbierta] = useState(0)
  return (
    <section className={s.caja}>
      <h2>
        Preguntas frecuentes <Ejemplo />
      </h2>
      {FRECUENTES.map(([pregunta, respuesta], i) => (
        <div key={pregunta} className={s.frecuente}>
          <button
            type="button"
            aria-expanded={abierta === i}
            onClick={() => setAbierta(abierta === i ? -1 : i)}
          >
            {pregunta}
            <span aria-hidden="true">{abierta === i ? '⌃' : '⌄'}</span>
          </button>
          {abierta === i && <p>{respuesta}</p>}
        </div>
      ))}
    </section>
  )
}
