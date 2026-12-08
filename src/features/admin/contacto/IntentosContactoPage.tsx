import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import t from '../comun/Tabla.module.css'
import { ErrorEquipo } from '../team/api'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import e from '../team/Equipo.module.css'

// Pieza 1.11 · Intentos de contacto (Figma · "Soporte · Intentos de contacto"): quién quiso pasar un
// teléfono, correo, enlace o red social en el chat antes de apartar. El mensaje se mandó con esos
// datos ocultos; aquí solo se ve qué tipo de dato fue, nunca el texto. Con 3 intentos o más en 30
// días la persona sale en beige.

type Persona = {
  persona: string
  nombre: string | null
  es_proveedor: boolean
  tipos: string[]
  ultimo: string
  intentos_30: number
  sin_revisar: number
  advertido: string | null
}

const TIPO: Record<string, string> = {
  telefono: 'Teléfono',
  correo: 'Correo',
  enlace: 'Enlace',
  redes: 'WhatsApp o redes',
}

const COLUMNAS = 'minmax(0, 1.4fr) 100px minmax(0, 1.2fr) 100px 110px 110px 70px'

async function leer(client: SupabaseClient): Promise<Persona[]> {
  const { data, error } = await client.rpc('intentos_contacto')
  if (error) throw new ErrorEquipo(error.message, error.code)
  return (data ?? []) as Persona[]
}

async function revisar(
  client: SupabaseClient,
  persona: string,
  accion: 'revisado' | 'advertido',
  nota: string,
) {
  const { error } = await client.rpc('revisar_intentos', {
    p_persona: persona,
    p_accion: accion,
    p_nota: nota,
  })
  if (error) throw new ErrorEquipo(error.message, error.code)
}

type Filtro = 'sin_revisar' | 'advertidos' | 'todos'
let avisos = 0

export function IntentosContactoPage() {
  return (
    <MarcoAdmin seccion="contacto">
      <Intentos />
    </MarcoAdmin>
  )
}

function Intentos() {
  const { client } = useAuth()
  const [lista, setLista] = useState<Persona[]>()
  const [error, setError] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('sin_revisar')
  const [elegida, setElegida] = useState<string>()
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [version, setVersion] = useState(0)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  useEffect(() => {
    let vigente = true
    leer(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client, version])

  const coincide = (p: Persona, f: Filtro) =>
    f === 'sin_revisar' ? p.sin_revisar > 0 : f === 'advertidos' ? !!p.advertido : true
  const filtrados = (lista ?? []).filter((p) => coincide(p, filtro))
  const paginas = usePaginas(filtrados)
  const cuantos = (f: Filtro) => (lista ?? []).filter((p) => coincide(p, f)).length
  const actual = lista?.find((p) => p.persona === elegida)

  async function decidir(accion: 'revisado' | 'advertido') {
    if (!actual) return
    setGuardando(true)
    try {
      await revisar(client, actual.persona, accion, nota)
      setAviso({
        tipo: 'success',
        texto: accion === 'advertido' ? 'Le mandaste una advertencia.' : 'Lo marcaste revisado.',
        clave: ++avisos,
      })
      setElegida(undefined)
      setNota('')
      setVersion((n) => n + 1)
    } catch (err) {
      setAviso({ tipo: 'error', texto: (err as Error).message, clave: ++avisos })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Intentos de contacto</h1>
          <p className={b.atenuado}>
            Mensajes del chat en los que alguien quiso pasar un teléfono, correo o enlace antes de
            apartar. El mensaje se envió con esos datos ocultos.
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
      {error && <Alert type="error" title="No pudimos cargar los intentos." />}

      <Paginacion paginas={paginas} nombre="personas">
        <div className={e.chips} role="group" aria-label="Filtrar intentos">
          {(
            [
              ['sin_revisar', 'Sin revisar'],
              ['advertidos', 'Advertidos'],
              ['todos', 'Todos'],
            ] as const
          ).map(([k, tx]) => (
            <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {tx} · {cuantos(k)}
            </button>
          ))}
        </div>
      </Paginacion>

      {!lista && !error ? (
        <div className={b.cargando} aria-busy="true" />
      ) : filtrados.length === 0 ? (
        <p className={b.vacio}>
          {filtro === 'sin_revisar'
            ? 'No hay intentos sin revisar. Cuando alguien quiera pasar su contacto en el chat, aparece aquí.'
            : 'No hay nadie con ese filtro.'}
        </p>
      ) : (
        <div
          className={t.tabla}
          role="table"
          aria-label="Intentos de contacto"
          style={{ '--columnas': COLUMNAS } as React.CSSProperties}
        >
          <div className={`${t.fila} ${t.cab}`} role="row">
            <span role="columnheader">Persona</span>
            <span role="columnheader">Cuenta</span>
            <span role="columnheader">Qué intentó</span>
            <span role="columnheader">Último</span>
            <span role="columnheader">Intentos</span>
            <span role="columnheader">Estado</span>
            <span role="columnheader" />
          </div>
          {paginas.visibles.map((p) => (
            <div key={p.persona} className={t.fila} role="row">
              <span className={t.principal} role="cell">
                <strong>{p.nombre ?? 'Sin nombre'}</strong>
              </span>
              <span role="cell">{p.es_proveedor ? 'Proveedor' : 'Cliente'}</span>
              <span role="cell">{p.tipos.map((x) => TIPO[x] ?? x).join(', ')}</span>
              <span role="cell">{formatDate(p.ultimo)}</span>
              <span role="cell">{p.intentos_30} en 30 días</span>
              <span role="cell">
                <span
                  className={b.estado}
                  data-estado={p.sin_revisar > 0 && p.intentos_30 >= 3 ? 'pendiente' : undefined}
                >
                  {p.sin_revisar > 0 ? 'Sin revisar' : p.advertido ? 'Advertido' : 'Revisado'}
                </span>
              </span>
              {p.sin_revisar > 0 ? (
                <button
                  type="button"
                  className={t.ver}
                  aria-label={`Revisar a ${p.nombre ?? 'esta persona'}`}
                  onClick={() => setElegida(p.persona)}
                >
                  Revisar
                </button>
              ) : (
                <span role="cell" />
              )}
            </div>
          ))}
        </div>
      )}

      {actual && (
        <section className={b.tarjeta} aria-labelledby="revisar-intentos">
          <h2 id="revisar-intentos">Revisar a {actual.nombre ?? 'esta persona'}</h2>
          <p className={b.atenuado}>
            {actual.sin_revisar} {actual.sin_revisar === 1 ? 'intento' : 'intentos'} sin revisar
            {actual.advertido ? `. Ya se le advirtió el ${formatDate(actual.advertido)}` : ''}. No
            vemos sus mensajes, solo qué tipo de dato intentó pasar.
          </p>
          <label className={t.campoTexto}>
            Motivo (para la advertencia, queda en la bitácora)
            <textarea value={nota} maxLength={500} onChange={(x) => setNota(x.target.value)} />
          </label>
          <div className={b.botones}>
            <Button variant="secondary" onClick={() => setElegida(undefined)}>
              Cancelar
            </Button>
            <Button
              variant="secondary"
              disabled={guardando}
              onClick={() => void decidir('revisado')}
            >
              Marcar revisado
            </Button>
            <Button
              loading={guardando}
              disabled={nota.trim().length < 5}
              onClick={() => void decidir('advertido')}
            >
              Advertir
            </Button>
          </div>
        </section>
      )}
    </>
  )
}
