import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useAuth } from '@/features/auth'

// Logo del negocio en el encabezado del modo proveedor. Se lee una vez y se comparte entre
// pantallas; al cambiarlo en "Perfil del negocio" se actualiza al momento.

const logos = new Map<string, string | null>()
const oyentes = new Set<() => void>()

function escuchar(avisar: () => void) {
  oyentes.add(avisar)
  return () => oyentes.delete(avisar)
}

export function recordarLogo(negocio: string, url: string | null) {
  logos.set(negocio, url)
  oyentes.forEach((avisar) => avisar())
}

/** Dirección del logo, o `undefined` si no tiene o todavía no se sabe. */
export function useLogo(negocio: string | undefined): string | undefined {
  const { client } = useAuth()
  const leer = useCallback(() => (negocio ? logos.get(negocio) : undefined), [negocio])
  const logo = useSyncExternalStore(escuchar, leer)

  useEffect(() => {
    if (!negocio || logos.has(negocio)) return
    async function pedir(id: string) {
      try {
        const { data, error } = await client
          .from('media')
          .select('url')
          .eq('provider_id', id)
          .is('service_id', null)
          .eq('section', 'logo')
          .limit(1)
          .maybeSingle()
        // Si mientras tanto lo cambió, se queda el nuevo.
        if (!error && !logos.has(id)) recordarLogo(id, (data?.url as string | undefined) ?? null)
      } catch {
        // Sin logo se ve el ícono de siempre; no vale la pena un aviso.
      }
    }
    void pedir(negocio)
  }, [client, negocio])

  return logo ?? undefined
}
