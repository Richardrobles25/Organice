import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, Checkbox, TextField } from '@/shared/components'
import { formatDate, formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import {
  ACCIONES,
  cambiarRoles,
  leerBitacora,
  leerEquipo,
  nombreRoles,
  reactivar,
  reiniciarVerificacion,
  suspender,
  type Miembro,
  type Registro,
  type Rol,
} from './api'
import { useCodigoReciente } from './codigoReciente'
import { Paginacion } from './Paginacion'
import { usePaginas } from './paginas'
import s from './Equipo.module.css'

// Pieza 1.11 · RF-123 · Una persona del equipo: sus roles, su verificación en dos pasos, lo que ha
// hecho (bitácora) y las acciones del dueño: cambiar el rol, suspender, reactivar y reiniciar los dos
// pasos. A una cuenta de dueño no se le cambia nada desde aquí.

let avisos = 0

export function PersonaEquipoPage() {
  return (
    <MarcoAdmin seccion="equipo">
      <Persona />
    </MarcoAdmin>
  )
}

function Persona() {
  const { id = '' } = useParams()
  const { client } = useAuth()
  const { conCodigo, dialogo } = useCodigoReciente()
  const [miembro, setMiembro] = useState<Miembro | null>()
  const [actividad, setActividad] = useState<Registro[]>()
  const [roles, setRoles] = useState<Rol[]>([])
  const [motivo, setMotivo] = useState('')
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()
  const [version, setVersion] = useState(0)
  const paginas = usePaginas(actividad, 8)

  useEffect(() => {
    let vigente = true
    leerEquipo(client).then(
      (lista) => {
        if (!vigente) return
        const m = lista.find((x) => x.id === id) ?? null
        setMiembro(m)
        if (m) setRoles(m.roles.filter((r) => r !== 'dueno'))
      },
      () => vigente && setMiembro(null),
    )
    leerBitacora(client, { actor: id }).then(
      (r) => vigente && setActividad(r),
      () => vigente && setActividad([]),
    )
    return () => {
      vigente = false
    }
  }, [client, id, version])

  async function hacer(accion: () => Promise<void>, listo: string) {
    try {
      await conCodigo(accion)
      setVersion((n) => n + 1)
      setMotivo('')
      setAviso({ tipo: 'success', texto: listo, clave: ++avisos })
    } catch (e) {
      if ((e as Error).message !== 'cancelado')
        setAviso({ tipo: 'error', texto: (e as Error).message, clave: ++avisos })
    }
  }

  if (miembro === undefined) return <div className={b.cargando} aria-busy="true" />
  if (miembro === null) return <p className={b.vacio}>Esa persona no está en el equipo.</p>
  const dueno = miembro.roles.includes('dueno')
  const nombre = miembro.nombre || miembro.correo

  return (
    <>
      <Link to="/admin/equipo" className={b.migas}>
        Equipo / {nombre}
      </Link>
      {dialogo}
      {aviso && (
        <Alert
          key={aviso.clave}
          type={aviso.tipo}
          title={aviso.texto}
          duracion={aviso.tipo === 'success' ? 4000 : undefined}
        />
      )}
      <header className={b.encabezado}>
        <div>
          <h1>{nombre}</h1>
          <p className={b.atenuado}>
            {nombreRoles(miembro.roles)}
            {miembro.soloLectura ? ' (solo lectura)' : ''} · en el equipo desde{' '}
            {formatDate(miembro.ingreso)}
          </p>
        </div>
        <span
          className={b.estado}
          data-estado={miembro.estado === 'suspendido' ? 'suspendido' : undefined}
        >
          {miembro.estado === 'suspendido' ? 'Suspendido' : 'Activo'}
        </span>
      </header>
      <div className={s.kpis}>
        <div className={s.kpi}>
          <span>Correo</span>
          <small>{miembro.correo}</small>
        </div>
        <div className={s.kpi}>
          <span>Dos pasos</span>
          <small>{miembro.dosPasos ? 'Activos' : 'Sin activar · no puede entrar al panel'}</small>
        </div>
        <div className={s.kpi}>
          <span>Último acceso</span>
          <small>
            {miembro.ultimoAcceso ? formatDateTime(miembro.ultimoAcceso) : 'Aún no entra'}
          </small>
        </div>
      </div>
      <div className={s.dosColumnas}>
        <section className={s.tarjetaPanel} aria-label="Actividad">
          <Paginacion paginas={paginas} nombre="actividad">
            <h2>Lo que ha hecho</h2>
          </Paginacion>
          {(actividad ?? []).length === 0 && (
            <p className={b.atenuado}>Todavía no hay nada en la bitácora.</p>
          )}
          {paginas.visibles.map((r) => (
            <div key={r.id} className={s.renglonPanel}>
              <span>
                <strong>{ACCIONES[r.accion] ?? r.accion}</strong>
                <small>{r.entidad}</small>
              </span>
              <small>{formatDateTime(r.cuando)}</small>
            </div>
          ))}
        </section>
        <section className={s.tarjetaPanel} aria-label="Acciones">
          <div className={s.tarjetaCab}>
            <h2>Acciones</h2>
          </div>
          {dueno ? (
            <p className={b.atenuado}>
              A una cuenta de dueño no se le cambia nada desde aquí; solo directo en la base.
            </p>
          ) : (
            <div className={s.desplegable}>
              <fieldset className={s.roles}>
                <legend>Rol</legend>
                <Checkbox
                  checked={roles.includes('soporte')}
                  onChange={(e) =>
                    setRoles(
                      e.target.checked
                        ? [...roles, 'soporte']
                        : roles.filter((r) => r !== 'soporte'),
                    )
                  }
                >
                  Soporte: sin dinero
                </Checkbox>
                <Checkbox
                  checked={roles.includes('finanzas')}
                  onChange={(e) =>
                    setRoles(
                      e.target.checked
                        ? [...roles, 'finanzas']
                        : roles.filter((r) => r !== 'finanzas'),
                    )
                  }
                >
                  Finanzas: cobros y reembolsos
                </Checkbox>
              </fieldset>
              <div>
                <Button
                  variant="secondary"
                  disabled={roles.length === 0}
                  onClick={() =>
                    void hacer(
                      () =>
                        cambiarRoles(
                          client,
                          miembro.id,
                          roles.sort(),
                          miembro.soloLectura && roles.join() === 'finanzas',
                        ),
                      `${nombre} ahora es ${nombreRoles(roles)}.`,
                    )
                  }
                >
                  Guardar rol
                </Button>
              </div>
              {miembro.dosPasos && (
                <div>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      void hacer(
                        () => reiniciarVerificacion(client, miembro.id),
                        `${nombre} activará sus dos pasos de nuevo.`,
                      )
                    }
                  >
                    Reiniciar dos pasos
                  </Button>
                </div>
              )}
              {miembro.estado === 'activo' ? (
                <>
                  <TextField
                    label="Motivo para suspender"
                    value={motivo}
                    maxLength={200}
                    onChange={(e) => setMotivo(e.target.value)}
                  />
                  <div>
                    <Button
                      variant="secondary"
                      disabled={motivo.trim().length < 5}
                      onClick={() =>
                        void hacer(
                          () => suspender(client, miembro.id, motivo),
                          `Suspendiste a ${nombre}.`,
                        )
                      }
                    >
                      Suspender del equipo
                    </Button>
                  </div>
                </>
              ) : (
                <div>
                  <Button
                    onClick={() =>
                      void hacer(() => reactivar(client, miembro.id), `${nombre} ya puede entrar.`)
                    }
                  >
                    Reactivar
                  </Button>
                </div>
              )}
              <p className={b.atenuado}>
                Cada cambio te pide de nuevo tu código y queda en la bitácora.
              </p>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
