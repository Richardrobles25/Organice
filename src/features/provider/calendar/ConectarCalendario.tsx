import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link } from 'react-router'
import { Alert, Checkbox, Select } from '@/shared/components'
import { formatDayMonth } from '@/shared/lib/formato'
import { haceCuanto } from '../catalogo/borrador'
import { AltoSuave } from './AltoSuave'
import { juntar, type Agenda } from './agenda'
import {
  actualizarCalendario,
  cambiarCalendario,
  conectarCalendario,
  direccionAgenda,
  leerEnlace,
  MAX_CALENDARIOS,
  motivo,
  paraApple,
  paraGoogle,
  PROGRAMAS,
  quitarCalendario,
  type CalendarioExterno,
  type Conectados,
  type Enlace,
  type Opciones,
  type Programa,
} from './externo'
import { Ventana } from './Ventana'
import s from './calendario.module.css'

// RF-066 · Une el calendario de ORGANICE con el que el proveedor ya usa, de ida y de vuelta.

type Lado = 'cerrar' | 'ver'
type Servicios = Agenda['servicios']
const mensaje = (e: unknown) =>
  e instanceof Error ? e.message : 'Revisa tu conexión e inténtalo de nuevo.'
const hace = (cuando: string) => haceCuanto(new Date(cuando).getTime())

export function ConectarCalendario({
  client,
  negocio,
  servicios,
  conectados,
  onCambio,
  onCerrar,
}: {
  client: SupabaseClient
  negocio: string
  servicios: Servicios
  conectados: Conectados
  /** Cambió lo que está ocupado: hay que volver a leer el calendario. */
  onCambio: () => Promise<void>
  onCerrar: () => void
}) {
  const [lado, setLado] = useState<Lado>('cerrar')
  return (
    <Ventana titulo="Conecta tu calendario" tocarAfuera={false} onCerrar={onCerrar}>
      {() => (
        <>
          <div className={s.segmentos} role="group" aria-label="Qué quieres hacer">
            <button
              type="button"
              aria-pressed={lado === 'cerrar'}
              onClick={() => setLado('cerrar')}
            >
              Cerrar lo ocupado
            </button>
            <button type="button" aria-pressed={lado === 'ver'} onClick={() => setLado('ver')}>
              Ver mis reservas
            </button>
          </div>
          <AltoSuave>
            <div key={lado} className={`${s.formulario} ${s.entra}`}>
              {lado === 'cerrar' ? (
                <Cerrar
                  client={client}
                  negocio={negocio}
                  servicios={servicios}
                  conectados={conectados}
                  onCambio={onCambio}
                />
              ) : (
                <Ver client={client} negocio={negocio} />
              )}
            </div>
          </AltoSuave>
        </>
      )}
    </Ventana>
  )
}

// ------------------------------------------------------------ De su calendario a ORGANICE
function Cerrar({
  client,
  negocio,
  servicios,
  conectados: { calendarios, choques },
  onCambio,
}: {
  client: SupabaseClient
  negocio: string
  servicios: Servicios
  conectados: Conectados
  onCambio: () => Promise<void>
}) {
  const [agregando, setAgregando] = useState(calendarios.length === 0)
  return (
    <>
      <p className={s.atenuado}>
        Lo que ya tienes en tu calendario se cierra aquí, para que nadie aparte a esa hora. Solo
        leemos las horas ocupadas, no de qué son ni con quién.
      </p>
      {choques.length > 0 && (
        <Alert type="warning" title="Revisa estas fechas">
          Tienes una reserva de ORGANICE y algo en tu calendario a la misma hora:{' '}
          {choques.slice(0, 5).map((c, i) => (
            <span key={c.id}>
              {i > 0 && ', '}
              <Link to={`/proveedor/reservas/${c.id}`}>{formatDayMonth(c.dia)}</Link>
            </span>
          ))}
          {choques.length > 5 && ` y ${choques.length - 5} más`}. Si es el mismo evento, no hagas
          nada.
        </Alert>
      )}
      {calendarios.map((c) => (
        <Conectado key={c.id} client={client} c={c} servicios={servicios} onCambio={onCambio} />
      ))}
      {agregando ? (
        <Nuevo
          client={client}
          negocio={negocio}
          servicios={servicios}
          cancelable={calendarios.length > 0}
          onCancelar={() => setAgregando(false)}
          onListo={async () => {
            await onCambio()
            setAgregando(false)
          }}
        />
      ) : (
        calendarios.length < MAX_CALENDARIOS && (
          <button type="button" className={s.contorno} onClick={() => setAgregando(true)}>
            {calendarios.length ? 'Conectar otro' : 'Conectar un calendario'}
          </button>
        )
      )}
      <p className={s.atenuado}>
        Lo revisamos cada media hora, pero a veces Google o Apple tardan más en darnos lo nuevo. Si
        vendes una fecha para pronto, bloquéala también aquí.
      </p>
    </>
  )
}

