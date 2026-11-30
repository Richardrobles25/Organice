// Traduce los errores de Supabase Auth a mensajes para la persona.
// Códigos: https://supabase.com/docs/guides/auth/debugging/error-codes

type ErrorAuth = { code?: string; status?: number; message?: string } | null | undefined

export function esLimiteDeIntentos(error: ErrorAuth): boolean {
  return (
    error?.status === 429 ||
    error?.code === 'over_request_rate_limit' ||
    error?.code === 'over_email_send_rate_limit'
  )
}

export function mensajeGeneral(error: ErrorAuth): string {
  if (esLimiteDeIntentos(error))
    return 'Hiciste demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.'
  if (error?.status === 0 || error?.message?.includes('fetch'))
    return 'No pudimos conectarnos. Revisa tu internet y vuelve a intentarlo.'
  return 'Algo salió mal de nuestro lado. Vuelve a intentarlo en un momento.'
}
