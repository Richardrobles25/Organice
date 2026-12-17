import type { SupabaseClient } from '@supabase/supabase-js'
import { esLimiteDeIntentos, mensajeGeneral } from './errores'

// RF-007 y RF-008 · Guardar una contraseña nueva. Si la cuenta tiene verificación en dos pasos,
// Supabase solo lo permite después de escribir el código de la app de verificación.

type Cliente = Pick<SupabaseClient, 'auth'>

/** La verificación en dos pasos activa de la cuenta, si tiene. */
export async function factorActivo(client: Cliente): Promise<string | undefined> {
  const { data, error } = await client.auth.mfa.listFactors()
  if (error) throw error
  return data.all.find((f) => f.factor_type === 'totp' && f.status === 'verified')?.id
}

export type FallaContrasena = { en: 'codigo' | 'contrasena' | 'general'; texto: string }

/** Comprueba el código de 6 dígitos. Regresa qué decir si no se pudo. */
export async function comprobarCodigo(
  client: Cliente,
  factorId: string,
  code: string,
): Promise<FallaContrasena | undefined> {
  const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code })
  if (!error) return
  return error.code === 'mfa_verification_failed' || error.code === 'mfa_challenge_expired'
    ? {
        en: 'codigo',
        texto: 'Ese código no es correcto o ya cambió. Escribe el que aparece ahora en tu app.',
      }
    : { en: esLimiteDeIntentos(error) ? 'codigo' : 'general', texto: mensajeGeneral(error) }
}

/** Guarda la contraseña y cierra todas las sesiones, incluida esta (RF-007). */
export async function guardarContrasena(
  client: Cliente,
  password: string,
): Promise<(FallaContrasena & { faltaCodigo?: boolean }) | undefined> {
  const { error } = await client.auth.updateUser({ password })
  if (error?.code === 'same_password')
    return {
      en: 'contrasena',
      texto: 'Es la misma contraseña que tenías. Elige una diferente.',
    }
  if (error?.code === 'weak_password')
    return { en: 'contrasena', texto: 'Esa contraseña es muy fácil de adivinar. Elige otra.' }
  if (error?.code === 'insufficient_aal')
    return {
      en: 'codigo',
      texto: 'Tu cuenta tiene verificación en dos pasos. Escribe el código de tu app.',
      faltaCodigo: true,
    }
  if (error) return { en: 'general', texto: mensajeGeneral(error) }
  await client.auth.signOut({ scope: 'global' })
}
