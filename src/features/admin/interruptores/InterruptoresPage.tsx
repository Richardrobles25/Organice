import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/features/auth'
import { Alert, Button, TextField } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { olvidarInterruptores, type Interruptor } from '@/shared/lib/interruptores'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import t from '../comun/Tabla.module.css'
import { ErrorEquipo } from '../team/api'
import { useCodigoReciente } from '../team/codigoReciente'

// Pieza 1.11 · Interruptores (Figma · "Dueño · Interruptores"): apagar una parte de la app sin
// publicar código. Solo un dueño, con su código reciente y un motivo; apagado sale en rojo. La base
// rechaza lo nuevo mientras esté apagado y lo que ya existía sigue igual.

type Fila = {
  clave: Interruptor
  encendido: boolean
  cambiado: string | null
  por: string | null
  motivo: string | null
}

const QUE: Record<Interruptor, { nombre: string; apaga: string }> = {
  pagos_oxxo: { nombre: 'Pagos con OXXO', apaga: 'No se ofrece OXXO al pagar' },
  pagos_spei: { nombre: 'Pagos con SPEI', apaga: 'No se ofrece SPEI al pagar' },
  registro_proveedores: {
    nombre: 'Registro de proveedores',
    apaga: 'No se pueden registrar negocios nuevos',
  },
  video_rostro: {
    nombre: 'Video del rostro',
    apaga: 'El registro de proveedores ya no pide el video',
  },
  reservas: { nombre: 'Reservas nuevas', apaga: 'Nadie puede apartar; lo apartado sigue igual' },
  invitaciones: {
    nombre: 'Invitaciones digitales',
    apaga: 'No se pueden crear invitaciones nuevas',
  },
  chat: { nombre: 'Chat', apaga: 'No se mandan mensajes nuevos' },
}

const ORDEN = Object.keys(QUE) as Interruptor[]
const COLUMNAS = 'minmax(0, 1fr) minmax(0, 1.3fr) 110px minmax(0, 0.8fr) 110px 90px'

async function leer(client: SupabaseClient): Promise<Fila[]> {
  const { data, error } = await client.rpc('interruptores_detalle')
  if (error) throw new ErrorEquipo(error.message, error.code)
  const filas = (data ?? []) as Fila[]
  return ORDEN.map((k) => filas.find((f) => f.clave === k)).filter((f): f is Fila => !!f)
}

async function cambiar(
  client: SupabaseClient,
  clave: Interruptor,
  encendido: boolean,
  motivo: string,
) {
  const { error } = await client.rpc('cambiar_interruptor', {
    p_clave: clave,
    p_encendido: encendido,
    p_motivo: motivo,
  })
  if (error) throw new ErrorEquipo(error.message, error.code)
}

let avisos = 0

export function InterruptoresPage() {
  return (
    <MarcoAdmin seccion="interruptores">
      <Interruptores />
    </MarcoAdmin>
  )
}

function Interruptores() {
  const { client } = useAuth()
  const { conCodigo, dialogo } = useCodigoReciente()
  const [filas, setFilas] = useState<Fila[]>()
  const [error, setError] = useState(false)
  const [version, setVersion] = useState(0)
  const [editando, setEditando] = useState<Fila>()
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  useEffect(() => {
    let vigente = true
    leer(client).then(
      (f) => vigente && setFilas(f),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client, version])

  async function guardar() {
    if (!editando) return
    setGuardando(true)
    try {
      await conCodigo(() => cambiar(client, editando.clave, !editando.encendido, motivo))
      olvidarInterruptores()
      setAviso({
        tipo: 'success',
        texto: `${editando.encendido ? 'Apagaste' : 'Encendiste'} ${QUE[editando.clave].nombre}.`,
        clave: ++avisos,
      })
      setEditando(undefined)
      setMotivo('')
      setVersion((n) => n + 1)
    } catch (err) {
      if ((err as Error).message !== 'cancelado')
        setAviso({ tipo: 'error', texto: (err as Error).message, clave: ++avisos })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <>
      {dialogo}
      <header className={b.encabezado}>
        <div>
          <h1>Interruptores</h1>
          <p className={b.atenuado}>
            Apaga una parte de la app sin publicar código, por ejemplo si un medio de pago falla.
            Solo un dueño, con su código y un motivo.
          </p>
        </div>
      </header>
      {aviso && (
        <Alert
          key={aviso.clave}
          type={aviso.tipo}
          title={aviso.texto}
          duracion={aviso.tipo === 'success' ? 4000 : undefined}
        />
      )}
      {error && <Alert type="error" title="No pudimos cargar los interruptores." />}

      {!filas && !error ? (
        <div className={b.cargando} aria-busy="true" />
      ) : (
        filas && (
          <div
            className={t.tabla}
            role="table"
            aria-label="Interruptores"
            style={{ '--columnas': COLUMNAS } as React.CSSProperties}
          >
            <div className={`${t.fila} ${t.cab}`} role="row">
              <span role="columnheader">Función</span>
              <span role="columnheader">Qué pasa si se apaga</span>
              <span role="columnheader">Último cambio</span>
              <span role="columnheader">Por</span>
              <span role="columnheader">Estado</span>
              <span role="columnheader" />
            </div>
            {filas.map((f) => (
              <div key={f.clave} className={t.fila} role="row">
                <span className={t.principal} role="cell">
                  <strong>{QUE[f.clave].nombre}</strong>
                  {f.motivo && <small>{f.motivo}</small>}
                </span>
                <span role="cell">{QUE[f.clave].apaga}</span>
                <span role="cell">{f.cambiado ? formatDate(f.cambiado) : 'Nunca'}</span>
                <span role="cell">{f.por ?? ''}</span>
                <span role="cell">
                  <span className={b.estado} data-estado={f.encendido ? undefined : 'suspendido'}>
                    {f.encendido ? 'Encendido' : 'Apagado'}
                  </span>
                </span>
                <button
                  type="button"
                  className={t.ver}
                  aria-label={`${f.encendido ? 'Apagar' : 'Encender'} ${QUE[f.clave].nombre}`}
                  onClick={() => {
                    setEditando(f)
                    setMotivo('')
                  }}
                >
                  {f.encendido ? 'Apagar' : 'Encender'}
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {editando && (
        <section className={b.tarjeta} aria-labelledby="cambiar-interruptor">
          <h2 id="cambiar-interruptor">
            {editando.encendido ? 'Apagar' : 'Encender'} {QUE[editando.clave].nombre}
          </h2>
          <p className={b.atenuado}>
            {editando.encendido
              ? `${QUE[editando.clave].apaga}. Se aplica en cuanto lo guardes.`
              : 'Vuelve a funcionar en cuanto lo guardes.'}
          </p>
          <TextField
            label="Motivo"
            value={motivo}
            maxLength={200}
            placeholder="Como “La pasarela no está confirmando los pagos en OXXO”"
            onChange={(x) => setMotivo(x.target.value)}
          />
          <div className={b.botones}>
            <Button variant="secondary" onClick={() => setEditando(undefined)}>
              Cancelar
            </Button>
            <Button
              loading={guardando}
              disabled={motivo.trim().length < 5}
              onClick={() => void guardar()}
            >
              {editando.encendido ? 'Apagar' : 'Encender'}
            </Button>
          </div>
        </section>
      )}
    </>
  )
}
