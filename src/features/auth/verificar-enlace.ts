import type { EmailOtpType, SupabaseClient } from '@supabase/supabase-js'

// Los enlaces de los correos (confirmar cuenta y recuperar contraseña) traen un `token_hash` que la app
// canjea con `verifyOtp`. A diferencia del flujo PKCE, funciona aunque el enlace se abra en otro
// navegador o en otro dispositivo.
//
// El token es de un solo uso. En desarrollo React monta los efectos dos veces (StrictMode), así que
// el resultado se guarda por token para no canjearlo dos veces.

type Resultado = Awaited<ReturnType<SupabaseClient['auth']['verifyOtp']>>

const canjes = new Map<string, Promise<Resultado>>()

export function canjearEnlace(
  client: SupabaseClient,
  tokenHash: string,
  type: EmailOtpType,
): Promise<Resultado> {
  const clave = `${type}:${tokenHash}`
  let canje = canjes.get(clave)
  if (!canje) {
    canje = client.auth.verifyOtp({ token_hash: tokenHash, type })
    canjes.set(clave, canje)
  }
  return canje
}

/** Solo para pruebas. */
export function olvidarCanjes() {
  canjes.clear()
}
