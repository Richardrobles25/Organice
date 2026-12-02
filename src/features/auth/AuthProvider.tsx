import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import {
  debeCerrarSesionTemporal,
  escucharPestanas,
  olvidarSesionTemporal,
} from './sesion-temporal'

// Sesión de la persona en toda la app (cimiento 1.6). Supabase Auth guarda la sesión y la renueva;
// aquí solo se escucha para que las pantallas sepan si hay alguien dentro.

type AuthState = {
  /** `true` mientras se lee la sesión guardada al abrir la app. */
  loading: boolean
  session: Session | null
  /** Cliente de Supabase; las pantallas lo usan para registrarse, iniciar sesión, etc. */
  client: SupabaseClient
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({
  client,
  children,
}: {
  client: SupabaseClient
  children: ReactNode
}) {
  const [state, setState] = useState<Omit<AuthState, 'client'>>({ loading: true, session: null })

  useEffect(() => {
    let active = true
    // Hasta revisar "Recordarme" no se muestra ninguna sesión, para no enseñarla y luego cerrarla.
    let revisada = false
    escucharPestanas()
    async function leerSesion() {
      // Si no marcó "Recordarme" y cerró el navegador, la sesión ya no debe seguir abierta.
      if (await debeCerrarSesionTemporal()) {
        await client.auth.signOut({ scope: 'local' })
        olvidarSesionTemporal()
      }
      const { data } = await client.auth.getSession()
      revisada = true
      if (active) setState({ loading: false, session: data.session })
    }
    void leerSesion()
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      if (active && revisada) setState({ loading: false, session })
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  return <AuthContext.Provider value={{ ...state, client }}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return value
}

/** Cuenta registrada como proveedor (`account_type` que manda el registro, RF-001). */
// eslint-disable-next-line react-refresh/only-export-components
export function esCuentaProveedor(session: Session | null): boolean {
  return session?.user.user_metadata?.account_type === 'proveedor'
}
