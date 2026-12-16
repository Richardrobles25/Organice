import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/features/auth'
import { agregar, leerElegidos, quitar } from './api'
import type { CambioFiesta } from './armador'
import s from './aviso.module.css'

// RF-027 · Aviso que sale al volver de la ficha: "Se agregó a tu fiesta" (o se quitó), con
// deshacer. Se ve como el de Favoritos.

const DURA_MS = 6000
const SALIDA_MS = 200 // igual que --mov-salida

type Props = {
  evento: string
  cambio: CambioFiesta
  onCambio: (cambio: CambioFiesta | undefined) => void
  /** Vuelve a leer lo elegido después de deshacer. */
  alDeshacer: () => Promise<void>
}

export function AvisoFiesta({ evento, cambio, onCambio, alDeshacer }: Props) {
  const { client } = useAuth()
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [saliendo, setSaliendo] = useState(false)
  const { tipo, opcion } = cambio

  useEffect(() => {
    if (ocupado) return
    const salir = setTimeout(() => setSaliendo(true), DURA_MS)
    const cerrar = setTimeout(() => onCambio(undefined), DURA_MS + SALIDA_MS)
    return () => {
      clearTimeout(salir)
      clearTimeout(cerrar)
    }
  }, [cambio, ocupado, fallo, onCambio])

  async function deshacer() {
    if (!opcion) return
    setOcupado(true)
    setSaliendo(false)
    setFallo(false)
    try {
      if (tipo === 'agregado') {
        const puesto = (await leerElegidos(client, evento)).find(
          (e) => e.service_id === opcion.service_id,
        )
        if (puesto) await quitar(client, puesto.item_id)
      } else {
        await agregar(client, evento, opcion)
      }
      await alDeshacer()
      onCambio({ ...cambio, tipo: tipo === 'agregado' ? 'quitado' : 'agregado' })
    } catch {
      setFallo(true)
    }
    setOcupado(false)
  }

  // En el body: dentro de la página, su animación de entrada movería lo que va fijo a la ventana.
  return createPortal(
    <div className={s.aviso} role="status" data-saliendo={saliendo || undefined}>
      <div className={s.contenido} key={`${tipo}-${fallo}`}>
        <span className={s.miniatura}>
          {cambio.foto && <img src={cambio.foto} alt="" />}
          {tipo === 'agregado' && !fallo && (
            <span className={s.palomita} aria-hidden="true">
              ✓
            </span>
          )}
        </span>
        <p>
          <strong>
            {fallo
              ? 'No se pudo deshacer'
              : tipo === 'agregado'
                ? 'Se agregó a tu fiesta'
                : 'Se quitó de tu fiesta'}
          </strong>
          <span>{fallo ? 'Revisa tu internet e intenta otra vez.' : cambio.negocio}</span>
        </p>
        {opcion && (
          <button type="button" disabled={ocupado} onClick={() => void deshacer()}>
            Deshacer
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
