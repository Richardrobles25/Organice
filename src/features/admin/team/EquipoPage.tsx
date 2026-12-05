import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, Checkbox, TextField } from '@/shared/components'
import { formatDate, formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import {
  cambiarRoles,
  invitar,
  leerEquipo,
  leerInvitaciones,
  nombreRoles,
  reactivar,
  reiniciarVerificacion,
  revocarInvitacion,
  suspender,
  type Invitacion,
  type Miembro,
  type Rol,
} from './api'
import { useCodigoReciente } from './codigoReciente'
import { Paginacion } from './Paginacion'
import { usePaginas } from './paginas'
import s from './Equipo.module.css'

// Pieza 1.11 · RF-123 · Equipo: los dueños invitan a Soporte y Finanzas, les cambian el rol, los
// suspenden o les reinician la verificación en dos pasos. A una cuenta de dueño no se le cambia nada
// desde aquí (solo directo en la base). Los cambios piden volver a escribir el código.

let avisos = 0

export function EquipoPage() {
  return (
    <MarcoAdmin seccion="equipo">
      <Equipo />
    </MarcoAdmin>
  )
}

type Aviso = { tipo: 'error' | 'success'; texto: string; clave: number }

function Equipo() {
  const { client } = useAuth()
  const { conCodigo, dialogo } = useCodigoReciente()
  const [miembros, setMiembros] = useState<Miembro[]>()
  const [invitaciones, setInvitaciones] = useState<Invitacion[]>([])
  const [aviso, setAviso] = useState<Aviso>()
  // Cambia después de cada cambio para volver a leer la lista.
  const [version, setVersion] = useState(0)
  const pagMiembros = usePaginas(miembros, 8)
  const pagInv = usePaginas(invitaciones, 5)

  useEffect(() => {
    let vigente = true
    Promise.all([leerEquipo(client), leerInvitaciones(client)]).then(
      ([m, i]) => {
        if (!vigente) return
        setMiembros(m)
        setInvitaciones(i)
      },
      () =>
        vigente &&
        setAviso({ tipo: 'error', texto: 'No pudimos cargar el equipo.', clave: ++avisos }),
    )
    return () => {
      vigente = false
    }
  }, [client, version])

  /** Hace un cambio (pidiendo el código si hace falta), avisa y vuelve a leer la lista. */
  async function hacer(accion: () => Promise<void>, listo: string) {
    try {
      await conCodigo(accion)
      setVersion((n) => n + 1)
      setAviso({ tipo: 'success', texto: listo, clave: ++avisos })
      return true
    } catch (e) {
      if ((e as Error).message !== 'cancelado')
        setAviso({ tipo: 'error', texto: (e as Error).message, clave: ++avisos })
      return false
    }
  }

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Equipo</h1>
          <p className={b.atenuado}>
            Invita a quien atiende clientes (Soporte) o lleva el dinero (Finanzas). Cada quien usa
            una cuenta solo para trabajar y entra con verificación en dos pasos.
          </p>
        </div>
      </header>
      {dialogo}
      {aviso && (
        <Alert
          key={aviso.clave}
          type={aviso.tipo}
          title={aviso.texto}
          duracion={aviso.tipo === 'success' ? 4000 : undefined}
        />
      )}

      <Invitar
        alInvitar={(datos) =>
          hacer(() => invitar(client, datos), `Le mandamos la invitación a ${datos.correo}.`)
        }
      />

      {invitaciones.length > 0 && (
        <section className={s.bloque} aria-labelledby="pendientes">
          <Paginacion paginas={pagInv} nombre="invitaciones">
            <h2 id="pendientes">Invitaciones pendientes</h2>
          </Paginacion>
          <ul className={b.lista}>
            {pagInv.visibles.map((i) => (
              <li key={i.id} className={s.fila}>
                <div className={b.datos}>
                  <strong>{i.nombre || i.correo}</strong>
                  <span>
                    {i.correo} · {nombreRoles(i.roles)}
                    {i.soloLectura ? ' (solo lectura)' : ''}
                  </span>
                  <span>Vence el {formatDateTime(i.vence)}</span>
                </div>
                <button
                  type="button"
                  className={b.cancelar}
                  onClick={() =>
                    void hacer(() => revocarInvitacion(client, i.id), 'Cancelaste la invitación.')
                  }
                >
                  Cancelar invitación
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={s.bloque} aria-labelledby="miembros">
        <Paginacion paginas={pagMiembros} nombre="personas del equipo">
          <h2 id="miembros">Quién está en el equipo</h2>
        </Paginacion>
        {!miembros ? (
          <div className={b.cargando} aria-busy="true" />
        ) : (
          <ul className={b.lista}>
            {pagMiembros.visibles.map((m) => (
              <FilaMiembro key={m.id} miembro={m} hacer={hacer} />
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function Invitar({
  alInvitar,
}: {
  alInvitar: (datos: {
    correo: string
    nombre: string
    roles: Rol[]
    soloLectura: boolean
  }) => Promise<boolean>
}) {
  const [nombre, setNombre] = useState('')
  const [correo, setCorreo] = useState('')
  const [roles, setRoles] = useState<Rol[]>(['soporte'])
  const [soloLectura, setSoloLectura] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const soloFinanzas = roles.length === 1 && roles[0] === 'finanzas'

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    const listo = await alInvitar({
      correo: correo.trim(),
      nombre: nombre.trim(),
      roles,
      soloLectura: soloFinanzas && soloLectura,
    })
    setEnviando(false)
    if (listo) {
      setNombre('')
      setCorreo('')
    }
  }

  return (
    <form className={s.invitar} onSubmit={enviar} aria-label="Invitar al equipo">
      <h2>Invitar a alguien</h2>
      <div className={s.campos}>
        <TextField label="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <TextField
          label="Correo"
          type="email"
          value={correo}
          placeholder="Uno que no use para su cuenta personal"
          onChange={(e) => setCorreo(e.target.value)}
        />
      </div>
      <ElegirRoles
        roles={roles}
        soloLectura={soloLectura}
        onRoles={setRoles}
        onSoloLectura={setSoloLectura}
      />
      <div>
        <Button
          type="submit"
          loading={enviando}
          disabled={!correo.trim() || !nombre.trim() || roles.length === 0}
        >
          Mandar invitación
        </Button>
      </div>
    </form>
  )
}

function ElegirRoles({
  roles,
  soloLectura,
  onRoles,
  onSoloLectura,
}: {
  roles: Rol[]
  soloLectura: boolean
  onRoles: (roles: Rol[]) => void
  onSoloLectura: (si: boolean) => void
}) {
  const soloFinanzas = roles.length === 1 && roles[0] === 'finanzas'
  const cambiar = (rol: Rol, si: boolean) =>
    onRoles(si ? [...roles, rol].sort() : roles.filter((r) => r !== rol))
  return (
    <fieldset className={s.roles}>
      <legend>Rol</legend>
      <Checkbox
        checked={roles.includes('soporte')}
        onChange={(e) => cambiar('soporte', e.target.checked)}
      >
        Soporte: aprobaciones, disputas y moderación, sin ver dinero
      </Checkbox>
      <Checkbox
        checked={roles.includes('finanzas')}
        onChange={(e) => cambiar('finanzas', e.target.checked)}
      >
        Finanzas: cobros, reembolsos, pagos a proveedores y reportes
      </Checkbox>
      {soloFinanzas && (
        <Checkbox checked={soloLectura} onChange={(e) => onSoloLectura(e.target.checked)}>
          Solo lectura (por ejemplo, para el contador)
        </Checkbox>
      )}
    </fieldset>
  )
}

function FilaMiembro({
  miembro: m,
  hacer,
}: {
  miembro: Miembro
  hacer: (accion: () => Promise<void>, listo: string) => Promise<boolean>
}) {
  const { client } = useAuth()
  const [abierto, setAbierto] = useState<'roles' | 'suspender' | null>(null)
  const [roles, setRoles] = useState<Rol[]>(m.roles)
  const [soloLectura, setSoloLectura] = useState(m.soloLectura)
  const [motivo, setMotivo] = useState('')
  const dueno = m.roles.includes('dueno')
  const nombre = m.nombre || m.correo

  return (
    <li className={s.fila}>
      <div className={b.datos}>
        <Link to={`/admin/equipo/${m.id}`} className={b.nombreEnlace}>
          {nombre}
        </Link>
        <span>
          {m.correo} · {nombreRoles(m.roles)}
          {m.soloLectura ? ' (solo lectura)' : ''}
        </span>
        <span>
          {m.ultimoAcceso ? `Último acceso: ${formatDateTime(m.ultimoAcceso)}` : 'Aún no entra'}
          {' · '}en el equipo desde {formatDate(m.ingreso)}
        </span>
        {m.estado === 'suspendido' && m.motivo && <span>Motivo: {m.motivo}</span>}
      </div>
      <div className={s.etiquetas}>
        {m.estado === 'suspendido' && (
          <span className={b.estado} data-estado="suspendido">
            Suspendido
          </span>
        )}
        {!m.dosPasos && (
          <span className={b.estado} data-estado="pendiente">
            Sin dos pasos
          </span>
        )}
      </div>
      {dueno ? (
        <span className={b.atenuado}>Se cambia solo en la base</span>
      ) : (
        <div className={s.accionesFila}>
          {m.estado === 'activo' ? (
            <>
              <button type="button" className={b.cambiar} onClick={() => setAbierto('roles')}>
                Cambiar rol
              </button>
              <button type="button" className={b.cambiar} onClick={() => setAbierto('suspender')}>
                Suspender
              </button>
            </>
          ) : (
            <button
              type="button"
              className={b.cambiar}
              onClick={() =>
                void hacer(() => reactivar(client, m.id), `${nombre} ya puede entrar.`)
              }
            >
              Reactivar
            </button>
          )}
          {m.dosPasos && (
            <button
              type="button"
              className={b.cancelar}
              onClick={() =>
                void hacer(
                  () => reiniciarVerificacion(client, m.id),
                  `${nombre} activará sus dos pasos de nuevo al entrar.`,
                )
              }
            >
              Reiniciar dos pasos
            </button>
          )}
        </div>
      )}

      {abierto === 'roles' && (
        <form
          className={s.desplegable}
          onSubmit={(e) => {
            e.preventDefault()
            const solo = soloLectura && roles.length === 1 && roles[0] === 'finanzas'
            void hacer(
              () => cambiarRoles(client, m.id, roles, solo),
              `${nombre} ahora es ${nombreRoles(roles)}.`,
            ).then((listo) => listo && setAbierto(null))
          }}
        >
          <ElegirRoles
            roles={roles.filter((r) => r !== 'dueno')}
            soloLectura={soloLectura}
            onRoles={setRoles}
            onSoloLectura={setSoloLectura}
          />
          <div className={b.botones}>
            <Button type="submit" disabled={roles.length === 0}>
              Guardar
            </Button>
            <button type="button" className={b.cancelar} onClick={() => setAbierto(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {abierto === 'suspender' && (
        <form
          className={s.desplegable}
          onSubmit={(e) => {
            e.preventDefault()
            void hacer(
              () => suspender(client, m.id, motivo),
              `Suspendiste a ${nombre}. Ya no puede entrar al panel.`,
            ).then((listo) => listo && setAbierto(null))
          }}
        >
          <TextField
            label="Motivo"
            value={motivo}
            maxLength={200}
            placeholder="Ej. Ya no trabaja con nosotros"
            onChange={(e) => setMotivo(e.target.value)}
          />
          <div className={b.botones}>
            <Button type="submit" disabled={motivo.trim().length < 5}>
              Suspender
            </Button>
            <button type="button" className={b.cancelar} onClick={() => setAbierto(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </li>
  )
}
