import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, TextField } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import { leerNegocios, type NegocioAdmin } from '../business/api'
import b from '../business/Admin.module.css'
import {
  cambiarComisionGeneral,
  cambiarTarifaServicio,
  leerConfiguracion,
  puede,
  type Configuracion,
} from './api'
import { useCodigoReciente } from './codigoReciente'
import { Paginacion } from './Paginacion'
import { usePaginas } from './paginas'
import { usePermisosEquipo } from './usePanel'
import s from './Equipo.module.css'

// Pieza 1.11 · RF-095 · Configuración general: comisión general, tarifa de servicio al cliente y
// proveedores fundadores. Finanzas la ve; solo un dueño la cambia, con su código reciente y un motivo.
// Las comisiones de cada fundador se cambian en Negocios.

const porciento = (x: number) => `${Math.round(x * 1000) / 10} %`
let avisos = 0

export function ConfiguracionPage() {
  return (
    <MarcoAdmin seccion="configuracion">
      <Configuracion />
    </MarcoAdmin>
  )
}

function Configuracion() {
  const { client } = useAuth()
  const permisos = usePermisosEquipo()
  const cambia = puede(permisos, 'configurar')
  const { conCodigo, dialogo } = useCodigoReciente()
  const [config, setConfig] = useState<Configuracion>()
  const [fundadores, setFundadores] = useState<NegocioAdmin[]>()
  const [editando, setEditando] = useState<'comision' | 'tarifa' | null>(null)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()
  const [version, setVersion] = useState(0)
  const paginasF = usePaginas(fundadores, 8)

  useEffect(() => {
    let vigente = true
    leerConfiguracion(client).then(
      (c) => vigente && setConfig(c),
      () =>
        vigente &&
        setAviso({ tipo: 'error', texto: 'No pudimos leer la configuración.', clave: ++avisos }),
    )
    leerNegocios(client).then(
      (n) => vigente && setFundadores(n.filter((x) => x.comisionPropia)),
      () => vigente && setFundadores([]),
    )
    return () => {
      vigente = false
    }
  }, [client, version])

  async function guardar(accion: () => Promise<void>, listo: string) {
    try {
      await conCodigo(accion)
      setEditando(null)
      setVersion((n) => n + 1)
      setAviso({ tipo: 'success', texto: listo, clave: ++avisos })
    } catch (e) {
      if ((e as Error).message !== 'cancelado')
        setAviso({ tipo: 'error', texto: (e as Error).message, clave: ++avisos })
    }
  }

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Configuración</h1>
          <p className={b.atenuado}>
            Lo que cambies aquí afecta a todos los cobros desde ese momento.{' '}
            {cambia
              ? 'Cada cambio pide de nuevo tu código y queda en la bitácora con su motivo.'
              : 'Solo un dueño la cambia.'}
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
      <section className={s.ajustes} aria-labelledby="cobros">
        <header className={s.ajustesCab}>
          <h2 id="cobros">Cobros</h2>
        </header>
        {!config ? (
          <div className={b.cargando} aria-busy="true" />
        ) : (
          <>
            <section className={s.ajuste} aria-label="Comisión general">
              <div className={s.ajusteTexto}>
                <strong>Comisión general</strong>
                <span>Se cobra al proveedor en cada reserva. No hay plan Premium por ahora.</span>
              </div>
              <div className={s.ajusteValor}>
                <strong>{porciento(config.comisionGeneral)}</strong>
              </div>
              {cambia && editando !== 'comision' && (
                <button type="button" className={b.cambiar} onClick={() => setEditando('comision')}>
                  Cambiar
                </button>
              )}
              {cambia && editando === 'comision' && (
                <Cambio
                  etiqueta="Nueva comisión"
                  inicial={String(Math.round(config.comisionGeneral * 1000) / 10)}
                  sufijo="%"
                  alGuardar={(v, motivo) =>
                    guardar(
                      () => cambiarComisionGeneral(client, Number(v) / 100, motivo),
                      `La comisión general ahora es ${v} %.`,
                    )
                  }
                  alCancelar={() => setEditando(null)}
                />
              )}
            </section>
            <section className={s.ajuste} aria-label="Tarifa de servicio">
              <div className={s.ajusteTexto}>
                <strong>Tarifa de servicio al cliente</strong>
                <span>
                  Se muestra como “Tarifa de servicio ORGANICE” en el pago.
                  {!config.tarifa.activa &&
                    ' Apagada durante la beta cerrada; recuerda encenderla en el lanzamiento público.'}
                </span>
              </div>
              <div className={s.ajusteValor}>
                <strong>{porciento(config.tarifa.porcentaje)}</strong>
                <span className={b.estado} data-estado={config.tarifa.activa ? '' : 'pendiente'}>
                  {config.tarifa.activa ? 'Encendida' : 'Apagada'}
                </span>
              </div>
              {cambia && editando !== 'tarifa' && (
                <button type="button" className={b.cambiar} onClick={() => setEditando('tarifa')}>
                  {config.tarifa.activa ? 'Apagar' : 'Encender'}
                </button>
              )}
              {cambia && editando === 'tarifa' && (
                <Cambio
                  etiqueta={config.tarifa.activa ? 'Apagar la tarifa' : 'Encender la tarifa'}
                  alGuardar={(_, motivo) =>
                    guardar(
                      () => cambiarTarifaServicio(client, !config.tarifa.activa, motivo),
                      config.tarifa.activa
                        ? 'Apagaste la tarifa de servicio.'
                        : 'Encendiste la tarifa de servicio.',
                    )
                  }
                  alCancelar={() => setEditando(null)}
                />
              )}
            </section>
          </>
        )}
      </section>
      <section className={s.ajustes} aria-labelledby="fundadores">
        <header className={s.ajustesCab}>
          <Paginacion paginas={paginasF} nombre="fundadores">
            <div className={s.ajusteTexto}>
              <h2 id="fundadores">Proveedores fundadores</h2>
              <span>Comisión propia de 0 % a la general, con su motivo.</span>
            </div>
          </Paginacion>
        </header>
        {!fundadores ? (
          <div className={b.cargando} aria-busy="true" />
        ) : fundadores.length === 0 ? (
          <div className={s.ajusteVacio}>
            <span>Todavía no hay fundadores. Se marcan desde la ficha de cada negocio.</span>
            <Link to="/admin/negocios" className={b.cambiar}>
              Ir a Negocios
            </Link>
          </div>
        ) : (
          paginasF.visibles.map((n) => (
            <div key={n.id} className={s.ajuste}>
              <div className={s.ajusteTexto}>
                <strong>{n.nombre}</strong>
                <span>
                  {n.dueno || n.correo} · desde {formatDate(n.creado)}
                </span>
              </div>
              <div className={s.ajusteValor}>
                <strong>{porciento(n.comision ?? 0)}</strong>
              </div>
              <Link to={`/admin/negocios/${n.id}`} className={b.cambiar}>
                Ver
              </Link>
            </div>
          ))
        )}
      </section>
    </>
  )
}

