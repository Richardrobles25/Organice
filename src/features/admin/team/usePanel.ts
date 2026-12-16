import { createContext, useContext, useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { leerMisPermisos, permisosRecordados, type Permisos } from './api'

// Pieza 1.11 · Quién está en el panel: sus permisos (`null` si no es del equipo) y si ya escribió su
// código de dos pasos en esta sesión (`aal2`).

// Cada pantalla del panel monta su propio marco: se recuerda el nivel de la sesión para que el menú
// no desaparezca un momento al cambiar de módulo. La base lo vuelve a revisar en cada función.
let recordado: { token: string; nivel: string } | undefined

export function usePanel() {
  const { client, session, loading } = useAuth()
  const cuenta = session?.user.id
  const [leidos, setLeidos] = useState<{ cuenta: string; permisos: Permisos | null }>()
  const [nivel, setNivel] = useState(recordado)
  const token = session?.access_token

  useEffect(() => {
    if (!cuenta) return
    let vigente = true
    leerMisPermisos(client, cuenta).then(
      (permisos) => vigente && setLeidos({ cuenta, permisos }),
      () => vigente && setLeidos({ cuenta, permisos: null }),
    )
    return () => {
      vigente = false
    }
  }, [client, cuenta])

  useEffect(() => {
    if (!token) return
    let vigente = true
    client.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (!vigente) return
      recordado = { token, nivel: data?.currentLevel ?? 'aal1' }
      setNivel(recordado)
    })
    return () => {
      vigente = false
    }
  }, [client, token])

  const permisos = !cuenta
    ? undefined
    : leidos?.cuenta === cuenta
      ? leidos.permisos
      : permisosRecordados(cuenta)
  return {
    cargandoSesion: loading,
    session,
    /** `undefined` mientras se averigua. */
    permisos,
    /** `true` si ya entró con los dos pasos; `undefined` mientras se averigua. */
    conDosPasos: nivel && token && nivel.token === token ? nivel.nivel === 'aal2' : undefined,
  }
}

const PermisosContexto = createContext<Permisos | null>(null)
export const PermisosEquipo = PermisosContexto.Provider

/** Permisos de quien usa el panel (dentro de `MarcoAdmin`). */
export function usePermisosEquipo(): Permisos {
  const p = useContext(PermisosContexto)
  if (!p) throw new Error('usePermisosEquipo va dentro de MarcoAdmin')
  return p
}
