import { AltoSuave } from '@/features/provider/calendar/AltoSuave'
import { Select } from '@/shared/components'
import type { Rango } from './api'
import { HORAS, siguienteRango } from './horas'
import s from './visitas.module.css'

/** Los horarios de un día: desde, hasta y quitar; con un botón para agregar otro (hasta 3). */
export function Rangos<T extends Rango>({
  rangos,
  nombre,
  vacio = 'No recibo visitas',
  onCambio,
  nuevo,
}: {
  rangos: T[]
  /** Para los lectores de pantalla: "Lunes", "Este día". */
  nombre: string
  vacio?: string
  onCambio: (rangos: T[]) => void
  /** Cómo se arma uno nuevo a partir de las horas. */
  nuevo: (r: Rango) => T
}) {
  const cambiar = (r: T, nuevoValor: Partial<Rango>) =>
    onCambio(rangos.map((x) => (x === r ? { ...x, ...nuevoValor } : x)))
  return (
    <div className={s.rangosDia}>
      <AltoSuave>
        <div className={s.rangos}>
          {rangos.length === 0 && <span className={s.nota}>{vacio}</span>}
          {rangos.map((r, i) => (
            <div key={i} className={s.rango}>
              <Select
                aria-label={`${nombre}: desde`}
                value={r.inicio}
                options={HORAS}
                onChange={(inicio) => cambiar(r, { inicio })}
              />
              <span>a</span>
              <Select
                aria-label={`${nombre}: hasta`}
                value={r.fin}
                options={HORAS}
                onChange={(fin) => cambiar(r, { fin })}
              />
              <button
                type="button"
                className={s.texto}
                aria-label={`Quitar horario de ${nombre.toLowerCase()}`}
                onClick={() => onCambio(rangos.filter((x) => x !== r))}
              >
                Quitar
              </button>
            </div>
          ))}
        </div>
      </AltoSuave>
      {rangos.length < 3 && (
        <button
          type="button"
          className={s.texto}
          onClick={() => onCambio([...rangos, nuevo(siguienteRango(rangos.at(-1)))])}
        >
          {rangos.length ? 'Otro horario' : 'Agregar horario'}
        </button>
      )}
    </div>
  )
}
