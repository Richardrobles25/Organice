import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'

// RF-063 · "Apártalo junto con… y ahorra 10 %": los paquetes que armó el proveedor con sus otros
// servicios. Aquí solo se avisa; se eligen en la pantalla de apartar, ya con la fecha.

type Paquete = { servicio: string; nombre: string; descuento: number }

export function Paquetes({ servicio, className }: { servicio: string; className?: string }) {
  const { client } = useAuth()
  const [paquetes, setPaquetes] = useState<Paquete[]>([])
  useEffect(() => {
    let activo = true
    client.rpc('paquetes_del_servicio', { p_servicio: servicio }).then(
      ({ data }) => activo && setPaquetes(Array.isArray(data) ? (data as Paquete[]) : []),
      // Si falla, la ficha se ve igual sin el aviso.
      () => {},
    )
    return () => {
      activo = false
    }
  }, [client, servicio])

  if (!paquetes.length) return null
  return (
    <section className={className} aria-labelledby="paquetes">
      <h2 id="paquetes">Apártalo junto y ahorra</h2>
      {paquetes.map((p) => (
        <p key={p.servicio}>
          Junto con <strong>{p.nombre}</strong> ahorras {p.descuento} % en los dos.
        </p>
      ))}
      <p>Lo agregas al apartar tu fecha.</p>
    </section>
  )
}
