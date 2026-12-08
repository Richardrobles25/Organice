import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, TextField } from '@/shared/components'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import t from '../comun/Tabla.module.css'
import { useCodigoReciente } from '../team/codigoReciente'
import e from '../team/Equipo.module.css'
import {
  contarDestinatarios,
  leerCategorias,
  mandarAviso,
  PARA,
  personas,
  type Audiencia,
  type Categoria,
} from './api'

// Pieza 1.11 · Nuevo aviso (Figma · "Dueño · Nuevo aviso"): a quién le llega (con cuántas personas
// son), el título y el texto, y cómo se ve en Notificaciones antes de mandarlo. Mandar pide el código
// reciente, no se puede deshacer y queda en la bitácora.

const AUDIENCIAS: Audiencia[] = ['proveedores', 'categoria', 'clientes', 'todos']

const DETALLE: Record<Audiencia, string> = {
  proveedores: 'Todos los negocios aprobados',
  categoria: 'Los negocios aprobados con un servicio en esa categoría',
  clientes: 'Quien organiza fiestas y no tiene negocio',
  todos: 'Proveedores y clientes',
}

let avisos = 0

export function NuevoAvisoPage() {
  return (
    <MarcoAdmin seccion="avisos">
      <NuevoAviso />
    </MarcoAdmin>
  )
}

function NuevoAviso() {
  const { client } = useAuth()
  const navigate = useNavigate()
  const { conCodigo, dialogo } = useCodigoReciente()
  const [audiencia, setAudiencia] = useState<Audiencia>('proveedores')
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [categoria, setCategoria] = useState<string | null>(null)
  const [titulo, setTitulo] = useState('')
  const [texto, setTexto] = useState('')
  const [enlace, setEnlace] = useState('')
  const [conteo, setConteo] = useState<{ clave: string; n: number }>()
  const [mandando, setMandando] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; clave: number }>()

  useEffect(() => {
    let vigente = true
    leerCategorias(client).then(
      (c) => {
        if (!vigente) return
        setCategorias(c)
        setCategoria((x) => x ?? c[0]?.id ?? null)
      },
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client])

  const clave = `${audiencia}:${audiencia === 'categoria' ? categoria : ''}`
  const cuantas = conteo?.clave === clave ? conteo.n : undefined

  useEffect(() => {
    let vigente = true
    if (audiencia === 'categoria' && !categoria) return
    const k = `${audiencia}:${audiencia === 'categoria' ? categoria : ''}`
    contarDestinatarios(client, audiencia, audiencia === 'categoria' ? categoria : null).then(
      (n) => vigente && setConteo({ clave: k, n }),
      () => vigente && setConteo({ clave: k, n: 0 }),
    )
    return () => {
      vigente = false
    }
  }, [client, audiencia, categoria])

  const enlaceValido = !enlace.trim() || /^\/[^/]/.test(enlace.trim())
  const listo =
    titulo.trim().length >= 3 &&
    texto.trim().length >= 10 &&
    enlaceValido &&
    (cuantas ?? 0) > 0 &&
    !mandando

  async function mandar() {
    setMandando(true)
    try {
      const n = await conCodigo(() =>
        mandarAviso(client, { titulo, texto, audiencia, categoria, enlace }),
      )
      navigate('/admin/avisos', { replace: true, state: { mandado: n } })
    } catch (err) {
      if ((err as Error).message !== 'cancelado')
        setAviso({ texto: (err as Error).message, clave: ++avisos })
    } finally {
      setMandando(false)
    }
  }

  const nombreCategoria = categorias.find((c) => c.id === categoria)?.nombre

  return (
    <>
      <Link to="/admin/avisos" className={b.migas}>
        Avisos / Nuevo aviso
      </Link>
      {dialogo}
      {aviso && <Alert key={aviso.clave} type="error" title={aviso.texto} />}
      <header className={b.encabezado}>
        <div>
          <h1>Nuevo aviso</h1>
          <p className={b.atenuado}>
            Le llega a cada persona en Notificaciones. No les llega a las cuentas del equipo ni a
            las cuentas suspendidas.
          </p>
        </div>
      </header>

      <div className={e.dosColumnas}>
        <div className={t.acciones}>
          <section className={e.tarjetaPanel} aria-labelledby="aviso-para">
            <div className={e.tarjetaCab}>
              <h2 id="aviso-para">Para quién</h2>
            </div>
            <fieldset className={t.opciones} aria-label="A quién le llega">
              {AUDIENCIAS.map((a) => (
                <label key={a} className={t.opcion}>
                  <input
                    type="radio"
                    name="audiencia"
                    value={a}
                    checked={audiencia === a}
                    onChange={() => setAudiencia(a)}
                  />
                  <span>
                    {a === 'proveedores' ? 'Todos los proveedores' : PARA[a]}
                    <br />
                    <small>{DETALLE[a]}</small>
                  </span>
                  {audiencia === a && cuantas !== undefined && <small>{personas(cuantas)}</small>}
                </label>
              ))}
            </fieldset>
            {audiencia === 'categoria' && (
              <label className={t.campoTexto} style={{ marginTop: 12 }}>
                Categoría
                <select value={categoria ?? ''} onChange={(x) => setCategoria(x.target.value)}>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>

          <section className={e.tarjetaPanel} aria-labelledby="aviso-vista">
            <div className={e.tarjetaCab}>
              <h2 id="aviso-vista">Vista previa</h2>
            </div>
            <p className={t.nota}>Así le aparece en Notificaciones:</p>
            <div className={t.vista} style={{ marginTop: 10 }}>
              <strong>{titulo.trim() || 'Título del aviso'}</strong>
              <p>{texto.trim() || 'El texto del aviso aparece aquí.'}</p>
              {enlace.trim() && enlaceValido && <span>Ver más</span>}
            </div>
          </section>
        </div>

        <section className={e.tarjetaPanel} aria-labelledby="aviso-mandar">
          <div className={e.tarjetaCab}>
            <h2 id="aviso-mandar">Mandar aviso</h2>
          </div>
          <div className={t.acciones}>
            <TextField
              label="Título"
              value={titulo}
              maxLength={80}
              onChange={(x) => setTitulo(x.target.value)}
            />
            <label className={t.campoTexto}>
              Texto del aviso (máximo 500 caracteres)
              <textarea value={texto} maxLength={500} onChange={(x) => setTexto(x.target.value)} />
            </label>
            <TextField
              label="Enlace dentro de ORGANICE (opcional)"
              value={enlace}
              maxLength={200}
              placeholder="/proveedor/servicios"
              onChange={(x) => setEnlace(x.target.value)}
              error={enlaceValido ? undefined : 'Escribe una página de ORGANICE que empiece con /'}
            />
            <Button disabled={!listo} loading={mandando} onClick={() => void mandar()}>
              {cuantas === undefined
                ? 'Mandar aviso'
                : `Mandar a ${personas(cuantas)}${audiencia === 'categoria' && nombreCategoria ? ` de ${nombreCategoria}` : ''}`}
            </Button>
            <Button variant="secondary" onClick={() => navigate('/admin/avisos')}>
              Cancelar
            </Button>
            <p className={t.nota}>
              Mandar pide de nuevo tu código y no se puede deshacer. Queda en la bitácora con el
              texto y a cuántas personas les llegó.
            </p>
          </div>
        </section>
      </div>
    </>
  )
}
