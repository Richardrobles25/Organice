import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { TextField } from '@/shared/components'
import {
  faltaEnHorario,
  guardarHorario,
  leerHorarios,
  MAX_HORARIOS,
  ordenar,
  quitarHorario,
  textoDuracion,
  type DatosHorario,
  type Horario,
} from './horarios'
import type { Unidad } from './catalogo'
import styles from './Catalogo.module.css'
import e from './EditarServicio.module.css'

// Bloque B2 · RF-067 · "¿En qué horarios rentas?" dentro de Tarifas. Cada horario se guarda al
// momento, porque es de todo el negocio y no solo de este servicio.

type EnEdicion = { id: string | null; datos: DatosHorario }

export function SeccionHorarios({
  negocio,
  salon,
  unidad,
  alEditar,
}: {
  negocio: string
  salon: boolean
  unidad: Unidad
  /** Avisa si hay un horario abierto sin guardar. */
  alEditar?: (abierto: boolean) => void
}) {
  const { client } = useAuth()
  const [lista, setLista] = useState<Horario[]>()
  const [edicion, setEdicion] = useState<EnEdicion | null>(null)
  const [error, setError] = useState<string>()
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let vigente = true
    leerHorarios(client, negocio).then(
      (l) => vigente && setLista(l),
      () => vigente && setError('No pudimos cargar tus horarios. Recarga la página.'),
    )
    return () => {
      vigente = false
    }
  }, [client, negocio])

  const abierto = !!edicion
  useEffect(() => {
    alEditar?.(abierto)
    return () => alEditar?.(false)
  }, [abierto, alEditar])

  const abrir = (x: EnEdicion | null) => {
    setError(undefined)
    setEdicion(x)
  }

  async function guardar() {
    if (!edicion || !lista) return
    const { id, datos } = edicion
    const otros = lista.filter((h) => h.id !== id)
    const falta = faltaEnHorario(datos, otros)
    if (falta) return setError(falta)
    setOcupado(true)
    try {
      const nuevo = await guardarHorario(client, negocio, id, datos)
      setLista(ordenar([...otros, { ...datos, nombre: datos.nombre.trim(), id: nuevo }]))
      abrir(null)
    } catch {
      setError('No pudimos guardar el horario. Inténtalo de nuevo.')
    } finally {
      setOcupado(false)
    }
  }

  async function quitar(id: string) {
    setError(undefined)
    setOcupado(true)
    try {
      await quitarHorario(client, id)
      setLista((l) => l?.filter((h) => h.id !== id))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const formulario = edicion && (
    <Formulario
      datos={edicion.datos}
      salon={salon}
      ocupado={ocupado}
      error={error}
      cambiar={(c) => {
        setError(undefined)
        setEdicion((x) => x && { ...x, datos: { ...x.datos, ...c } })
      }}
      alGuardar={() => void guardar()}
      alCancelar={() => abrir(null)}
    />
  )

  return (
    <div className={e.excepciones}>
      <h3>{salon ? '¿En qué horarios rentas?' : '¿En qué horarios trabajas?'}</h3>
      <p className={styles.atenuado}>
        El cliente elige uno de estos horarios al apartar. Si dos se enciman, al apartarse uno se
        cierra el otro.
        {unidad === 'hora' && ' Como cobras por hora, el precio se multiplica por sus horas.'}
      </p>
      {lista && lista.length > 0 && (
        <ul className={e.paquetes} aria-label="Tus horarios">
          {lista.map((h) =>
            edicion?.id === h.id ? (
              <li key={h.id}>{formulario}</li>
            ) : (
              <li key={h.id}>
                <div className={e.paqueteCabeza}>
                  <span>
                    <strong>{h.nombre}</strong>
                    <small>
                      {h.inicio} a {h.fin} · {textoDuracion(h)}
                    </small>
                  </span>
                  {!edicion && (
                    <div className={e.accionesHorario}>
                      <button
                        type="button"
                        className={e.quitarPaquete}
                        aria-label={`Cambiar ${h.nombre}`}
                        disabled={ocupado}
                        onClick={() =>
                          abrir({
                            id: h.id,
                            datos: { nombre: h.nombre, inicio: h.inicio, fin: h.fin },
                          })
                        }
                      >
                        Cambiar
                      </button>
                      {/* Sin ningún horario nadie podría apartar. */}
                      {lista.length > 1 && (
                        <button
                          type="button"
                          className={e.quitarPaquete}
                          aria-label={`Quitar ${h.nombre}`}
                          disabled={ocupado}
                          onClick={() => void quitar(h.id)}
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ),
          )}
        </ul>
      )}
      {edicion && !edicion.id && <div className={e.horarioNuevo}>{formulario}</div>}
      {error && !edicion && (
        <p className={e.falta} role="alert">
          {error}
        </p>
      )}
      {lista && !edicion && lista.length < MAX_HORARIOS && (
        <button
          type="button"
          className={`${styles.botonContorno} ${e.agregarTarifa}`}
          onClick={() => abrir({ id: null, datos: { nombre: '', inicio: '', fin: '' } })}
        >
          + Agregar horario
        </button>
      )}
      <p className={styles.atenuado}>
        Se guardan al momento y valen para todos tus servicios. Las reservas que ya tienes conservan
        sus horas.
      </p>
    </div>
  )
}

function Formulario({
  datos,
  salon,
  ocupado,
  error,
  cambiar,
  alGuardar,
  alCancelar,
}: {
  datos: DatosHorario
  salon: boolean
  ocupado: boolean
  error?: string
  cambiar: (c: Partial<DatosHorario>) => void
  alGuardar: () => void
  alCancelar: () => void
}) {
  return (
    <div className={e.horario} role="group" aria-label="Horario">
      <div className={e.excepcionFechas}>
        <TextField
          label="Nombre"
          value={datos.nombre}
          maxLength={30}
          placeholder="Ej. Noche"
          onChange={(v) => cambiar({ nombre: v.target.value })}
        />
        <TextField
          label={salon ? 'Entregas el lugar' : 'Empiezas'}
          type="time"
          value={datos.inicio}
          onChange={(v) => cambiar({ inicio: v.target.value })}
        />
        <TextField
          label={salon ? 'Te lo regresan' : 'Terminas'}
          type="time"
          value={datos.fin}
          onChange={(v) => cambiar({ fin: v.target.value })}
        />
      </div>
      {datos.inicio && datos.fin && <p className={styles.atenuado}>{textoDuracion(datos)}</p>}
      {error && (
        <p className={e.falta} role="alert">
          {error}
        </p>
      )}
      <div className={e.accionesHorario}>
        <button type="button" className={styles.botonOscuro} disabled={ocupado} onClick={alGuardar}>
          Guardar horario
        </button>
        <button type="button" className={styles.botonContorno} onClick={alCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  )
}
