/** Por qué no se abrió la cámara, en palabras para la persona. */
export function porQueNo(e: unknown): string {
  const nombre = (e as { name?: string } | null)?.name
  if (nombre === 'NotAllowedError')
    return 'No tenemos permiso para usar tu cámara. Actívalo en los ajustes de tu navegador y vuelve a intentarlo.'
  if (nombre === 'NotFoundError' || nombre === 'OverconstrainedError')
    return 'No encontramos una cámara en este aparato.'
  if (nombre === 'NotReadableError')
    return 'Otra aplicación está usando tu cámara. Ciérrala y vuelve a intentarlo.'
  return 'No pudimos abrir la cámara. Revisa tu internet y vuelve a intentarlo.'
}
