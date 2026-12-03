import { useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, AppHeader, Button, TextField } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { ESTADOS, fijarComision, leerNegocios, soyAdmin, type NegocioAdmin } from './api'
import s from './Admin.module.css'

// Bloque B1 · RF-095 · Administración · Negocios: la comisión de cada negocio. Todos pagan la
// general (7 %); a un proveedor fundador administración le pone una propia, con su motivo, y el
// cambio queda en la bitácora. Por ahora no hay plan Premium.

const porciento = (tasa: number) => `${Math.round(tasa * 1000) / 10} %`
const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

let avisos = 0

export function NegociosAdminPage() {
  const { client, session, loading } = useAuth()
  const [admin, setAdmin] = useState<boolean>()
  const [negocios, setNegocios] = useState<NegocioAdmin[]>()
  const [buscar, setBuscar] = useState('')
  const [editando, setEditando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  useEffect(() => {
    if (!session) return
    soyAdmin(client).then(setAdmin)
  }, [client, session])

  useEffect(() => {
    if (!admin) return
    leerNegocios(client).then(setNegocios, () =>
      setAviso({ tipo: 'error', texto: 'No pudimos cargar los negocios.', clave: ++avisos }),
    )
  }, [client, admin])

  if (!loading && !session) return <Navigate to="/iniciar-sesion" replace />
  if (admin === false) return <Navigate to="/" replace />

  const lista = (negocios ?? []).filter((n) =>
    sinAcentos(`${n.nombre} ${n.dueno} ${n.correo}`).includes(sinAcentos(buscar.trim())),
  )
  const nombre = String(session?.user.user_metadata?.full_name ?? session?.user.email ?? '')

  async function guardar(n: NegocioAdmin, tasa: number | null, motivo: string) {
    try {
      await fijarComision(client, n.id, tasa, motivo)
      setNegocios(await leerNegocios(client))
      setEditando(null)
      setAviso({
        tipo: 'success',
        texto:
          tasa === null
            ? `${n.nombre} vuelve a la comisión general.`
            : `${n.nombre} ahora paga ${porciento(tasa)} de comisión.`,
        clave: ++avisos,
      })
    } catch (e) {
      setAviso({ tipo: 'error', texto: (e as Error).message, clave: ++avisos })
    }
  }

  return (
    <div className={s.pagina}>
      <AppHeader
        etiqueta="Administración"
        logoHref="/admin/negocios"
        links={[{ label: 'Negocios', href: '/admin/negocios', active: true }]}
        account={{ name: nombre, onSignOut: () => void client.auth.signOut() }}
      />
      <main className={s.contenido}>
        <header className={s.encabezado}>
          <div>
            <h1>Negocios</h1>
            <p className={s.atenuado}>
              Todos pagan la comisión general. A un proveedor fundador ponle una propia; el cambio
              queda en la bitácora con su motivo.
            </p>
          </div>
          <TextField
            label="Buscar"
            value={buscar}
            placeholder="Negocio, dueño o correo"
            onChange={(e) => setBuscar(e.target.value)}
          />
        </header>

        {aviso && (
          <Alert
            key={aviso.clave}
            type={aviso.tipo}
            title={aviso.texto}
            duracion={aviso.tipo === 'success' ? 4000 : undefined}
          />
        )}

        {!negocios ? (
          <div className={s.cargando} aria-busy="true" />
        ) : lista.length === 0 ? (
          <p className={s.vacio}>
            {buscar ? 'Ningún negocio coincide con la búsqueda.' : 'Todavía no hay negocios.'}
          </p>
        ) : (
          <ul className={s.lista}>
            {lista.map((n) => (
              <li key={n.id} className={s.negocio}>
                <div className={s.datos}>
                  <strong>{n.nombre}</strong>
                  <span>
                    {[n.lugar, `desde ${formatDate(n.creado)}`].filter(Boolean).join(' · ')}
                  </span>
                  <span>
                    {n.dueno || 'Sin nombre'} · {n.correo}
                  </span>
                </div>
                <span className={s.estado} data-estado={n.status}>
                  {ESTADOS[n.status] ?? n.status}
                </span>
                <div className={s.comision}>
                  <strong>{porciento(n.comision)}</strong>
                  <span>
                    {n.comisionPropia ? 'Fundador · comisión propia' : 'Comisión general'}
                  </span>
                </div>
                {editando === n.id ? (
                  <EditarComision
                    negocio={n}
                    alGuardar={(tasa, motivo) => guardar(n, tasa, motivo)}
                    alCancelar={() => setEditando(null)}
                  />
                ) : (
                  <button type="button" className={s.cambiar} onClick={() => setEditando(n.id)}>
                    Cambiar comisión
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}

function EditarComision({
  negocio,
  alGuardar,
  alCancelar,
}: {
  negocio: NegocioAdmin
  alGuardar: (tasa: number | null, motivo: string) => Promise<void>
  alCancelar: () => void
}) {
  const [pct, setPct] = useState(negocio.comisionPropia ? String(negocio.comision * 100) : '0')
  const [motivo, setMotivo] = useState(negocio.comisionPropia ? '' : 'Proveedor fundador')
  const [guardando, setGuardando] = useState(false)

  async function enviar(tasa: number | null) {
    setGuardando(true)
    await alGuardar(tasa, motivo)
    setGuardando(false)
  }

  return (
    <form
      className={s.editar}
      onSubmit={(e) => {
        e.preventDefault()
        void enviar(Number(pct) / 100)
      }}
    >
      <TextField
        label="Comisión"
        inputMode="decimal"
        value={pct}
        trailing={<span className={s.sufijo}>%</span>}
        onChange={(e) => setPct(e.target.value.replace(/[^\d.]/g, '').slice(0, 4))}
      />
      <TextField
        label="Motivo"
        value={motivo}
        maxLength={120}
        placeholder="Ej. Proveedor fundador"
        onChange={(e) => setMotivo(e.target.value)}
      />
      <div className={s.botones}>
        <Button type="submit" loading={guardando}>
          Guardar
        </Button>
        {negocio.comisionPropia && (
          <Button
            type="button"
            variant="secondary"
            disabled={guardando}
            onClick={() => void enviar(null)}
          >
            Volver a la general
          </Button>
        )}
        <button type="button" className={s.cancelar} onClick={alCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
