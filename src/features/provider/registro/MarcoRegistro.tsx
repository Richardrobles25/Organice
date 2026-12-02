import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { BottomNav } from '@/shared/components'
import logo from '@/shared/assets/img/logo-tinta.png'
import { nombreCorto } from './negocio'
import styles from './RegistroNegocio.module.css'

// Marco de los pasos del registro de proveedor (Figma · D04): encabezado con quien está dentro,
// barra de pasos y, en celular, la navegación inferior. Igual en el paso 1 y el 2.

const PASOS = ['Tu negocio', 'Documentos', 'Revisión']

export function MarcoRegistro({ paso, children }: { paso: 1 | 2 | 3; children: ReactNode }) {
  const { session } = useAuth()
  const datos = (session?.user.user_metadata ?? {}) as { full_name?: string; last_name?: string }
  const persona = nombreCorto(datos.full_name, datos.last_name)

  return (
    <div className={styles.pagina}>
      <header className={styles.encabezado}>
        <Link to="/" aria-label="Ir al inicio">
          <img src={logo} alt="ORGANICE" width={126} height={42} />
        </Link>
        {persona.iniciales && (
          <Link to="/cuenta" className={styles.persona} aria-label="Mi cuenta">
            <span className={styles.nombrePersona}>{persona.nombre}</span>
            <span className={styles.iniciales} aria-hidden="true">
              {persona.iniciales}
            </span>
          </Link>
        )}
      </header>

      <main className={styles.contenido}>
        <ol className={styles.pasos} aria-label="Pasos del registro">
          {PASOS.map((titulo, i) => {
            const n = i + 1
            const estado = n < paso ? 'listo' : n === paso ? 'actual' : 'siguiente'
            return (
              <li
                key={titulo}
                data-estado={estado}
                aria-current={estado === 'actual' ? 'step' : undefined}
              >
                <span>{estado === 'listo' ? '✓' : n}</span> <em>{titulo}</em>
              </li>
            )
          })}
        </ol>
        {children}
      </main>

      <BottomNav
        tabs={[
          { label: 'Explorar', href: '/', icon: 'search' },
          { label: 'Favoritos', href: '/favoritos', icon: 'heart' },
          { label: 'Reservas', href: '/reservas', icon: 'calendar' },
          { label: 'Perfil', href: '/cuenta', icon: 'user', active: true },
        ]}
      />
    </div>
  )
}
