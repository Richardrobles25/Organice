import { categoriaDe, type Categoria } from '../busqueda'
import s from './estados.module.css'

// Estados de las filas del inicio, iguales en escritorio y celular.

/** Tarjetas grises con la misma altura que las reales, para que nada brinque al llegar los datos. */
export function TarjetasCargando({ className, cuantas }: { className: string; cuantas: number }) {
  return (
    <>
      <p className="solo-lectores" role="status">
        Buscando quién está libre…
      </p>
      <ul className={className} aria-hidden="true">
        {Array.from({ length: cuantas }, (_, i) => (
          <li key={i} className={s.tarjeta}>
            <span className={s.foto} />
            <span className={s.linea} />
            <span className={s.linea} />
            <span className={s.linea} />
          </li>
        ))}
      </ul>
    </>
  )
}

/** Nada libre mañana en la categoría elegida. */
export function SinLibres({ className, categoria }: { className: string; categoria: Categoria }) {
  return (
    <p className={className}>
      No hay {categoriaDe(categoria).libres.toLowerCase()} mañana. Prueba otra fecha con el
      buscador.
    </p>
  )
}
