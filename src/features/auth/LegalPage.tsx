import { Link } from 'react-router'
import { Alert, AppHeader } from '@/shared/components'
import { PRIVACIDAD, TERMINOS, type DocumentoLegal } from './documentos-legales'
import styles from './Legal.module.css'

// Términos y condiciones y Aviso de privacidad. Figma: "Términos y condiciones" y "Aviso de privacidad".

const NAVEGACION = [
  { label: 'Explorar', href: '/' },
  { label: 'Armar mi fiesta', href: '/armar' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]

function Legal({ doc }: { doc: DocumentoLegal }) {
  return (
    <div className={styles.pagina}>
      <AppHeader links={NAVEGACION} celular={{ titulo: doc.titulo }} />
      <div className={styles.cuerpo}>
        <nav className={styles.indice} aria-label="En esta página">
          <p className={styles.etiqueta}>EN ESTA PÁGINA</p>
          {doc.secciones.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.titulo}
            </a>
          ))}
        </nav>
        <article className={styles.articulo}>
          <p className={styles.migas}>
            <Link to="/">Inicio</Link> / Legales / {doc.titulo}
          </p>
          <h1>{doc.titulo}</h1>
          <p className={styles.version}>
            Última actualización: {doc.actualizado} · Versión {doc.version}
          </p>
          <Alert type="warning" title="Texto de ejemplo">
            Este contenido es solo para el diseño. Debe revisarlo y sustituirlo un abogado antes de
            publicar.
          </Alert>
          {doc.secciones.map((s) => (
            <section key={s.id} id={s.id} className={styles.seccion}>
              <h2>{s.titulo}</h2>
              <p>{s.texto}</p>
            </section>
          ))}
        </article>
      </div>
    </div>
  )
}

export function TerminosPage() {
  return <Legal doc={TERMINOS} />
}

export function PrivacidadPage() {
  return <Legal doc={PRIVACIDAD} />
}
