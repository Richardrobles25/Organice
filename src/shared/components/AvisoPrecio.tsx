import { cambiosDePrecio, explicarCambio, type Tarifa } from '../lib/tarifas'
import styles from './AvisoPrecio.module.css'

/**
 * RF-062 · Por qué los días elegidos no cuestan el precio normal: el nombre que le puso el proveedor
 * ("Navidad"), cuándo aplica y cuánto cuesta un día normal. No aparece si el precio es el de siempre.
 */
export function AvisoPrecio({ tarifas, dias }: { tarifas: Tarifa[]; dias: string[] }) {
  const cambios = cambiosDePrecio(tarifas, dias)
  if (!cambios.length) return null
  return (
    <div className={styles.aviso} role="status">
      {cambios.map((c) => {
        const { titulo, texto } = explicarCambio(c, dias.length)
        return (
          <p key={c.dias[0]}>
            <strong>{titulo}</strong>
            {texto}
          </p>
        )
      })}
    </div>
  )
}
