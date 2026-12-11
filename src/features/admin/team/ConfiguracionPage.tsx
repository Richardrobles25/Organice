import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, TextField } from '@/shared/components'
import { formatDate, formatMoney } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import { leerNegocios, type NegocioAdmin } from '../business/api'
import b from '../business/Admin.module.css'
import {
  cambiarComisionGeneral,
  cambiarLimite,
  cambiarTarifaServicio,
  leerConfiguracion,
  puede,
  type Configuracion,
  type Limites,
} from './api'
import { useCodigoReciente } from './codigoReciente'
import { Paginacion } from './Paginacion'
import { usePaginas } from './paginas'
import { usePermisosEquipo } from './usePanel'
import s from './Equipo.module.css'

// Pieza 1.11 · RF-095 · Configuración general: comisión general, tarifa de servicio al cliente y
// proveedores fundadores. Finanzas la ve; solo un dueño la cambia, con su código reciente y un motivo.
// Las comisiones de cada fundador se cambian en Negocios. Límites: montos que necesitan a un dueño
// y los de los proveedores (cancelación y respuesta) que bajan su lugar en la búsqueda.

const porciento = (x: number) => `${Math.round(x * 1000) / 10} %`

/** Los límites: cómo se muestran y cómo se escriben (los % se guardan como fracción). */
const LIMITES: {
  clave: keyof Limites
  titulo: string
  ayuda: string
  ver: (v: number) => string
  editar: (v: number) => string
  guardar: (texto: string) => number
  sufijo: string
}[] = [
  {
    clave: 'reembolso_dueno',
    titulo: 'Reembolso que necesita a un dueño',
    ayuda:
      'Finanzas ejecuta sola los reembolsos menores; arriba de este monto, un dueño lo aprueba con su código.',
    ver: (v) => formatMoney(v),
    editar: String,
    guardar: Number,
    sufijo: 'MXN',
  },
  {
    clave: 'multa_dueno',
    titulo: 'Multa que necesita a un dueño',
    ayuda: 'Las multas a proveedores arriba de este monto las aprueba un dueño.',
    ver: (v) => formatMoney(v),
    editar: String,
    guardar: Number,
    sufijo: 'MXN',
  },
  {
    clave: 'multa_proveedor',
    titulo: 'Multa por cancelar fuera de las 24 horas',
    ayuda:
      'Si el proveedor cancela después de sus 24 horas, se le descuenta este porcentaje del precio de la reserva en su siguiente pago.',
    ver: porciento,
    editar: (v) => String(Math.round(v * 1000) / 10),
    guardar: (t) => Number(t) / 100,
    sufijo: '%',
  },
  {
    clave: 'cancelacion_proveedor',
    titulo: 'Tasa de cancelación del proveedor',
    ayuda: 'Arriba de esta tasa, el negocio sale en beige en su ficha y baja en la búsqueda.',
    ver: porciento,
    editar: (v) => String(Math.round(v * 1000) / 10),
    guardar: (t) => Number(t) / 100,
    sufijo: '%',
  },
  {
    clave: 'respuesta_horas',
    titulo: 'Tiempo de respuesta del proveedor',
    ayuda: 'Si tarda más en contestar los mensajes, también baja en la búsqueda.',
    ver: (v) => `${v} h`,
    editar: String,
    guardar: Number,
    sufijo: 'h',
  },
]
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
  const [editando, setEditando] = useState<'comision' | 'tarifa' | keyof Limites | null>(null)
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
      <section className={s.ajustes} aria-labelledby="limites">
        <header className={s.ajustesCab}>
          <div className={s.ajusteTexto}>
            <h2 id="limites">Límites</h2>
            <span>
              Arriba de estos montos, un dueño aprueba. Los de los proveedores bajan su lugar en la
              búsqueda.
            </span>
          </div>
        </header>
        {!config ? (
          <div className={b.cargando} aria-busy="true" />
        ) : (
          LIMITES.map((l) => (
            <section key={l.clave} className={s.ajuste} aria-label={l.titulo}>
              <div className={s.ajusteTexto}>
                <strong>{l.titulo}</strong>
                <span>{l.ayuda}</span>
              </div>
              <div className={s.ajusteValor}>
                <strong>{l.ver(config.limites[l.clave])}</strong>
              </div>
              {cambia && editando !== l.clave && (
                <button type="button" className={b.cambiar} onClick={() => setEditando(l.clave)}>
                  Cambiar
                </button>
              )}
              {cambia && editando === l.clave && (
                <Cambio
                  etiqueta={l.titulo}
                  inicial={l.editar(config.limites[l.clave])}
                  sufijo={l.sufijo}
                  alGuardar={(v, motivo) =>
                    guardar(
                      () => cambiarLimite(client, l.clave, l.guardar(v), motivo),
                      `${l.titulo}: ahora ${l.ver(l.guardar(v))}.`,
                    )
                  }
                  alCancelar={() => setEditando(null)}
                />
              )}
            </section>
          ))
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
