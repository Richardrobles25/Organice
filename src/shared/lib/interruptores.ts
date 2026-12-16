import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

// Pieza 1.11 · Interruptores de funciones: lo que un dueño apagó desde el panel (Plataforma ·
// Interruptores). La app los lee una vez al abrir; la base de todos modos rechaza lo nuevo mientras
// esté apagado. Si no se pueden leer, todo se toma como encendido.

export type Interruptor =
  | 'pagos_oxxo'
  | 'pagos_spei'
  | 'registro_proveedores'
  | 'video_rostro'
  | 'reservas'
  | 'invitaciones'
  | 'chat'

let leidos: Promise<Record<string, boolean>> | undefined

export function leerInterruptores(client: SupabaseClient): Promise<Record<string, boolean>> {
  leidos ??= Promise.resolve(client.rpc('interruptores')).then(
    ({ data, error }) => (error ? {} : ((data ?? {}) as Record<string, boolean>)),
    () => ({}),
  )
  return leidos
}

/** Para las pruebas y después de cambiar uno en el panel. */
export function olvidarInterruptores() {
  leidos = undefined
}

/** `true` mientras se lee o si está encendido. */
export function useInterruptor(client: SupabaseClient, clave: Interruptor): boolean {
  const [encendido, setEncendido] = useState(true)
  useEffect(() => {
    let vigente = true
    leerInterruptores(client).then((x) => vigente && setEncendido(x[clave] !== false))
    return () => {
      vigente = false
    }
  }, [client, clave])
  return encendido
}
