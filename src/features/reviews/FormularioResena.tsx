import { useState } from 'react'
import { useAuth } from '@/features/auth'
import { CargaArchivos } from '@/features/media'
import { ETIQUETA_ESTRELLAS } from '@/features/provider/reservas/reservas'
import { fotoChica, urlPublica } from '@/shared/lib/archivos'
import { useEnPestana } from '@/shared/lib/enPestana'
import {
  borrarFotos,
  MAX_FOTOS,
  MAXIMO,
  MINIMO,
  publicarResena,
  TEMAS,
  type MiResena,
  type NuevaResena,
} from './api'
import { Estrellas } from './Estrellas'
import s from './Resenas.module.css'

// RF-043 · Lo que el cliente escribe de un negocio: estrellas, cuatro temas, comentario y fotos. Lo
// que lleva se guarda en la pestaña por si la página se recarga.

const VACIA: NuevaResena = {
  estrellas: 0,
  puntualidad: 0,
  calidad: 0,
  atencion: 0,
  precio: 0,
  comentario: '',
  fotos: [],
}

const deGuardada = (r: MiResena['resena']): NuevaResena =>
  r
    ? {
        estrellas: r.estrellas,
        puntualidad: r.puntualidad ?? 0,
        calidad: r.calidad ?? 0,
        atencion: r.atencion ?? 0,
        precio: r.precio ?? 0,
        comentario: r.comentario,
        fotos: r.fotos,
      }
    : VACIA

export function FormularioResena({
  mia,
  negocio,
  cuenta,
  alPublicar,
}: {
  mia: MiResena
  negocio: string
  /** La cuenta de quien escribe: ahí se guardan sus fotos. */
  cuenta: string
  alPublicar: (r: MiResena) => void
}) {
  const { client } = useAuth()
  const guardadas = mia.resena?.fotos ?? []
  const [borrador, setBorrador] = useEnPestana<NuevaResena | undefined>(
    `resena-${mia.reserva}`,
    undefined,
  )
  const datos = borrador ?? deGuardada(mia.resena)
  const cambiar = (cambio: (d: NuevaResena) => Partial<NuevaResena>) =>
    setBorrador((b) => {
      const d = b ?? deGuardada(mia.resena)
      return { ...d, ...cambio(d) }
    })
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [intentado, setIntentado] = useState(false)

  const letras = datos.comentario.trim().length
  const falta =
    !datos.estrellas || TEMAS.some(([k]) => !datos[k])
      ? 'Pon estrellas en la calificación general y en cada tema.'
      : letras < MINIMO
        ? `Cuéntanos un poco más: faltan ${MINIMO - letras} ${MINIMO - letras === 1 ? 'letra' : 'letras'}.`
        : ''

  const enviar = async () => {
    setIntentado(true)
    if (falta) return
    setEnviando(true)
    setError('')
    try {
      const r = await publicarResena(client, mia.reserva, {
        ...datos,
        comentario: datos.comentario.trim(),
      })
      void borrarFotos(
        client,
        guardadas.filter((f) => !datos.fotos.includes(f)),
      )
      setBorrador(undefined)
      alPublicar(r)
    } catch (e) {
      setError((e as Error).message)
      setEnviando(false)
    }
  }

  const quitarFoto = (ruta: string) => {
    cambiar((d) => ({ fotos: d.fotos.filter((f) => f !== ruta) }))
    // Las de la reseña ya guardada se borran hasta que se guarda el cambio.
    if (!guardadas.includes(ruta)) void borrarFotos(client, [ruta])
  }

  return (
    <form
      className={s.formulario}
      onSubmit={(e) => {
        e.preventDefault()
        void enviar()
      }}
    >
      <section className={s.bloque} data-centro="">
        <h2>¿Cómo te fue con {negocio}?</h2>
        <Estrellas
          valor={datos.estrellas}
          onCambio={(n) => cambiar(() => ({ estrellas: n }))}
          etiqueta="Calificación general"
          grande
        />
        <span className={s.apoyo}>
          {ETIQUETA_ESTRELLAS[datos.estrellas] || 'Toca una estrella'}
        </span>
      </section>

      <section className={s.bloque}>
        <h2>Por tema</h2>
        {TEMAS.map(([k, etiqueta]) => (
          <div key={k} className={s.tema}>
            {etiqueta}
            <Estrellas
              valor={datos[k]}
              onCambio={(n) => cambiar(() => ({ [k]: n }))}
              etiqueta={etiqueta}
            />
          </div>
        ))}
      </section>

      <section className={s.bloque}>
        <h2>Tu reseña</h2>
        <label className={s.campo}>
          <span>
            ¿Llegaron a tiempo? ¿Fue como lo acordaron? ¿Qué le dirías a alguien que lo piensa
            contratar?
          </span>
          <textarea
            value={datos.comentario}
            maxLength={MAXIMO}
            rows={6}
            aria-label="Tu reseña"
            onChange={(e) => cambiar(() => ({ comentario: e.target.value }))}
          />
        </label>
        <p className={s.contador}>
          {letras < MINIMO ? `Mínimo ${MINIMO} letras` : 'Sin teléfonos, correos ni enlaces'}
          <span>
            {datos.comentario.length} de {MAXIMO}
          </span>
        </p>
      </section>

      <section className={s.bloque}>
        <h2>Fotos (opcional)</h2>
        <p className={s.apoyo}>
          Hasta {MAX_FOTOS}, de lo que contrataste. Las ve cualquiera que entre al perfil: pide
          permiso si salen personas.
        </p>
        {datos.fotos.length > 0 && (
          <ul className={s.misFotos}>
            {datos.fotos.map((f, i) => (
              <li key={f}>
                <img src={fotoChica(urlPublica(client, f))} alt={`Tu foto ${i + 1}`} />
                <button
                  type="button"
                  aria-label={`Quitar tu foto ${i + 1}`}
                  disabled={enviando}
                  onClick={() => quitarFoto(f)}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}
        {datos.fotos.length < MAX_FOTOS && (
          <CargaArchivos
            compacto
            multiple
            cubeta="publico"
            carpeta={`usuarios/${cuenta}/resenas`}
            tipo="foto"
            textoBoton="Agregar fotos"
            restantes={MAX_FOTOS - datos.fotos.length}
            disabled={enviando}
            onSubido={(ruta) => cambiar((d) => ({ fotos: [...d.fotos, ruta] }))}
          />
        )}
      </section>

      {(error || (intentado && falta)) && (
        <p className={s.error} role="alert">
          {error || falta}
        </p>
      )}
      <div className={s.enviar}>
        <button type="submit" className={s.oscuro} disabled={enviando}>
          {enviando ? 'Guardando…' : mia.resena ? 'Guardar cambios' : 'Enviar reseña'}
        </button>
      </div>
    </form>
  )
}
