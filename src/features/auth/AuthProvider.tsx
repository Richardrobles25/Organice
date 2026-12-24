import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { fotoChica } from '@/shared/lib/archivos'
import { leerPersona, nombreDe, personaRecordada, recordarPersona, type Persona } from './persona'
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
  /** Nombre y foto del perfil, para el encabezado, los menús y los saludos (RF-009). */
  nombre: string
  foto: string | undefined
  /** Tras guardar "Mi perfil": lo nuevo se ve en toda la app sin recargar. */
  actualizarPersona: (cambio: Partial<Omit<Persona, 'id'>>) => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({
  client,
  children,
}: {
  client: SupabaseClient
  children: ReactNode
}) {
  const [state, setState] = useState<Pick<AuthState, 'loading' | 'session'>>({
    loading: true,
    session: null,
  })
  const [leida, setLeida] = useState<Persona | null>(null)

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

  const { loading, session } = state
  const id = session?.user.id
  // Si cambia la cuenta, lo leído de la anterior no se enseña.
  const persona = useMemo(
    () => (id ? (leida?.id === id ? leida : personaRecordada(id)) : null),
    [id, leida],
  )

  useEffect(() => {
    if (loading) return
    if (!id) {
      recordarPersona(null)
      return
    }
    let activo = true
    void leerPersona(client, id).then((p) => {
      if (!activo || !p) return
      recordarPersona(p)
      setLeida(p)
    })
    return () => {
      activo = false
    }
  }, [client, id, loading])

  const actualizarPersona = useCallback(
    (cambio: Partial<Omit<Persona, 'id'>>) => {
      if (!id) return
      const p = { nombre: '', foto: null, ...persona, ...cambio, id }
      recordarPersona(p)
      setLeida(p)
    },
    [id, persona],
  )

  return (
    <AuthContext.Provider
      value={{
        ...state,
        client,
        nombre: nombreDe(session, persona),
        foto: persona?.foto ? fotoChica(persona.foto) : undefined,
        actualizarPersona,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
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
