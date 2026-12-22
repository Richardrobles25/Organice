import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Select } from '@/shared/components'
import { guardarAjustes, leerAjustes, mensaje, type Ajustes, type Horario } from './api'
import { MINUTOS, sumar } from './horas'
import { duracion } from './textos'
import { Rangos } from './Rangos'
import s from './visitas.module.css'

// RF-040 · El proveedor dice qué días y a qué horas recibe visitas, y cuánto dura cada una.

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
/** De lunes a domingo, como se lee en México. */
const ORDEN = [1, 2, 3, 4, 5, 6, 0]

export function HorariosVisitas({
  negocio,
  onGuardado,
}: {
  negocio: string
  onGuardado: (a: Ajustes) => void
}) {
  const { client } = useAuth()
  const [ajustes, setAjustes] = useState<Ajustes>()
  const [error, setError] = useState<string>()
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    let activo = true
    leerAjustes(client, negocio).then(
      (a) => activo && setAjustes(a),
      (e) => activo && setError(mensaje(e)),
    )
    return () => {
      activo = false
    }
  }, [client, negocio])

  if (!ajustes)
    return error ? (
      <p className={s.error}>{error}</p>
    ) : (
      <p className={s.nota}>
        Este es tu horario de siempre. Los clientes eligen una hora libre con 1 a 30 días de
        anticipación; si ese día hay un evento en el lugar, esas horas no se ofrecen. Para abrir,
        cambiar o cerrar un día suelto, tócalo en el calendario de visitas.
      </p>
    )

  const poner = (horarios: Horario[]) => setAjustes({ ...ajustes, horarios })
  const delDia = (dia: number) => ajustes.horarios.filter((h) => h.dia === dia)

  async function guardar() {
    setGuardando(true)
    setError(undefined)
    try {
      const a = await guardarAjustes(client, negocio, ajustes!)
      setAjustes(a)
      onGuardado(a)
    } catch (e) {
      setError(mensaje(e))
    }
    setGuardando(false)
  }

  return (
    <div className={s.formulario}>
      <p className={s.nota}>
        Los clientes eligen una hora libre con 1 a 30 días de anticipación. La visita no ocupa la
        fecha para fiestas; si ese día hay un evento en el lugar, esas horas no se ofrecen.
      </p>
      <label className={s.campo}>
        <span>¿Cuánto dura cada visita?</span>
        <Select
          value={ajustes.minutos}
          options={MINUTOS}
          onChange={(minutos) => setAjustes({ ...ajustes, minutos })}
        />
      </label>
      <p className={s.nota}>
        Las visitas empiezan una tras otra desde que abre tu horario: con{' '}
        {duracion(ajustes.minutos)} y horario de 10:00, a las {ejemplo(ajustes.minutos)}.
      </p>
      <ul className={s.semana}>
        {ORDEN.map((dia) => {
          const lista = delDia(dia)
          return (
            <li key={dia} data-activo={lista.length > 0 || undefined}>
              <strong>{DIAS[dia]}</strong>
              <Rangos
                rangos={lista}
                nombre={DIAS[dia]!}
                nuevo={(r) => ({ ...r, dia })}
                onCambio={(nuevos) =>
                  poner([...ajustes.horarios.filter((h) => h.dia !== dia), ...nuevos])
                }
              />
            </li>
          )
        })}
      </ul>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className={s.principal}
        disabled={guardando}
        onClick={() => void guardar()}
      >
        {guardando ? 'Guardando…' : 'Guardar horarios'}
      </button>
    </div>
  )
}

/** `10:00, 11:00 y 12:00` para la duración elegida. */
function ejemplo(minutos: number) {
  const horas = [0, 1, 2].map((n) => sumar('10:00', n * minutos))
  return `${horas[0]}, ${horas[1]} y ${horas[2]}`
}
