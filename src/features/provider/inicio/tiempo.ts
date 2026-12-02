// Saludo y semana del inicio del proveedor, en la zona horaria de su negocio.
import { todayIn } from '@/shared/lib/formato'

/** "Buen día" / "Buenas tardes" / "Buenas noches" según la hora del negocio. */
export function saludo(zona: string, ahora = new Date()): string {
  const hora = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: zona }).format(
      ahora,
    ),
  )
  if (hora < 12) return 'Buen día'
  if (hora < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

/** Lunes de la semana de hoy en la zona del negocio, como `AAAA-MM-DD`. */
export function lunesDeLaSemana(zona: string, ahora = new Date()): string {
  const hoy = todayIn({ timeZone: zona }, ahora)
  const [y, m, d] = hoy.split('-').map(Number)
  const fecha = new Date(Date.UTC(y, m - 1, d))
  const atras = (fecha.getUTCDay() + 6) % 7 // lunes = 0
  fecha.setUTCDate(fecha.getUTCDate() - atras)
  return fecha.toISOString().slice(0, 10)
}
