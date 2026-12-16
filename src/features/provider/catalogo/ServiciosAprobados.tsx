import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { AvisarCambio } from '@/features/notifications'
import { fotoChica } from '@/shared/lib/archivos'
import { Festejo } from '../inicio/Festejo'
import type { Servicio } from './api'
import { leerAprobados, marcarVistos } from './aprobados'
import styles from './Catalogo.module.css'
import a from './Asistente.module.css'

// Bloque B1 · RF-085 · "¡Tu servicio fue aprobado!" en una ventana chica sobre "Tus servicios", como la
// de bienvenida al panel. Junta en una sola felicitación todos los que se aprobaron desde la última vez.

export function ServiciosAprobados({ servicios }: { servicios: Servicio[] }) {
  const { client } = useAuth()
  const alCambiarAvisos = useContext(AvisarCambio)
  const [params, setParams] = useSearchParams()
  // Desde la campana llega el servicio en el enlace, porque ese aviso ya se marcó como leído.
  const delEnlace = params.get('aprobado')
  const [visto, setVisto] = useState<string | null>(null)
  const [ids, setIds] = useState<string[]>([])
  if (delEnlace && delEnlace !== visto) {
    setVisto(delEnlace)
    setIds([...ids, delEnlace])
  }

  useEffect(() => {
    let vigente = true
    leerAprobados(client)
      .catch(() => [])
      .then(async (avisos) => {
        if (!vigente) return
        setIds((antes) => [...antes, ...avisos.map((x) => x.servicio)])
        await marcarVistos(client, avisos)
        if (avisos.length) await alCambiarAvisos()
      })
      .catch(() => undefined)
    return () => {
      vigente = false
    }
  }, [client, alCambiarAvisos])

  // Al recargar la página no se vuelve a felicitar.
  const enEnlace = params.has('aprobado')
  useEffect(() => {
    if (enEnlace) setParams({}, { replace: true })
  }, [enEnlace, setParams])

  const aprobados = servicios.filter((s) => s.estado === 'publicado' && ids.includes(s.id))
  if (!aprobados.length) return null
  const uno = aprobados.length === 1

  return (
    <Ventana
      alCerrar={() => {
        setIds([])
        setVisto(null)
      }}
    >
      <Festejo />
      <h2 id="servicio-aprobado">
        {uno ? '¡Tu servicio fue aprobado!' : `¡Aprobamos ${aprobados.length} servicios!`}
      </h2>
      <p>
        {uno
          ? 'Ya está publicado: sale en las búsquedas y los clientes lo pueden apartar.'
          : 'Ya están publicados: salen en las búsquedas y los clientes los pueden apartar.'}
      </p>
      <ul>
        {aprobados.map((s) => (
          <li key={s.id}>
            {s.foto && <img src={fotoChica(s.foto)} alt="" />}
            <strong>{s.nombre}</strong>
          </li>
        ))}
      </ul>
    </Ventana>
  )
}

function Ventana({ alCerrar, children }: { alCerrar: () => void; children: ReactNode }) {
  const ventana = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const v = ventana.current
    // `showModal` deja el foco dentro y cierra con Escape.
    if (!v || v.open) return
    if (v.showModal) v.showModal()
    else v.setAttribute('open', '')
  }, [])
  return (
    <dialog
      ref={ventana}
      className={a.festejo}
      aria-labelledby="servicio-aprobado"
      onClose={alCerrar}
      onClick={(e) => e.target === e.currentTarget && alCerrar()}
    >
      <div>
        {children}
        <button type="button" className={styles.botonOscuro} onClick={alCerrar}>
          Entendido
        </button>
      </div>
    </dialog>
  )
}
