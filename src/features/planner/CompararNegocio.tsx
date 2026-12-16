import { leerLista, MAXIMO } from './comparador'
import s from './comparador.module.css'

// RF-025 · Botón "Comparar" de la ficha (Figma · "Comparar este salón"). Abre la ventana con este
// negocio y los que ya se estaban comparando de la misma categoría.

type Props = {
  negocio: string
  categoria: string
  className?: string
  onAbrir: () => void
}

export function CompararNegocio({ negocio, categoria, className, onAbrir }: Props) {
  const otros = leerLista(categoria).filter((x) => x !== negocio).length
  const caben = MAXIMO - 1
  return (
    <section className={className} aria-label="Comparar">
      <button type="button" className={s.comparar} onClick={onAbrir}>
        Comparar este negocio
      </button>
      <p className={s.compararNota}>
        {otros > caben
          ? `Ya comparas ${otros}: este toma el lugar del último.`
          : otros > 0
            ? `Lo verás junto a ${otros === 1 ? 'otro que elegiste' : `otros ${otros} que elegiste`}.`
            : `Ponlo lado a lado con hasta ${caben} más: precio, capacidad y qué incluyen.`}
      </p>
    </section>
  )
}
