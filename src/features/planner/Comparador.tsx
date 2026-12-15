import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import { agregar, type Opcion } from './api'
import s from './armador.module.css'

// Bloque A4 · RF-025 · Comparador: hasta tres opciones de la misma categoría lado a lado, todas
// libres para la fecha y el turno de la fiesta, con su precio para esa fiesta. Desde aquí se
// agregan a la fiesta; se apartan juntas en el resumen.

const dinero = (n: number) => formatMoney(n, { cents: false })
const hora = (t: string) => t.slice(0, 5)

type Props = {
  evento: string
  opciones: Opcion[]
  puesto: (servicio: string) => boolean
  alCambiar: () => Promise<void>
  alCerrar: () => void
  alQuitar: (servicio: string) => void
}

export function Comparador({ evento, opciones, puesto, alCambiar, alCerrar, alQuitar }: Props) {
  const { client } = useAuth()
  const [agregando, setAgregando] = useState<string>()
  const [error, setError] = useState(false)
  const masBarata = Math.min(...opciones.map((o) => o.total))

  const filas: { nombre: string; valor: (o: Opcion) => React.ReactNode }[] = [
    { nombre: 'Servicio', valor: (o) => o.service_name },
    {
      nombre: 'Precio para tu fiesta',
      valor: (o) => (
        <>
          <strong>{dinero(o.total)}</strong>
          {o.total === masBarata && <small className={s.etiqueta}>La más económica</small>}
        </>
      ),
    },
    { nombre: 'Anticipo para apartar', valor: (o) => dinero(o.deposit) },
    {
      nombre: 'Capacidad',
      valor: (o) => (o.capacity_max ? `Hasta ${o.capacity_max} invitados` : 'Sin límite'),
    },
    {
      nombre: 'Calificación',
      valor: (o) => (o.rating_avg ? `★ ${o.rating_avg.toFixed(1)}` : 'Sin reseñas todavía'),
    },
    {
      nombre: 'Turno',
      valor: (o) => `${o.shift_name} · ${hora(o.start_time)} a ${hora(o.end_time)}`,
    },
    { nombre: 'Zona', valor: (o) => o.colonia ?? '—' },
  ]

  async function sumar(o: Opcion) {
    setAgregando(o.service_id)
    setError(false)
    try {
      await agregar(client, evento, o)
      await alCambiar()
    } catch {
      setError(true)
    }
    setAgregando(undefined)
  }

  return (
    <section className={`${s.tarjeta} ${s.comparador}`} aria-labelledby="comparacion">
      <div className={s.comparadorCabeza}>
        <h2 id="comparacion">Comparación</h2>
        <button type="button" className={s.enlace} onClick={alCerrar}>
          Cerrar
        </button>
      </div>
      {error && <Alert type="error" title="No pudimos agregarlo. Revisa tu internet." />}
      <div className={s.comparadorTabla}>
        <table>
          <thead>
            <tr>
              <td />
              {opciones.map((o) => (
                <th key={o.service_id} scope="col">
                  {o.photo ? (
                    <img src={o.photo} alt="" loading="lazy" />
                  ) : (
                    <span className={s.sinFoto} aria-hidden="true" />
                  )}
                  <Link
                    to={`/negocio/${o.provider_slug}?${new URLSearchParams({ evento })}`}
                    className={s.comparadorNombre}
                  >
                    {o.provider_name}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.nombre}>
                <th scope="row">{f.nombre}</th>
                {opciones.map((o) => (
                  <td key={o.service_id}>{f.valor(o)}</td>
                ))}
              </tr>
            ))}
            <tr>
              <td />
              {opciones.map((o) => (
                <td key={o.service_id} className={s.comparadorAcciones}>
                  {puesto(o.service_id) ? (
                    <span className={s.etiqueta}>✓ En tu fiesta</span>
                  ) : (
                    <Button
                      loading={agregando === o.service_id}
                      disabled={agregando !== undefined}
                      onClick={() => void sumar(o)}
                      aria-label={`Agregar ${o.provider_name} a mi fiesta`}
                    >
                      Agregar
                    </Button>
                  )}
                  <button
                    type="button"
                    className={s.enlace}
                    onClick={() => alQuitar(o.service_id)}
                    aria-label={`Quitar ${o.provider_name} de la comparación`}
                  >
                    Quitar
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  )
}
