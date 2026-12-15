import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { cambiarCoordinacion, leerCoordinacion } from '@/features/bookings/api'
import s from '@/features/bookings/Reservas.module.css'

// RF-125 · El cliente decide si los proveedores de su fiesta se ven entre ellos. Encendido por
// defecto.

export function Coordinacion({ evento }: { evento: string }) {
  const { client } = useAuth()
  const [deja, setDeja] = useState<boolean>()
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    let vigente = true
    leerCoordinacion(client, evento).then(
      (v) => vigente && setDeja(v),
      () => {},
    )
    return () => {
      vigente = false
    }
  }, [client, evento])

  // Sin saber cómo está, no se enseña: un interruptor equivocado engaña.
  if (deja === undefined) return null

  async function cambiar(nuevo: boolean) {
    // Un toque a la vez. No se usa `disabled`: con el teclado se perdería el lugar en la página.
    if (guardando) return
    setDeja(nuevo)
    setGuardando(true)
    setError(false)
    try {
      await cambiarCoordinacion(client, evento, nuevo)
    } catch {
      setDeja(!nuevo)
      setError(true)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className={s.tarjeta} aria-labelledby="coordinacion">
      <h2 id="coordinacion">Coordinación</h2>
      <label className={s.interruptor}>
        Dejar que mis proveedores se coordinen entre ellos
        <input
          type="checkbox"
          role="switch"
          checked={deja}
          aria-busy={guardando}
          aria-describedby="coordinacion-nota"
          onChange={(e) => void cambiar(e.target.checked)}
        />
        <span aria-hidden="true" />
      </label>
      <p className={s.nota} id="coordinacion-nota">
        Cada proveedor ve qué otros negocios van a tu fiesta, a qué hora, en qué salón y cuántos
        invitados son. Nunca ven precios ni lo que pagaste.
      </p>
      {error && (
        <p className={s.nota} role="alert">
          No pudimos guardar el cambio. Inténtalo de nuevo.
        </p>
      )}
    </section>
  )
}
