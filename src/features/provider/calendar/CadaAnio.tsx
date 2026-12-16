import { useState } from 'react'
import { Alert } from '@/shared/components'
import {
  diasDelMes,
  fechaCorta,
  MESES,
  opcionesHasta,
  proximaFecha,
  type FechaAnual,
} from './agenda'
import s from './calendario.module.css'

// RF-064 · Fechas que no se trabajan: festivos de México y días propios, por un año, varios o siempre.

const GRUPOS: { id: FechaAnual['grupo']; titulo: string; nota?: string }[] = [
  { id: 'oficial', titulo: 'Descanso obligatorio', nota: 'Los que marca la ley en México.' },
  { id: 'costumbre', titulo: 'Muchos no trabajan' },
  // Al final, junto a donde se agregan.
  { id: 'propio', titulo: 'Mis fechas' },
]

const idDe = (f: FechaAnual) => f.clave ?? f.id ?? `${f.nombre}|${f.mes}|${f.dia}`

export function CadaAnio({
  hoy,
  lista,
  onGuardar,
}: {
  hoy: string
  lista: FechaAnual[]
  /** Recibe solo las marcadas. Si falla, lanza el error para mostrarlo aquí. */
  onGuardar: (fechas: FechaAnual[]) => Promise<void>
}) {
  const [fechas, setFechas] = useState(lista)
  const [nombre, setNombre] = useState('')
  const [mes, setMes] = useState(Number(hoy.slice(5, 7)))
  const [dia, setDia] = useState(Number(hoy.slice(8)))
  const [error, setError] = useState<{ texto: string; intento: number }>()
  const [guardando, setGuardando] = useState(false)

  const falla = (texto: string) => setError((e) => ({ texto, intento: (e?.intento ?? 0) + 1 }))
  const cambiar = (cual: FechaAnual, cambio: Partial<FechaAnual>) =>
    setFechas((x) => x.map((f) => (f === cual ? { ...f, ...cambio } : f)))
  const marcadas = fechas.filter((f) => f.activo)
  const habia = lista.some((f) => f.activo)

  function agregar() {
    const limpio = nombre.trim()
    if (!limpio) return falla('Escribe un nombre para tu fecha.')
    if (
      fechas.some(
        (f) =>
          f.grupo === 'propio' &&
          f.mes === mes &&
          f.dia === dia &&
          f.nombre.toLowerCase() === limpio.toLowerCase(),
      )
    )
      return falla('Esa fecha ya está en tu lista.')
    setError(undefined)
    setFechas((x) => [
      ...x,
      {
        id: null,
        clave: null,
        nombre: limpio,
        grupo: 'propio',
        mes,
        dia,
        proxima: proximaFecha(mes, dia, hoy),
        activo: true,
        hasta: null,
      },
    ])
    setNombre('')
  }

  async function guardar() {
    // Escribió una fecha propia y no tocó "Agregar": se le avisa en vez de perderla.
    if (nombre.trim()) return falla(`Toca “Agregar” para incluir “${nombre.trim()}”.`)
    setGuardando(true)
    try {
      await onGuardar(marcadas)
    } catch (e) {
      falla(e instanceof Error ? e.message : 'No pudimos guardar. Inténtalo de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className={s.paso}>
      <p className={s.atenuado}>
        Marca los días que no trabajas. Se cierran solos cada año, en todos tus servicios.
      </p>
      {GRUPOS.map((g) => {
        const suyas = fechas.filter((f) => f.grupo === g.id)
        if (!suyas.length) return null
        return (
          <fieldset key={g.id} className={s.anuales}>
            <legend>
              {g.titulo}
              {g.nota && <small>{g.nota}</small>}
            </legend>
            {suyas.map((f) => (
              <div key={idDe(f)} className={s.anual} data-activo={f.activo || undefined}>
                <label>
                  <input
                    type="checkbox"
                    checked={f.activo}
                    onChange={(e) => cambiar(f, { activo: e.target.checked })}
                  />
                  <span>
                    <strong>{f.nombre}</strong>
                    <small>
                      {fechaCorta(f.proxima)} {f.proxima.slice(0, 4)}
                    </small>
                  </span>
                </label>
                {f.activo && (
                  <select
                    aria-label={`Hasta cuándo: ${f.nombre}`}
                    value={f.hasta ?? ''}
                    onChange={(e) =>
                      cambiar(f, { hasta: e.target.value ? Number(e.target.value) : null })
                    }
                  >
                    <option value="">Siempre</option>
                    {opcionesHasta(f).map((o) => (
                      <option key={o.anio} value={o.anio}>
                        {o.texto}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </fieldset>
        )
      })}

      <fieldset className={s.anuales}>
        <legend>Agregar un día que nunca trabajo</legend>
        <div className={s.nueva}>
          <label className={s.campo}>
            Nombre
            <input
              value={nombre}
              maxLength={60}
              placeholder="Aniversario, fiesta del pueblo…"
              onChange={(e) => setNombre(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                agregar()
              }}
            />
          </label>
          <label className={s.campo}>
            Día
            <select value={dia} onChange={(e) => setDia(Number(e.target.value))}>
              {Array.from({ length: diasDelMes(mes) }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label className={s.campo}>
            Mes
            <select
              value={mes}
              onChange={(e) => {
                const m = Number(e.target.value)
                setMes(m)
                setDia((d) => Math.min(d, diasDelMes(m)))
              }}
            >
              {MESES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={s.contorno} onClick={agregar}>
            Agregar
          </button>
        </div>
      </fieldset>

      {error && (
        <Alert key={error.intento} type="error" title="Falta un detalle">
          {error.texto}
        </Alert>
      )}
      <div className={s.pie}>
        <button
          type="button"
          className={s.oscuro}
          disabled={guardando || (!marcadas.length && !habia)}
          onClick={() => void guardar()}
        >
          {guardando
            ? 'Guardando…'
            : marcadas.length === 0
              ? habia
                ? 'Quitar todas'
                : 'Marca al menos una'
              : marcadas.length === 1
                ? 'Guardar 1 fecha'
                : `Guardar ${marcadas.length} fechas`}
        </button>
      </div>
    </div>
  )
}