function CamposOpciones({
  valor,
  servicios,
  onCambio,
}: {
  valor: Opciones
  servicios: Servicios
  onCambio: (o: Opciones) => void
}) {
  return (
    <>
      <label className={s.campo}>
        Nombre (solo lo ves tú)
        <input
          value={valor.nombre}
          maxLength={40}
          onChange={(e) => onCambio({ ...valor, nombre: e.target.value })}
        />
      </label>
      {servicios.length > 1 && (
        <label className={s.campo}>
          Qué cierra
          <Select
            value={valor.servicio ?? ''}
            options={[
              { value: '', label: 'Todos mis servicios' },
              ...servicios.map((x) => ({ value: x.id, label: `Solo ${x.nombre}` })),
            ]}
            onChange={(v) => onCambio({ ...valor, servicio: v || null })}
          />
        </label>
      )}
      <Checkbox
        checked={valor.diasLibres}
        onChange={(e) => onCambio({ ...valor, diasLibres: e.target.checked })}
      >
        Cerrar también los eventos de todo el día que digan “Disponible”. Google los marca así
        aunque sean una fiesta.
      </Checkbox>
    </>
  )
}

function Nuevo({
  client,
  negocio,
  servicios,
  cancelable,
  onCancelar,
  onListo,
}: {
  client: SupabaseClient
  negocio: string
  servicios: Servicios
  cancelable: boolean
  onCancelar: () => void
  onListo: () => Promise<void>
}) {
  const [programa, setPrograma] = useState<Programa>('google')
  const [direccion, setDireccion] = useState('')
  const [opciones, setOpciones] = useState<Opciones>({
    nombre: PROGRAMAS[0].nombre,
    servicio: null,
    diasLibres: true,
  })
  const [error, setError] = useState<{ texto: string; intento: number }>()
  const [leyendo, setLeyendo] = useState(false)
  const actual = PROGRAMAS.find((p) => p.id === programa)!
  const falla = (texto: string) => setError((e) => ({ texto, intento: (e?.intento ?? 0) + 1 }))

  const elegir = (p: (typeof PROGRAMAS)[number]) => {
    // El nombre cambia con el programa, si no escribió uno suyo.
    if (opciones.nombre === actual.nombre) setOpciones({ ...opciones, nombre: p.nombre })
    setPrograma(p.id)
  }
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!direccion.trim()) return falla('Pega el enlace de tu calendario.')
    if (!opciones.nombre.trim()) return falla('Ponle un nombre para reconocerlo.')
    setError(undefined)
    setLeyendo(true)
    try {
      await conectarCalendario(client, negocio, direccion, opciones)
      await onListo()
    } catch (x) {
      falla(mensaje(x))
      setLeyendo(false)
    }
  }
  return (
    <form className={`${s.formulario} ${s.entra}`} noValidate onSubmit={(e) => void enviar(e)}>
      <span className={s.etiqueta} id="programa">
        ¿Qué calendario usas?
      </span>
      <div className={s.chips} role="group" aria-labelledby="programa">
        {PROGRAMAS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={p.id === programa}
            onClick={() => elegir(p)}
          >
            {p.texto}
          </button>
        ))}
      </div>
      <AltoSuave>
        <ol key={programa} className={`${s.pasos} ${s.entra}`}>
          {actual.pasos.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </AltoSuave>
      <label className={s.campo}>
        Enlace de tu calendario
        <input
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://… o webcal://…"
          value={direccion}
          onChange={(e) => setDireccion(e.target.value)}
        />
      </label>
      <CamposOpciones valor={opciones} servicios={servicios} onCambio={setOpciones} />
      {error && (
        <Alert key={error.intento} type="error" title="No se conectó">
          {error.texto}
        </Alert>
      )}
      <div className={s.grupo}>
        <button type="submit" className={s.oscuro} disabled={leyendo}>
          {leyendo ? 'Leyendo tu calendario…' : 'Conectar'}
        </button>
        {cancelable && (
          <button type="button" className={s.claro} disabled={leyendo} onClick={onCancelar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  )
}

function Conectado({
  client,
  c,
  servicios,
  onCambio,
}: {
  client: SupabaseClient
  c: CalendarioExterno
  servicios: Servicios
  onCambio: () => Promise<void>
}) {
  const [modo, setModo] = useState<'ver' | 'cambiar' | 'quitar'>('ver')
  const [opciones, setOpciones] = useState<Opciones>()
  const [haciendo, setHaciendo] = useState<'actualizar' | 'guardar'>()
  const [error, setError] = useState<string>()

  const hacer = async (que: 'actualizar' | 'guardar', accion: () => Promise<unknown>) => {
    setHaciendo(que)
    setError(undefined)
    try {
      await accion()
      setModo('ver')
    } catch (e) {
      // Si falló al leerse, la tarjeta ya lo dice con el error que guardó la base.
      if (que === 'guardar') setError(mensaje(e))
    }
    await onCambio()
    setHaciendo(undefined)
  }
  const estado = c.actualizado
    ? `Leído ${hace(c.actualizado)} · ${
        c.ocupados
          ? `${c.ocupados} ${c.ocupados === 1 ? 'espacio ocupado' : 'espacios ocupados'}`
          : 'nada ocupado'
      }`
    : 'Todavía no lo leemos'
  const servicio = servicios.find((x) => x.id === c.servicioId)?.nombre
  return (
    <section className={s.conectado} aria-label={c.nombre}>
      <AltoSuave>
        <div className={s.grupo}>
          <div>
            <strong>{c.nombre}</strong>
            <small>{juntar([c.sitio, ...(servicio ? [`solo cierra ${servicio}`] : [])])}</small>
            <small key={estado} role="status">
              {estado}
            </small>
          </div>
          {c.error && (
            <Alert type="warning" title="No lo pudimos leer">
              {motivo(c.error)}
              {c.actualizado && ' Mientras, sigue cerrado lo último que supimos.'}
            </Alert>
          )}
          {error && (
            <Alert type="error" title="No se guardó">
              {error}
            </Alert>
          )}
          {modo === 'ver' ? (
            <div key="ver" className={`${s.botones} ${s.entra}`}>
              <button
                type="button"
                className={s.contorno}
                disabled={!!haciendo}
                onClick={() => void hacer('actualizar', () => actualizarCalendario(client, c.id))}
              >
                {haciendo ? 'Leyendo…' : 'Actualizar ahora'}
              </button>
              <button
                type="button"
                className={s.claro}
                disabled={!!haciendo}
                onClick={() => {
                  setOpciones({
                    nombre: c.nombre,
                    servicio: c.servicioId,
                    diasLibres: c.diasLibres,
                  })
                  setModo('cambiar')
                }}
              >
                Cambiar
              </button>
              <button
                type="button"
                className={s.claro}
                disabled={!!haciendo}
                onClick={() => setModo('quitar')}
              >
                Quitar
              </button>
            </div>
          ) : modo === 'cambiar' && opciones ? (
            <form
              key="cambiar"
              className={`${s.formulario} ${s.entra}`}
              onSubmit={(e) => {
                e.preventDefault()
                void hacer('guardar', () => cambiarCalendario(client, c.id, opciones))
              }}
            >
              <CamposOpciones valor={opciones} servicios={servicios} onCambio={setOpciones} />
              <div className={s.botones}>
                <button type="submit" className={s.oscuro} disabled={!!haciendo}>
                  {haciendo ? 'Guardando…' : 'Guardar'}
                </button>
                <button
                  type="button"
                  className={s.claro}
                  disabled={!!haciendo}
                  onClick={() => setModo('ver')}
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <div key="quitar" className={`${s.grupo} ${s.entra}`} role="alert">
              <p>Se abrirán las horas que cerraba, si no tienen reserva ni otro bloqueo.</p>
              <div className={s.botones}>
                <button
                  type="button"
                  className={s.oscuro}
                  disabled={!!haciendo}
                  onClick={() => void hacer('guardar', () => quitarCalendario(client, c.id))}
                >
                  {haciendo ? 'Quitando…' : 'Sí, quitar'}
                </button>
                <button
                  type="button"
                  className={s.claro}
                  disabled={!!haciendo}
                  onClick={() => setModo('ver')}
                >
                  No, dejarlo
                </button>
              </div>
            </div>
          )}
        </div>
      </AltoSuave>
    </section>
  )
}

// ------------------------------------------------------------ De ORGANICE a su calendario
function Ver({ client, negocio }: { client: SupabaseClient; negocio: string }) {
  const [enlace, setEnlace] = useState<Enlace>()
  const [fallo, setFallo] = useState<string>()
  const [aviso, setAviso] = useState<string>()
  const [cambiando, setCambiando] = useState<'preguntar' | 'cambiando'>()

  useEffect(() => {
    let vigente = true
    leerEnlace(client, negocio).then(
      (e) => vigente && setEnlace(e),
      (e: unknown) => vigente && setFallo(mensaje(e)),
    )
    return () => {
      vigente = false
    }
  }, [client, negocio])

  const direccion = enlace && direccionAgenda(enlace.clave)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(direccion!)
      setAviso('Enlace copiado')
    } catch {
      setAviso('No se pudo copiar. Mantén presionado el enlace y cópialo.')
    }
  }
  const cambiar = async () => {
    setCambiando('cambiando')
    try {
      setEnlace(await leerEnlace(client, negocio, true))
      setAviso('Listo: el enlace anterior ya no sirve. Agrega el nuevo a tu calendario.')
    } catch (e) {
      setFallo(mensaje(e))
    }
    setCambiando(undefined)
  }
  return (
    <>
      <p className={s.atenuado}>
        Tus reservas, eventos, visitas y citas de ORGANICE salen solas en el calendario de tu
        celular. De quien te reserva solo se ve “Ana G.”, sin sus datos.
      </p>
      {fallo && (
        <Alert type="error" title="No pudimos preparar tu enlace">
          {fallo}
        </Alert>
      )}
      <div className={s.grupo}>
        <a
          className={s.oscuro}
          href={direccion && paraGoogle(direccion)}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!direccion}
        >
          Agregar a Google Calendar
        </a>
        <a
          className={s.contorno}
          href={direccion && paraApple(direccion)}
          aria-disabled={!direccion}
        >
          Agregar en iPhone o Mac
        </a>
      </div>
      <p className={s.atenuado}>
        Para Google, hazlo desde una computadora; después también se ve en tu celular.
      </p>
      <div className={s.campo}>
        <label htmlFor="enlace-agenda">Para otro calendario, copia este enlace</label>
        <div className={s.copiar}>
          <input
            id="enlace-agenda"
            readOnly
            value={direccion ?? ''}
            placeholder="Preparando tu enlace…"
            onFocus={(e) => e.target.select()}
          />
          <button
            type="button"
            className={s.contorno}
            disabled={!direccion}
            onClick={() => void copiar()}
          >
            Copiar
          </button>
        </div>
      </div>
      {aviso && (
        <p key={aviso} className={s.entra} role="status">
          {aviso}
        </p>
      )}
      <p className={s.atenuado}>
        No es al instante: Google puede tardar varias horas en mostrar algo nuevo. Lo más reciente
        siempre está aquí.
        {enlace?.leido && ` Tu calendario lo leyó ${hace(enlace.leido)}.`}
      </p>
      <AltoSuave>
        {cambiando ? (
          <div key="si" className={`${s.grupo} ${s.entra}`} role="alert">
            <p>El enlace de ahora dejará de servir y tendrás que agregar el nuevo.</p>
            <div className={s.botones}>
              <button
                type="button"
                className={s.oscuro}
                disabled={cambiando === 'cambiando'}
                onClick={() => void cambiar()}
              >
                {cambiando === 'cambiando' ? 'Cambiando…' : 'Sí, cambiarlo'}
              </button>
              <button
                type="button"
                className={s.claro}
                disabled={cambiando === 'cambiando'}
                onClick={() => setCambiando(undefined)}
              >
                No, dejarlo
              </button>
            </div>
          </div>
        ) : (
          <div key="no" className={`${s.apertura} ${s.entra}`}>
            <p>Quien tenga este enlace puede ver tu agenda. Si se lo diste a alguien, cámbialo.</p>
            <button
              type="button"
              className={s.claro}
              disabled={!enlace}
              onClick={() => setCambiando('preguntar')}
            >
              Cambiar enlace
            </button>
          </div>
        )}
      </AltoSuave>
    </>
  )
}

