/** Inicial de un nombre para el avatar ("C" si no hay nombre). */
export function inicial(nombre?: string) {
  return (nombre?.trim()[0] ?? 'C').toUpperCase()
}
