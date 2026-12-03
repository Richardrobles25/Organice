import { useId, type ClipboardEvent, type ReactNode } from 'react'
import {
  aInternacional,
  formatearNumero,
  leerTelefono,
  limpiarNumero,
  PAISES,
} from '@/shared/lib/telefono'
import styles from './Field.module.css'

type Props = {
  label: string
  /** Teléfono en formato internacional ("+523115550198"); puede venir a medias mientras se escribe. */
  value: string
  onChange: (valor: string) => void
  error?: string
  /** Texto de ayuda debajo, cuando no hay error. */
  hint?: string
  autoComplete?: string
  disabled?: boolean
  /** Contenido a la derecha dentro del campo (p. ej. "Verificado"). */
  trailing?: ReactNode
}

/**
 * Teléfono con clave de país (+52 México por defecto, +1, …). El campo solo acepta dígitos, como
 * máximo los que lleva el país, y los agrupa al escribir: 311 555 0198. Al pegar un número con su
 * clave ("+52 311 555 0198") se separa solo.
 */
export function PhoneField({
  label,
  value,
  onChange,
  error,
  hint,
  autoComplete = 'tel-national',
  disabled,
  trailing,
}: Props) {
  const id = useId()
  const mensajeId = `${id}-mensaje`
  const tel = leerTelefono(value)

  function pegar(e: ClipboardEvent<HTMLInputElement>) {
    const texto = e.clipboardData.getData('text')
    if (!texto.trim().startsWith('+')) return
    e.preventDefault()
    onChange(aInternacional(leerTelefono(texto)))
  }

  return (
    <div
      className={styles.field}
      data-state={error ? 'error' : undefined}
      data-disabled={disabled || undefined}
    >
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.box}>
        <select
          className={styles.pais}
          aria-label="Clave de país"
          disabled={disabled}
          value={tel.pais.id}
          onChange={(e) => {
            const pais = PAISES.find((p) => p.id === e.target.value) ?? tel.pais
            onChange(aInternacional({ pais, numero: limpiarNumero(tel.numero, pais) }))
          }}
        >
          {PAISES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.bandera} +{p.clave} · {p.nombre}
            </option>
          ))}
        </select>
        <span className={styles.clave} aria-hidden="true">
          {tel.pais.bandera} +{tel.pais.clave}
        </span>
        <input
          id={id}
          className={styles.input}
          type="tel"
          inputMode="numeric"
          autoComplete={autoComplete}
          placeholder={formatearNumero(
            '3115550198'.slice(0, tel.pais.digitos).padEnd(tel.pais.digitos, '0'),
            tel.pais,
          )}
          value={formatearNumero(tel.numero, tel.pais)}
          onChange={(e) =>
            onChange(
              aInternacional({ pais: tel.pais, numero: limpiarNumero(e.target.value, tel.pais) }),
            )
          }
          onPaste={pegar}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? mensajeId : undefined}
        />
        {trailing}
      </div>
      {(error || hint) && (
        <p
          id={mensajeId}
          className={error ? styles.message : styles.ayuda}
          role={error ? 'alert' : undefined}
        >
          {error && (
            <span className={styles.bang} aria-hidden="true">
              !
            </span>
          )}
          {error || hint}
        </p>
      )}
    </div>
  )
}
