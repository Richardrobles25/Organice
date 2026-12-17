import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/components'
import { abrirRostro, subirRostro } from './api'
import { Cabeza } from './Cabeza'
import { Grabadora } from './Grabadora'
import type { Movimiento } from './guia'
import s from './Rostro.module.css'

// Bloque B1 · RF-057 · Lo que abre el QR en el teléfono: solo la cámara, sin iniciar sesión. El código
// va después del `#`, así no llega a los registros de ningún servidor.

type Estado =
  | { paso: 'abriendo' }
  | { paso: 'falla'; texto: string }
  | { paso: 'inicio' | 'grabar' | 'listo'; negocio: string; movimientos: Movimiento[] }

export function RostroTelefonoPage() {
  const { client } = useAuth()
  const [token] = useState(() => window.location.hash.slice(1))
  const [estado, setEstado] = useState<Estado>({ paso: 'abriendo' })

  useEffect(() => {
    let vigente = true
    abrirRostro(client, token).then(
      (r) => vigente && setEstado({ paso: 'inicio', ...r }),
      (e: { code?: string; message?: string }) =>
        vigente &&
        setEstado({
          paso: 'falla',
          texto:
            e.code === 'P0002' && e.message
              ? `${e.message}.`
              : 'No pudimos abrir el código. Revisa tu internet y vuelve a escanearlo.',
        }),
    )
    return () => {
      vigente = false
    }
  }, [client, token])

  // El detector pesa: se baja mientras la persona lee, para que la cámara abra lista.
  const listo = estado.paso === 'inicio'
  useEffect(() => {
    if (listo) void import('./caras').then((m) => m.cargarCaras()).catch(() => {})
  }, [listo])

  return (
    <main className={s.telefono}>
      <div className={s.hoja}>
        {estado.paso === 'abriendo' && <p aria-busy="true">Abriendo…</p>}
        {estado.paso === 'falla' && (
          <>
            <h1>Este código no sirve</h1>
            <p role="alert">{estado.texto}</p>
          </>
        )}
        {estado.paso === 'inicio' && (
          <>
            <h1>Graba un video corto de tu cara</h1>
            <div className={s.muestra}>
              <Cabeza gesto="muestra" />
            </div>
            <p>
              Es para el registro de <strong>{estado.negocio}</strong> en ORGANICE. Debe grabarlo la
              persona que sale en la identificación y que dio su permiso.
            </p>
            <ul className={s.puntos}>
              <li>Busca un lugar con luz, sin lentes oscuros ni gorra.</li>
              <li>
                Pon tu cara en el círculo y voltea a donde voltee la cabeza, hasta que se pinte de
                verde.
              </li>
              <li>Si tu teléfono pregunta, deja que use la cámara. No graba sonido.</li>
            </ul>
            <Button fullWidth onClick={() => setEstado({ ...estado, paso: 'grabar' })}>
              Abrir la cámara
            </Button>
          </>
        )}
        {estado.paso === 'grabar' && (
          <Grabadora
            movimientos={estado.movimientos}
            alUsar={async (video) => {
              await subirRostro(client, token, video)
              setEstado({ ...estado, paso: 'listo' })
            }}
          />
        )}
        {estado.paso === 'listo' && (
          <>
            <h1>Listo, ya lo recibimos</h1>
            <p role="status">
              Puedes cerrar esta página y seguir con tu registro en la computadora.
            </p>
          </>
        )}
      </div>
    </main>
  )
}
