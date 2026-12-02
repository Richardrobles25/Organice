import { useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthProvider'
import avatar from './assets/avatar.svg'
import puntoVerde from './assets/punto-verde.svg'
import { cargarTestimonios, type Testimonio } from './testimonios'
import styles from './Tarjetas.module.css'

/** Milisegundos por letra al "escribir" la reseña. */
export const MS_POR_LETRA = 28
/** Tiempo para leer la reseña ya escrita antes de pasar a la siguiente. */
export const LECTURA_MS = 6000

const sinMovimiento = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

/**
 * Registro: reseñas de quienes ya apartaron. Entra parte por parte, escribe la reseña letra por
 * letra y, ya escrita, deja 6 s para leerla antes de pasar a la siguiente. Se pausa con el cursor
 * encima, al enfocarla, en otra pestaña o con su botón (WCAG 2.2.2).
 */
export function TarjetaTestimonio({
  cargar = cargarTestimonios,
}: {
  cargar?: typeof cargarTestimonios
}) {
  const { client } = useAuth()
  const [lista, setLista] = useState<Testimonio[] | null>(null)
  const [indice, setIndice] = useState(0)
  const [letras, setLetras] = useState(0)
  const [encima, setEncima] = useState(false)
  const [detenida, setDetenida] = useState(false)
  const [oculta, setOculta] = useState(false)
  const pausada = encima || detenida || oculta
  // Lo que falta del tiempo de lectura: al pausar y seguir, continúa donde iba (igual que la barra).
  const lectura = useRef({ indice: -1, restante: LECTURA_MS })

  useEffect(() => {
    let vigente = true
    cargar(client).then((l) => vigente && setLista(l))
    return () => {
      vigente = false
    }
  }, [cargar, client])

  useEffect(() => {
    const revisar = () => setOculta(document.hidden)
    document.addEventListener('visibilitychange', revisar)
    return () => document.removeEventListener('visibilitychange', revisar)
  }, [])

  const actual = lista?.[indice]
  const total = actual?.texto.length ?? 0
  // Quien pidió "Reducir movimiento" la ve completa de una vez.
  const [quieta] = useState(sinMovimiento)
  const visibles = quieta ? total : Math.min(letras, total)
  const escrita = visibles >= total

  // Escribe una letra a la vez; la primera espera a que entren las demás partes.
  useEffect(() => {
    if (!actual || escrita || pausada) return
    const t = setTimeout(() => setLetras((n) => n + 1), letras === 0 ? 900 : MS_POR_LETRA)
    return () => clearTimeout(t)
  }, [actual, escrita, pausada, letras])

  // Ya escrita: tiempo de lectura y luego la siguiente. Cada reseña empieza con sus 6 s completos;
  // si se pausa, sigue con lo que le faltaba (igual que la barra del punto).
  useEffect(() => {
    if (!lista || lista.length < 2 || !escrita || pausada) return
    if (lectura.current.indice !== indice) lectura.current = { indice, restante: LECTURA_MS }
    const inicio = Date.now()
    let disparado = false
    const t = setTimeout(() => {
      disparado = true
      setIndice((i) => (i + 1) % lista.length)
      setLetras(0)
    }, lectura.current.restante)
    return () => {
      clearTimeout(t)
      if (!disparado) {
        lectura.current.restante = Math.max(0, lectura.current.restante - (Date.now() - inicio))
      }
    }
  }, [lista, escrita, pausada, indice])

  function ir(n: number) {
    lectura.current = { indice: -1, restante: LECTURA_MS }
    setIndice(n)
    setLetras(0)
  }

  if (!lista || !actual) {
    return (
      <>
        <p className={styles.etiqueta}>LO QUE DICEN QUIENES YA APARTARON</p>
        <div className={styles.testimonioCargando} aria-hidden="true" />
      </>
    )
  }

  return (
    <div
      className={styles.testimonio}
      onMouseEnter={() => setEncima(true)}
      onMouseLeave={() => setEncima(false)}
      onFocus={() => setEncima(true)}
      onBlur={() => setEncima(false)}
    >
      <p className={styles.etiqueta}>LO QUE DICEN QUIENES YA APARTARON</p>

      {/* `key`: con cada reseña nueva, su contenido vuelve a entrar parte por parte. */}
      <div key={actual.id} className={styles.resena}>
        <p className={styles.estrellas} aria-label={`${actual.rating} de 5 estrellas`}>
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} data-llena={i < actual.rating || undefined} aria-hidden="true">
              ★
            </span>
          ))}
          <b aria-hidden="true">{actual.rating.toFixed(1)}</b>
        </p>

        <blockquote className={styles.cita}>
          <span className="solo-lectores">“{actual.texto}”</span>
          {/* Todas las reseñas, invisibles, en la misma celda: la tarjeta toma la altura de la más
              larga y no brinca mientras se escribe ni al cambiar. */}
          <span className={styles.citaMolde} aria-hidden="true">
            {lista.map((t) => (
              <span key={t.id} className={styles.citaReserva}>
                “{t.texto}”
              </span>
            ))}
            <span className={styles.citaEscrita}>
              “{actual.texto.slice(0, visibles)}
              {escrita && '”'}
              {/* Fijo mientras escribe; parpadea al terminar, hasta pasar a la siguiente. */}
              <span className={styles.cursor} data-esperando={escrita || undefined} />
            </span>
          </span>
        </blockquote>

        <div className={styles.autora}>
          <img
            className={styles.foto}
            src={actual.foto ?? avatar}
            alt=""
            width={44}
            height={44}
            loading="lazy"
          />
          <div className={styles.datos}>
            <p className={styles.nombre}>{actual.autor}</p>
            <p className={styles.detalle}>{actual.detalle}</p>
          </div>
          {actual.verificada ? (
            <p className={styles.verificada}>
              <img src={puntoVerde} alt="" width={8} height={8} />
              Reserva verificada
            </p>
          ) : (
            <p className={styles.ilustrativa}>Reseña ilustrativa</p>
          )}
        </div>
      </div>

      {lista.length > 1 && (
        <div className={styles.controles}>
          <div className={styles.puntos}>
            {lista.map((t, i) => (
              <button
                key={t.id}
                type="button"
                aria-label={`Ver reseña ${i + 1} de ${lista.length}`}
                aria-current={i === indice || undefined}
                onClick={() => ir(i)}
              >
                {/* La barra nace cuando la reseña termina de escribirse: el tiempo de lectura
                    nunca corre mientras se escribe. */}
                {i === indice && escrita && (
                  <span
                    key={actual.id}
                    className={styles.puntoTiempo}
                    data-corriendo={!pausada || undefined}
                    style={{ animationDuration: `${LECTURA_MS}ms` }}
                  />
                )}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.pausa}
            aria-label={detenida ? 'Reanudar reseñas' : 'Pausar reseñas'}
            aria-pressed={detenida}
            onClick={() => setDetenida((d) => !d)}
          >
            {detenida ? '▶' : '❚❚'}
          </button>
        </div>
      )}
    </div>
  )
}
