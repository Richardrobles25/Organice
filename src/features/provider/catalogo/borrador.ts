// Bloque B1 · RF-062 · Borrador automático: lo que se escribe en el asistente o en la edición de un
// servicio se guarda en este navegador mientras se llena. Si la página se recarga o se cierra, al
// volver se recupera. Al guardar en la base (Continuar, Guardar borrador, Publicar) se borra.
import { useEffect, useRef } from 'react'
import { HORAS_INICIALES, UN_SOLO_DIA, type ServicioEnEdicion } from './servicio'

type Guardado = { s: ServicioEnEdicion; cuando: number }

const clave = (cuenta: string, servicio: string | null) =>
  `organice:borrador-servicio:${cuenta}:${servicio ?? 'nuevo'}`

export function leerBorrador(cuenta: string, servicio: string | null): Guardado | null {
  try {
    const texto = localStorage.getItem(clave(cuenta, servicio))
    if (!texto) return null
    const g = JSON.parse(texto) as { s: Omit<ServicioEnEdicion, 'extras'>; cuando: number }
    // Un borrador viejo no trae los campos de varios días (RF-126) ni los cargos extra. Sin saber
    // cuáles tenía un servicio ya guardado, no se tocan (`null`).
    return { ...g, s: { ...UN_SOLO_DIA, ...HORAS_INICIALES, extras: servicio ? null : [], ...g.s } }
  } catch {
    return null
  }
}

export function borrarBorrador(cuenta: string, servicio: string | null) {
  try {
    localStorage.removeItem(clave(cuenta, servicio))
  } catch {
    // Sin almacenamiento: no hay borrador que borrar.
  }
}

function escribir(cuenta: string, servicio: string | null, s: ServicioEnEdicion) {
  try {
    localStorage.setItem(clave(cuenta, servicio), JSON.stringify({ s, cuando: Date.now() }))
  } catch {
    // Sin almacenamiento (modo privado): el borrador dura solo mientras la página está abierta.
  }
}

/**
 * Guarda `s` medio segundo después del último cambio, solo si es distinto de lo que está en la
 * base (`guardado`). Si vuelve a ser igual, borra el borrador.
 */
export function useBorradorAutomatico(
  cuenta: string | undefined,
  servicio: string | null,
  s: ServicioEnEdicion | undefined,
  guardado: ServicioEnEdicion | undefined,
) {
  const ultimo = useRef<string>('')
  useEffect(() => {
    if (!cuenta || !s || !guardado) return
    const texto = JSON.stringify(s)
    if (texto === ultimo.current) return
    const id = window.setTimeout(() => {
      ultimo.current = texto
      if (texto === JSON.stringify(guardado)) borrarBorrador(cuenta, servicio)
      else escribir(cuenta, servicio, s)
    }, 500)
    return () => window.clearTimeout(id)
  }, [cuenta, servicio, s, guardado])
}

/** "hace un momento", "hace 5 minutos", "hace 2 horas", "el 14/02/2027". */
export function haceCuanto(cuando: number, ahora = Date.now()): string {
  const min = Math.round((ahora - cuando) / 60000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} ${min === 1 ? 'minuto' : 'minutos'}`
  const horas = Math.round(min / 60)
  if (horas < 24) return `hace ${horas} ${horas === 1 ? 'hora' : 'horas'}`
  const d = new Date(cuando)
  return `el ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}