// ------------------------------------------------------------ Tarjeta de la columna derecha
export function TarjetaConectar({
  conectados,
  onAbrir,
}: {
  conectados: Conectados
  onAbrir: () => void
}) {
  const { calendarios, choques } = conectados
  const fallan = calendarios.filter((c) => c.error)
  return (
    <section className={s.tarjeta}>
      <h3>Tu otro calendario</h3>
      <AltoSuave>
        <p
          key={`${calendarios.length}|${fallan.length}|${choques.length}`}
          className={`${s.atenuado} ${s.entra}`}
        >
          {fallan.length > 0
            ? `No pudimos leer ${juntar(fallan.map((c) => c.nombre))}. Revisa su enlace.`
            : choques.length > 0
              ? `${choques.length === 1 ? 'Una reserva coincide' : `${choques.length} reservas coinciden`} con algo de tu calendario. Revísalas.`
              : calendarios.length > 0
                ? `Conectado: ${juntar(calendarios.map((c) => c.nombre))}. Lo que tengas ocupado ahí se cierra aquí.`
                : '¿Usas Google Calendar, el del iPhone u Outlook? Únelos: ves aquí lo de allá y allá lo de aquí.'}
        </p>
      </AltoSuave>
      <button type="button" className={s.contorno} onClick={onAbrir}>
        {calendarios.length ? 'Administrar' : 'Conectar'}
      </button>
    </section>
  )
}
