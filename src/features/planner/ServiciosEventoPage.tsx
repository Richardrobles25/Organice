import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Marco } from '@/features/bookings/Marco'
import { Alert, Button } from '@/shared/components'
import { formatDate, formatMoney, todayIn } from '@/shared/lib/formato'
import { guardarEvento, leerElegidos, leerEvento, type Borrador } from './api'
import { cuentas, nombreTipo, type Elegido } from './armador'
import s from './armador.module.css'
import { Resumen, Servicios, TuEvento } from './ArmadorPage'
import { AvisoFiesta } from './AvisoFiesta'
import { useCambio } from './useCambio'

// RF-027 y RF-047 · Agregar servicios a un evento sin salir de él: lo libre para su fecha e
// invitados, y al final apartar lo elegido. Usa las mismas piezas que el Armador, sin sus pasos.

const dinero = (n: number) => formatMoney(n, { cents: false })

export function ServiciosEventoPage() {
  const { id = '' } = useParams()
  return (
    <Marco titulo="Agregar servicio" plano>
      <ServiciosEvento key={id} id={id} />
    </Marco>
  )
}

function ServiciosEvento({ id }: { id: string }) {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const [evento, setEvento] = useState<Borrador | null>()
  const [elegidos, setElegidos] = useState<Elegido[]>()
  const [error, setError] = useState(false)
  const [cambio, setCambio] = useCambio()

  const cargarElegidos = useCallback(
    () => leerElegidos(client, id).then(setElegidos, () => setError(true)),
    [client, id],
  )
  useEffect(() => {
    let vigente = true
    leerEvento(client, id).then(
      (e) => vigente && setEvento(e),
      () => vigente && setEvento(null),
    )
    void cargarElegidos()
    return () => {
      vigente = false
    }
  }, [client, id, cargarElegidos])

  if (evento === undefined) return <div className={s.cargando} aria-busy="true" />
  if (evento === null)
    return (
      <p className={s.vacio}>
        No encontramos ese evento. <Link to="/cuenta/eventos">Ir a Mis eventos</Link>
      </p>
    )

  const nombre = evento.nombre ?? nombreTipo(evento.tipo)
  const cerrado =
    evento.estado === 'cancelado' || (evento.fecha !== null && evento.fecha < todayIn())
  const faltanDatos = !evento.fecha || !evento.invitados
  const apartando = params.get('ver') === 'apartar' && !cerrado && !faltanDatos
  // Incluye lo que ya no está libre, para poder quitarlo al revisar.
  const pendientes = (elegidos ?? []).filter((e) => !e.booking_id)
  const { porApartar } = cuentas(elegidos ?? [], evento.presupuesto)
  const ir = (nuevos: Record<string, string>) => {
    setCambio(undefined)
    setParams(nuevos)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className={s.pagina} data-ancha={!apartando || undefined}>
      {cambio && (
        <AvisoFiesta evento={id} cambio={cambio} onCambio={setCambio} alDeshacer={cargarElegidos} />
      )}
      <nav className={s.migas} aria-label="Ruta">
        <Link to="/cuenta/eventos">Mis eventos</Link> / <Link to={`/eventos/${id}`}>{nombre}</Link>{' '}
        / <span aria-current="page">Agregar servicio</span>
      </nav>
      <header className={s.cabecera}>
        <h1>{apartando ? 'Aparta tus servicios' : `Agrega servicios a ${nombre}`}</h1>
        <p>
          {evento.fecha ? formatDate(evento.fecha) : 'Sin fecha'}
          {evento.invitados ? ` · ${evento.invitados} invitados` : ''}
          {!cerrado && !faltanDatos && !apartando && ' · solo ves lo libre para tu fecha'}
        </p>
      </header>
      {error && (
        <Alert type="error" title="No pudimos cargar lo que elegiste. Revisa tu internet." />
      )}

      <div key={apartando ? 'apartar' : 'elegir'} className={s.paso}>
        {cerrado ? (
          <p className={s.vacio}>
            {evento.estado === 'cancelado' ? 'Este evento está cancelado' : 'Este evento ya pasó'},
            así que no se le pueden agregar servicios.{' '}
            <Link to={`/eventos/${id}`}>Volver a mi evento</Link>
          </p>
        ) : faltanDatos ? (
          <>
            <p className={s.datos}>Completa estos datos para enseñarte lo que está libre.</p>
            <TuEvento
              evento={evento}
              boton="Ver servicios libres"
              onGuardar={async (datos) => {
                const completos = { ...datos, nombre: evento.nombre ?? datos.nombre }
                await guardarEvento(client, '', completos, id)
                setEvento({ ...evento, ...completos })
                await cargarElegidos()
              }}
            />
          </>
        ) : apartando ? (
          <Resumen
            enEvento
            evento={evento}
            elegidos={elegidos}
            alCambiar={cargarElegidos}
            alVolver={(categoria) => ir(categoria ? { categoria } : {})}
          />
        ) : (
          <>
            <Servicios enEvento evento={evento} elegidos={elegidos ?? []} />
            {pendientes.length > 0 && (
              <section className={s.porApartar} aria-label="Por apartar">
                <p>
                  <strong>
                    {pendientes.length === 1 ? '1 por apartar' : `${pendientes.length} por apartar`}
                  </strong>
                  <span>{dinero(porApartar)} · sin reservar</span>
                </p>
                <Button onClick={() => ir({ ver: 'apartar' })}>Revisar y apartar</Button>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
