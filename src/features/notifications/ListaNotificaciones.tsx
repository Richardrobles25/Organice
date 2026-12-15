import { useState } from 'react'
import { Link } from 'react-router'
import { Icon, type IconName } from '@/shared/components'
import { formatDateTime } from '@/shared/lib/formato'
import { hace, presentar, type Notificacion } from './textos'
import s from './Notificaciones.module.css'

// RF-048 · Pestañas y lista del diseño de Figma. La usan el submenú de la campana y la página.
// Las de ORGANICE y del negocio (categoría `sistema`) salen en "Todas".

const PESTANAS = [
  { id: 'todas', texto: 'Todas' },
  { id: 'reservas', texto: 'Reservas' },
  { id: 'mensajes', texto: 'Mensajes' },
  { id: 'promociones', texto: 'Promociones' },
] as const

const ICONO: Record<Notificacion['category'], IconName> = {
  reservas: 'calendar',
  mensajes: 'chat',
  promociones: 'heart',
  sistema: 'bell',
}

function icono({ category, type }: Notificacion): IconName {
  return /^(negocio|permiso)_/.test(type) ? 'store' : ICONO[category]
}

type Props = {
  /** Sin definir mientras carga. */
  lista?: Notificacion[]
  /** En el submenú: textos a dos líneas, y las que no llevan a otra pantalla abren la página. */
  compacta?: boolean
  alElegir?: (n: Notificacion) => void
}

export function ListaNotificaciones({ lista, compacta, alElegir }: Props) {
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number]['id']>('todas')
  const visibles = lista?.filter((n) => pestana === 'todas' || n.category === pestana)

  return (
    <>
      <div className={s.pestanas} role="group" aria-label="Filtrar notificaciones">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={pestana === p.id}
            onClick={() => setPestana(p.id)}
          >
            {p.texto}
          </button>
        ))}
      </div>
      {!visibles ? (
        <p className={s.vacio} aria-busy="true">
          Cargando…
        </p>
      ) : visibles.length === 0 ? (
        <p className={s.vacio}>
          {pestana === 'todas'
            ? 'No tienes notificaciones.'
            : `No tienes notificaciones de ${pestana}.`}
        </p>
      ) : (
        <ul className={s.lista} data-compacta={compacta || undefined}>
          {visibles.map((n) => {
            const { titulo, texto, enlace } = presentar(n)
            const destino = enlace ?? (compacta ? '/notificaciones' : undefined)
            const contenido = (
              <>
                <span className={s.icono}>
                  <Icon name={icono(n)} />
                </span>
                <span className={s.datos}>
                  {!n.read_at && <b>Nueva</b>}
                  <strong>{titulo}</strong>
                  {texto && <span className={s.texto}>{texto}</span>}
                  <time dateTime={n.created_at} title={formatDateTime(n.created_at)}>
                    {hace(n.created_at)}
                  </time>
                </span>
              </>
            )
            return (
              <li key={n.id} data-nueva={!n.read_at || undefined}>
                {destino ? (
                  <Link className={s.fila} to={destino} onClick={() => alElegir?.(n)}>
                    {contenido}
                  </Link>
                ) : (
                  <div className={s.fila}>{contenido}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
