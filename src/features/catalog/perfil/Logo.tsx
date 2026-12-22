import { fotoChica } from '@/shared/lib/archivos'
import s from './logo.module.css'

/** "Banquetes Doña Chuy" → "BD". */
const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter((p) => /^[\p{L}\d]/u.test(p) && !/^(de|del|la|las|el|los|y)$/i.test(p))
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || nombre.trim().slice(0, 1).toUpperCase()

/** RF-127 · El logo del negocio o, si no tiene, sus iniciales. */
export function Logo({
  nombre,
  url,
  chico,
  className = '',
}: {
  nombre: string
  url?: string | null
  chico?: boolean
  className?: string
}) {
  return (
    <span className={`${s.logo} ${className}`} data-chico={chico || undefined} aria-hidden="true">
      {url ? <img src={fotoChica(url)} alt="" /> : iniciales(nombre)}
    </span>
  )
}
