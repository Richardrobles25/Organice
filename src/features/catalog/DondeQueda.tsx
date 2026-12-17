import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { direccionSalon } from './api'
import s from './ficha.module.css'

// RF-020 · Los salones enseñan su dirección completa; los demás servicios, solo la zona (la
// dirección de un DJ o un banquete puede ser su casa). El mapa llega con RF-038.

export function DondeQueda({
  servicio,
  categoria,
  colonia,
}: {
  servicio: string
  categoria: string
  colonia: string | null
}) {
  const { client } = useAuth()
  const salon = categoria === 'salones'
  const [direccion, setDireccion] = useState<string | null>()
  useEffect(() => {
    if (!salon) return
    let vigente = true
    direccionSalon(client, servicio).then(
      (d) => vigente && setDireccion(d),
      () => vigente && setDireccion(null),
    )
    return () => {
      vigente = false
    }
  }, [client, servicio, salon])

  return (
    <section className={s.caja}>
      <h2>Dónde queda</h2>
      {direccion ? (
        <p>
          {direccion}{' '}
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`}
            target="_blank"
            rel="noreferrer"
          >
            Cómo llegar
          </a>
        </p>
      ) : (
        (!salon || direccion === null) && (
          <p>
            {colonia ? `Zona ${colonia}. ` : ''}
            {salon
              ? 'El proveedor todavía no pone la dirección completa.'
              : 'La dirección exacta se muestra al apartar.'}
          </p>
        )
      )}
      <div className={s.mapa}>Aquí irá el mapa</div>
    </section>
  )
}