function Cambio({
  etiqueta,
  inicial,
  sufijo,
  alGuardar,
  alCancelar,
}: {
  etiqueta: string
  inicial?: string
  sufijo?: string
  alGuardar: (valor: string, motivo: string) => Promise<void>
  alCancelar: () => void
}) {
  const [valor, setValor] = useState(inicial ?? '')
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  async function enviar(e: FormEvent) {
    e.preventDefault()
    setGuardando(true)
    await alGuardar(valor, motivo)
    setGuardando(false)
  }
  return (
    <form className={s.desplegable} onSubmit={enviar}>
      {inicial !== undefined && (
        <TextField
          label={etiqueta}
          inputMode="decimal"
          value={valor}
          trailing={sufijo ? <span className={b.sufijo}>{sufijo}</span> : undefined}
          onChange={(e) => setValor(e.target.value.replace(/[^\d.]/g, '').slice(0, 5))}
        />
      )}
      <TextField
        label="Motivo (queda en la bitácora)"
        value={motivo}
        maxLength={160}
        onChange={(e) => setMotivo(e.target.value)}
      />
      <div className={b.botones}>
        <Button type="submit" loading={guardando} disabled={motivo.trim().length < 5}>
          {inicial === undefined ? etiqueta : 'Guardar'}
        </Button>
        <button type="button" className={b.cancelar} onClick={alCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
