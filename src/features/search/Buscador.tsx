import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/shared/components'
import {
  aDireccion,
  CATEGORIAS,
  MAX_INVITADOS,
  recordarBusqueda,
  ultimaBusqueda,
  type Busqueda,
  type Categoria,
} from './busqueda'
import { SelectorFecha } from './SelectorFecha'
import s from './search.module.css'

/** RF-013 · Barra "¿Qué necesitas? · ¿Cuándo? · ¿Cuántos invitados?". */
export function Buscador({ inicial }: { inicial?: Busqueda }) {
  const navigate = useNavigate()
  const id = useId()
  const [datos, setDatos] = useState(() => inicial ?? ultimaBusqueda())
  const [invitados, setInvitados] = useState(String(datos.invitados ?? ''))
  const [falta, setFalta] = useState<'fecha' | 'invitados' | null>(null)

  function enviar(e: FormEvent) {
    e.preventDefault()
    const numero = Number(invitados)
    if (!datos.fecha) return setFalta('fecha')
    if (!Number.isInteger(numero) || numero < 1 || numero > MAX_INVITADOS) {
      return setFalta('invitados')
    }
    setFalta(null)
    const busqueda = { ...datos, invitados: numero }
    recordarBusqueda(busqueda)
    navigate(aDireccion(busqueda))
  }

  return (
    <form className={s.buscador} onSubmit={enviar} noValidate aria-label="Buscar proveedores">
      <div className={s.barra}>
        <div className={s.campo}>
          <label className={s.etiqueta} htmlFor={`${id}-que`}>
            ¿Qué necesitas?
          </label>
          <select
            id={`${id}-que`}
            className={s.valor}
            value={datos.categoria}
            onChange={(e) => setDatos({ ...datos, categoria: e.target.value as Categoria })}
          >
            {CATEGORIAS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
        <SelectorFecha
          id={`${id}-cuando`}
          valor={datos.fecha}
          error={falta === 'fecha'}
          onCambio={(fecha) => {
            setDatos({ ...datos, fecha })
            setFalta(null)
          }}
        />
        <div className={s.campo}>
          <label className={s.etiqueta} htmlFor={`${id}-invitados`}>
            ¿Cuántos invitados?
          </label>
          <input
            id={`${id}-invitados`}
            className={s.valor}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_INVITADOS}
            placeholder="150"
            aria-invalid={falta === 'invitados' || undefined}
            value={invitados}
            onChange={(e) => {
              setInvitados(e.target.value)
              setFalta(null)
            }}
          />
        </div>
        <Button type="submit">Buscar</Button>
      </div>
      {falta && (
        <p className={s.falta} role="alert">
          {falta === 'fecha'
            ? 'Elige la fecha de tu fiesta.'
            : `Escribe cuántos invitados serán (de 1 a ${MAX_INVITADOS}).`}
        </p>
      )}
    </form>
  )
}
