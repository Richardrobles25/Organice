import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, AvisoPrecio, Button } from '@/shared/components'
import { formatDate, formatMoney } from '@/shared/lib/formato'
import type { Tarifa } from '@/shared/lib/tarifas'
import {
  agregar,
  leerElegidos,
  leerEvento,
  leerOpciones,
  quitar,
  type Borrador,
  type Opcion,
} from './api'
import { aMiFiesta, nombreTipo, type CambioFiesta, type Elegido } from './armador'
import s from './armador.module.css'

// Bloque A4 · RF-027 · La ficha de un proveedor abierta desde el Armador. En lugar de elegir fecha
// e invitados (ya los tiene la fiesta), este panel dice cuánto cuesta para esa fiesta y deja
// agregarlo o quitarlo.

const dinero = (n: number) => formatMoney(n, { cents: false })

type Props = {
  evento: string
  servicio: { id: string; name: string; categoria: string; tarifas?: Tarifa[] }
  /** Clases de la ficha para que el panel se vea como su tarjeta de resumen. */
  className?: string
}

type Datos = { clave: string; fiesta: Borrador | null; opcion?: Opcion; puesto?: Elegido }

export function PanelFiesta({ evento, servicio, className }: Props) {
  const { client } = useAuth()
  const navegar = useNavigate()
  const clave = `${evento}|${servicio.id}`
  const [datos, setDatos] = useState<Datos>()
  const [fallo, setFallo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [sinGuardar, setSinGuardar] = useState(false)
  const [params] = useSearchParams()
  const volver = aMiFiesta(evento, servicio.categoria, params.get('desde') === 'evento')

  useEffect(() => {
    let vigente = true
    Promise.all([
      leerEvento(client, evento),
      leerOpciones(client, evento, servicio.categoria).catch(() => [] as Opcion[]),
      leerElegidos(client, evento).catch(() => [] as Elegido[]),
    ]).then(
      ([fiesta, opciones, elegidos]) =>
        vigente &&
        setDatos({
          clave,
          fiesta,
          opcion: opciones.find((o) => o.service_id === servicio.id),
          puesto: elegidos.find((e) => e.service_id === servicio.id),
        }),
      () => vigente && setFallo(true),
    )
    return () => {
      vigente = false
    }
  }, [client, evento, servicio.id, servicio.categoria, clave])

  const actual = datos?.clave === clave ? datos : undefined
  const fiesta = actual?.fiesta

  async function cambiar() {
    const { puesto, opcion } = actual ?? {}
    const negocio = puesto ?? opcion
    if (!negocio) return
    setOcupado(true)
    setSinGuardar(false)
    try {
      if (puesto) await quitar(client, puesto.item_id)
      else if (opcion) await agregar(client, evento, opcion)
      // El Armador avisa qué se agregó o se quitó (AvisoFiesta).
      const cambio: CambioFiesta = {
        tipo: puesto ? 'quitado' : 'agregado',
        negocio: negocio.service_name,
        foto: negocio.photo,
        opcion,
      }
      void navegar(volver, { state: { cambio } })
    } catch {
      setSinGuardar(true)
      setOcupado(false)
    }
  }

  return (
    <section className={className} id="mi-fiesta" aria-label="Para tu fiesta">
      <p className={s.rotulo}>Para tu fiesta</p>
      {fallo ? (
        <p role="alert">No pudimos cargar tu fiesta. Revisa tu internet y recarga la página.</p>
      ) : !actual ? (
        <div className={s.cargando} aria-busy="true" />
      ) : !fiesta ? (
        <p>
          No encontramos esa fiesta. <Link to="/armar">Armar una nueva</Link>
        </p>
      ) : (
        <div key={clave} className={s.panel}>
          <p className={s.panelFiesta}>
            <strong>{fiesta.nombre ?? nombreTipo(fiesta.tipo)}</strong>
            {fiesta.fecha ? formatDate(fiesta.fecha) : 'Sin fecha'} · {fiesta.invitados} invitados
          </p>
          {actual.puesto?.booking_id ? (
            <p className={s.panelEstado}>Ya lo apartaste para esta fiesta.</p>
          ) : actual.opcion ? (
            <>
              {fiesta.fecha && (
                <AvisoPrecio tarifas={servicio.tarifas ?? []} dias={[fiesta.fecha]} />
              )}
              <dl className={s.cuentas}>
                <div>
                  <dt>
                    {servicio.name} · turno {actual.opcion.shift_name.toLowerCase()}
                  </dt>
                  <dd>
                    <strong>{dinero(actual.opcion.total)}</strong>
                  </dd>
                </div>
                <div>
                  <dt>
                    {actual.opcion.deposit < actual.opcion.total
                      ? 'Anticipo para apartar'
                      : 'Se paga al apartar'}
                  </dt>
                  <dd>{dinero(actual.opcion.deposit)}</dd>
                </div>
                {actual.opcion.deposit < actual.opcion.total && (
                  <div>
                    <dt>Saldo que pagas después</dt>
                    <dd>{dinero(actual.opcion.total - actual.opcion.deposit)}</dd>
                  </div>
                )}
              </dl>
              {actual.puesto && <p className={s.panelEstado}>Ya está en tu fiesta.</p>}
              <Button
                fullWidth
                variant={actual.puesto ? 'secondary' : 'primary'}
                loading={ocupado}
                onClick={() => void cambiar()}
              >
                {actual.puesto ? 'Quitar de mi fiesta' : 'Agregar a mi fiesta'}
              </Button>
            </>
          ) : (
            <>
              <p className={s.panelEstado} data-tono="parado">
                Este servicio no está libre para la fecha y el turno de tu fiesta.
              </p>
              {actual.puesto && (
                <Button
                  fullWidth
                  variant="secondary"
                  loading={ocupado}
                  onClick={() => void cambiar()}
                >
                  Quitar de mi fiesta
                </Button>
              )}
            </>
          )}
          {sinGuardar && (
            <Alert type="error" title="No pudimos guardar el cambio. Inténtalo de nuevo." />
          )}
          <Link to={volver} className={s.enlace}>
            Seguir eligiendo servicios
          </Link>
          <p className={s.atenuado}>Todavía no se cobra nada: apartas todo junto en el resumen.</p>
        </div>
      )}
    </section>
  )
}
