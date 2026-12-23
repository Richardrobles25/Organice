import { useMemo } from 'react'
import { Alert } from '@/shared/components'
import {
  AvisoMovil,
  BotonMovil,
  FilaMovil,
  ListaMovil,
  Pastillas,
  VacioMovil,
  movil,
} from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import {
  formatDate,
  formatDateTime,
  formatDays,
  formatMoney,
  formatTime,
  todayIn,
} from '@/shared/lib/formato'
import {
  activa,
  diasHasta,
  estadoReserva,
  faltaAnticipo,
  faltan,
  pagaTodo,
  type Reserva,
} from './api'
import s from './celular.module.css'

// Mis reservas en celular (Figma · Cliente · "3 · CELULAR · Mis reservas": 1 Activas, 2 Sin
// reservas y "9 · Pantallas de apoyo · 8 Reservas pasadas"). Arriba lo que hay que pagar; abajo
// cada evento con sus reservas, y el detalle a un toque.

export type Pestana = 'activas' | 'pasadas' | 'canceladas'
const dinero = (n: number) => formatMoney(n, { cents: false })

/** Segunda línea de cada reserva: el horario (o los días) y cuántos invitados. */
function lineaDe(r: Reserva) {
  if (r.dias > 1) return `${formatDays(r.dia, r.dias)}, ${r.dias} días`
  const hora = `${formatTime(r.inicio, { timeZone: r.zona })} a ${formatTime(r.fin, { timeZone: r.zona })}`
  return r.turno ? `${r.turno}, ${hora}` : `${r.invitados ?? 0} personas`
}

export function MisReservasCelular({
  lista,
  error,
  aviso,
  pestana,
  onPestana,
  enPestana,
  porCalificar,
}: {
  lista?: Reserva[]
  error: boolean
  aviso?: string
  pestana: Pestana
  onPestana: (p: Pestana) => void
  enPestana: (p: Pestana) => Reserva[]
  /** Las que ya pasaron y le falta calificar. */
  porCalificar: Reserva[]
}) {
  const visibles = enPestana(pestana)
  const eventos = useMemo(() => {
    const grupos = new Map<string, Reserva[]>()
    for (const r of visibles) grupos.set(r.evento_id, [...(grupos.get(r.evento_id) ?? []), r])
    return [...grupos.values()]
  }, [visibles])
  const urgente = (lista ?? [])
    .filter((r) => activa(r) && faltaAnticipo(r) && r.anticipo_vence)
    .sort((a, b) => a.anticipo_vence!.localeCompare(b.anticipo_vence!))[0]

  if (lista && lista.length === 0)
    return (
      <div className={movil.pantalla}>
        <VacioMovil
          titulo="Todavía no tienes reservas"
          acciones={
            <>
              <BotonMovil a="/">Buscar servicios</BotonMovil>
              <BotonMovil a="/armar" secundario>
                Armar mi fiesta
              </BotonMovil>
            </>
          }
        >
          Busca un salón o un servicio, elige tu fecha y apártala. Aquí verás tus pagos y lo que
          sigue.
        </VacioMovil>
      </div>
    )

  return (
    <div className={movil.pantalla}>
      {aviso && <Alert type="success" title={aviso} duracion={5000} />}
      {error && <Alert type="error" title="No pudimos cargar tus reservas." />}
      <Pastillas
        etiqueta="Filtrar reservas"
        valor={pestana}
        onCambio={onPestana}
        opciones={[
          { valor: 'activas', texto: 'Activas' },
          { valor: 'pasadas', texto: 'Pasadas' },
          { valor: 'canceladas', texto: 'Canceladas' },
        ]}
      />

      {pestana === 'activas' && urgente && (
        <AvisoMovil
          atencion
          titulo={`Paga ${dinero(urgente.anticipo)} antes del ${formatDateTime(urgente.anticipo_vence!, { timeZone: urgente.zona })}`}
        >
          <span>
            {urgente.proveedor}
            {urgente.evento ? `, ${urgente.evento}` : ''}. Si no llega el pago, la fecha se libera.
          </span>
          <span className={s.botonAviso}>
            <BotonMovil a={`/reservas/${urgente.id}`}>
              {pagaTodo(urgente) ? 'Pagar total' : 'Pagar anticipo'}
            </BotonMovil>
          </span>
        </AvisoMovil>
      )}

      {porCalificar[0] && !(pestana === 'activas' && urgente) && pestana !== 'canceladas' && (
        <AvisoMovil titulo={`¿Cómo te fue con ${porCalificar[0].proveedor}?`}>
          <span>Tu reseña les ayuda a otras personas a elegir.</span>
          <span className={s.botonAviso}>
            <BotonMovil a={`/reservas/${porCalificar[0].id}/calificar`}>Escribir reseña</BotonMovil>
          </span>
        </AvisoMovil>
      )}

      {!lista && !error && <div className={s.cargando} aria-busy="true" />}
      {lista && eventos.length === 0 && (
        <p className={s.nota}>
          {pestana === 'pasadas' ? 'Todavía no tienes reservas pasadas.' : 'No hay reservas aquí.'}
        </p>
      )}

      {eventos.map((rs) => {
        const e = rs[0]
        const fecha = e.evento_fecha ?? e.dia
        const dias = diasHasta(fecha, todayIn({ timeZone: e.zona }))
        return (
          <ListaMovil
            key={e.evento_id}
            titulo={
              <span className={s.grupo}>
                <span>{e.evento ?? 'Mi evento'}</span>
                <small>
                  {formatDate(fecha)}
                  {pestana === 'activas' && dias >= 0 ? `, ${faltan(dias).toLowerCase()}` : ''}
                </small>
              </span>
            }
          >
            {rs.map((r) => (
              <FilaMovil
                key={r.id}
                imagen={r.foto ? fotoChica(r.foto) : null}
                titulo={r.proveedor}
                detalle={lineaDe(r)}
                extra={porCalificar.includes(r) ? 'Falta tu reseña' : estadoReserva(r).texto}
                a={`/reservas/${r.id}`}
              />
            ))}
          </ListaMovil>
        )
      })}
    </div>
  )
}
