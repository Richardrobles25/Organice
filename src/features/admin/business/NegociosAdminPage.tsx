import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, TextField } from '@/shared/components'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import e from '../team/Equipo.module.css'
import { formatDate } from '@/shared/lib/formato'
import { puede } from '../team/api'
import { useCodigoReciente } from '../team/codigoReciente'
import { usePermisosEquipo } from '../team/usePanel'
import { ESTADOS, fijarComision, leerNegocios, type NegocioAdmin } from './api'
import { MarcoAdmin } from './MarcoAdmin'
import s from './Admin.module.css'

// Bloque B1 · RF-095 · Administración · Negocios: la comisión de cada negocio. Todos pagan la
// general (7 %); a un proveedor fundador administración le pone una propia, con su motivo, y el
// cambio queda en la bitácora. Por ahora no hay plan Premium.
//
// Pieza 1.11: Soporte ve los negocios sin su comisión; Finanzas la ve; solo un dueño la cambia, y
// para eso vuelve a escribir su código de dos pasos.

const porciento = (tasa: number) => `${Math.round(tasa * 1000) / 10} %`

let avisos = 0

type Filtro = 'todos' | 'aprobado' | 'revision' | 'suspendido'
function coincide(n: NegocioAdmin, f: Filtro) {
  if (f === 'aprobado') return n.status === 'aprobado'
  if (f === 'revision') return n.status === 'pendiente' || n.status === 'falta_info'
  if (f === 'suspendido') return n.status === 'suspendido' || n.status === 'rechazado'
  return true
}

export function NegociosAdminPage() {
  return (
    <MarcoAdmin seccion="negocios">
      <Negocios />
    </MarcoAdmin>
  )
}

function Negocios() {
  const { client } = useAuth()
  const permisos = usePermisosEquipo()
  const verDinero = puede(permisos, 'ver_dinero')
  const cambia = puede(permisos, 'configurar')
  const { conCodigo, dialogo } = useCodigoReciente()
  const [negocios, setNegocios] = useState<NegocioAdmin[]>()
  // Filtro por estado; para buscar un negocio está la búsqueda de la barra superior.
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [editando, setEditando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  useEffect(() => {
    leerNegocios(client).then(setNegocios, () =>
      setAviso({ tipo: 'error', texto: 'No pudimos cargar los negocios.', clave: ++avisos }),
    )
  }, [client])

  const lista = (negocios ?? []).filter((n) => coincide(n, filtro))
  const paginas = usePaginas(lista)
  const cuantos = (f: Filtro) => (negocios ?? []).filter((n) => coincide(n, f)).length

  async function guardar(n: NegocioAdmin, tasa: number | null, motivo: string) {
    try {
      await conCodigo(() => fijarComision(client, n.id, tasa, motivo))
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
      if ((e as Error).message === 'cancelado') return
      setAviso({ tipo: 'error', texto: (e as Error).message, clave: ++avisos })
    }
  }

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Negocios</h1>
          <p className={s.atenuado}>
            {!verDinero
              ? 'Los negocios registrados y su estado.'
              : cambia
                ? 'Todos pagan la comisión general. A un proveedor fundador ponle una propia; el cambio queda en la bitácora con su motivo.'
                : 'Todos pagan la comisión general, salvo los fundadores con una propia.'}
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

      <Paginacion paginas={paginas} nombre="negocios">
        <div className={e.chips} role="group" aria-label="Filtrar por estado">
          {(
            [
              ['todos', 'Todos'],
              ['aprobado', 'Aprobados'],
              ['revision', 'En revisión'],
              ['suspendido', 'Suspendidos o rechazados'],
            ] as const
          ).map(([k, tx]) => (
            <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {tx} · {cuantos(k)}
            </button>
          ))}
        </div>
      </Paginacion>

      {!negocios ? (
        <div className={s.cargando} aria-busy="true" />
      ) : lista.length === 0 ? (
        <p className={s.vacio}>
          {filtro !== 'todos' ? 'No hay negocios con ese estado.' : 'Todavía no hay negocios.'}
        </p>
      ) : (
        <ul className={s.lista}>
          {paginas.visibles.map((n) => (
            <li key={n.id} className={s.negocio} data-dinero={verDinero || undefined}>
              <div className={s.datos}>
                <Link to={`/admin/negocios/${n.id}`} className={s.nombreEnlace}>
                  {n.nombre}
                </Link>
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
              {n.comision !== null && (
                <div className={s.comision}>
                  <strong>{porciento(n.comision)}</strong>
                  <span>
                    {n.comisionPropia ? 'Fundador · comisión propia' : 'Comisión general'}
                  </span>
                </div>
              )}
              {!cambia ? null : editando === n.id ? (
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
    </>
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
  const [pct, setPct] = useState(
    negocio.comisionPropia && negocio.comision !== null ? String(negocio.comision * 100) : '0',
  )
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
