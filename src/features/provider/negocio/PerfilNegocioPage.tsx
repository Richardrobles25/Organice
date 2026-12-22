import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router'
import { useAuth } from '@/features/auth'
import { aPerfil } from '@/features/catalog/perfil/enlace'
import { CargaArchivos } from '@/features/media'
import { Alert, PhoneField, TextField } from '@/shared/components'
import { fotoChica, urlPublica } from '@/shared/lib/archivos'
import { formatMoney } from '@/shared/lib/formato'
import { leerTelefono, numeroCompleto } from '@/shared/lib/telefono'
import { leerCatalogo, type Servicio } from '../catalogo/api'
import { AvisoFijo } from '../catalogo/Avisos'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { recordarLogo } from '../modo/logo'
import type { MiNegocio } from '../registro/api'
import {
  guardarPerfil,
  leerPerfil,
  ponerImagen,
  quitarImagen,
  type ImagenNegocio,
  type Perfil,
} from './api'
import n from './Negocio.module.css'
import styles from '../catalogo/Catalogo.module.css'
import e from '../catalogo/EditarServicio.module.css'

// Bloque B1 · RF-059 · Perfil del negocio (Figma · D04 · B4.1): la marca. Identidad, ubicación,
// contacto (privado hasta apartar) y "Sobre tu negocio". Capacidad, horarios y categorías van en
// cada servicio.

export function PestanasMiNegocio() {
  return (
    <nav className={styles.pestanas} aria-label="Mi negocio">
      <NavLink to="/proveedor/negocio" end>
        Perfil
      </NavLink>
      <NavLink to="/proveedor/negocio/galeria">Galería</NavLink>
    </nav>
  )
}

type Seccion = 'logo' | 'portada'

let avisos = 0
const nuevaClave = () => ++avisos
const ESTE_ANIO = new Date().getFullYear()

export function PerfilNegocioPage() {
  return (
    <MarcoProveedor seccion="negocio">
      {(negocio) => <PerfilNegocio negocio={negocio} />}
    </MarcoProveedor>
  )
}

function PerfilNegocio({ negocio }: { negocio: MiNegocio }) {
  const { client } = useAuth()
  const [p, setP] = useState<Perfil>()
  const [slug, setSlug] = useState('')
  const [logo, setLogo] = useState<ImagenNegocio | null>(null)
  const [portada, setPortada] = useState<ImagenNegocio | null>(null)
  const [servicios, setServicios] = useState<Servicio[]>([])
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<{
    tipo: 'error' | 'success'
    texto: string
    clave: number
    deshacer?: () => void
  }>()

  useEffect(() => {
    let vigente = true
    Promise.all([leerPerfil(client, negocio.id), leerCatalogo(client)])
      .then(([r, s]) => {
        if (!vigente) return
        setP(r.perfil)
        setSlug(r.slug)
        setLogo(r.logo)
        setPortada(r.portada)
        setServicios(s)
      })
      .catch(
        () =>
          vigente &&
          setAviso({ tipo: 'error', texto: 'No pudimos cargar tu perfil.', clave: nuevaClave() }),
      )
    return () => {
      vigente = false
    }
  }, [client, negocio.id])

  if (!p) return <div className={e.cargando} aria-busy="true" />
  const cambiar = (c: Partial<Perfil>) => setP((x) => (x ? { ...x, ...c } : x))

  async function guardar() {
    const err = (texto: string) => setAviso({ tipo: 'error', texto, clave: nuevaClave() })
    if (p!.nombre.trim().length < 2) return err('Escribe el nombre de tu negocio.')
    if (p!.anio && (Number(p!.anio) < 1900 || Number(p!.anio) > ESTE_ANIO))
      return err(`El año en que empezaste debe estar entre 1900 y ${ESTE_ANIO}.`)
    if (p!.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p!.correo.trim()))
      return err('Revisa el correo de contacto.')
    if (p!.whatsapp && !numeroCompleto(leerTelefono(p!.whatsapp))) return err('Revisa el WhatsApp.')
    setGuardando(true)
    try {
      await guardarPerfil(client, negocio.id, p!)
      setAviso({ tipo: 'success', texto: 'Cambios guardados.', clave: nuevaClave() })
    } catch (x) {
      // La base explica qué texto lleva un teléfono, un correo o una red.
      const { code, message } = x as { code?: string; message?: string }
      err(code === '22023' && message ? `${message}.` : 'No pudimos guardar. Inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  function mostrar(seccion: Seccion, img: ImagenNegocio | null) {
    if (seccion === 'portada') return setPortada(img)
    setLogo(img)
    // También en el encabezado.
    recordarLogo(negocio.id, img?.url ?? null)
  }

  async function imagen(seccion: Seccion, img: ImagenNegocio) {
    try {
      await ponerImagen(client, negocio.id, seccion, img.url)
      mostrar(seccion, img)
      // El "Deshacer" de una imagen anterior ya no aplica.
      setAviso(undefined)
    } catch {
      setAviso({ tipo: 'error', texto: 'No pudimos guardar la imagen.', clave: nuevaClave() })
    }
  }
  const subida = (seccion: Seccion) => (ruta: string) =>
    void imagen(seccion, { id: ruta, url: urlPublica(client, ruta) })

  async function quitar(seccion: Seccion, img: ImagenNegocio) {
    try {
      await quitarImagen(client, negocio.id, seccion)
      mostrar(seccion, null)
      setAviso({
        tipo: 'success',
        texto: seccion === 'logo' ? 'Quitamos tu logo.' : 'Quitamos tu portada.',
        clave: nuevaClave(),
        deshacer: () => void imagen(seccion, img),
      })
    } catch {
      setAviso({ tipo: 'error', texto: 'No pudimos quitar la imagen.', clave: nuevaClave() })
    }
  }

  const publicados = servicios.filter((s) => s.estado === 'publicado')
  const desde = publicados.map((s) => s.precioDesde ?? 0).filter(Boolean)
  // Lo que se ve en su perfil público (RF-127) y qué pasa mientras falta.
  const pasos: [string, boolean, string][] = [
    ['Logo', !!logo, 'Mientras tanto salen tus iniciales.'],
    ['Portada', !!portada, 'Mientras tanto sale una foto de tus servicios.'],
    ['Descripción', !!p.descripcion.trim(), 'Cuenta qué ofreces y para cuántas personas.'],
    ['Año en que empezaste', !!p.anio, 'Da confianza a quien no te conoce.'],
    ['Contacto', !!p.whatsapp, 'El cliente lo ve al apartar con el anticipo.'],
    ['Al menos un servicio publicado', publicados.length > 0, 'Sin él tu perfil no es público.'],
  ]
  const hechos = pasos.filter(([, ok]) => ok).length

  return (
    <div className={e.pagina}>
      <header className={styles.cabecera}>
        <div>
          <h1>Perfil del negocio</h1>
          <p className={styles.atenuado}>
            Así te ven los clientes en las búsquedas y en tu perfil.
          </p>
        </div>
        <div className={n.botones}>
          {/* En otra pestaña, para no perder lo que está escribiendo. */}
          <a className={styles.botonContorno} href={aPerfil(slug)} target="_blank" rel="noreferrer">
            Ver mi perfil como cliente
          </a>
          <button
            type="button"
            className={styles.botonOscuro}
            disabled={guardando}
            onClick={() => void guardar()}
          >
            Guardar cambios
          </button>
        </div>
      </header>
      <PestanasMiNegocio />
      {aviso && (
        <AvisoFijo>
          <Alert
            key={aviso.clave}
            type={aviso.tipo}
            title={aviso.texto}
            duracion={aviso.deshacer ? 10000 : aviso.tipo === 'success' ? 4000 : undefined}
            onCerrar={() => setAviso(undefined)}
          >
            {aviso.deshacer && (
              <button type="button" className={n.enlace} onClick={aviso.deshacer}>
                Deshacer
              </button>
            )}
          </Alert>
        </AvisoFijo>
      )}

      <div className={e.columnas}>
        <div className={e.principal}>
          <section className={e.tarjeta}>
            <h2>Identidad</h2>
            <p className={styles.atenuado}>Lo primero que ve un cliente al encontrarte.</p>
            <CargaArchivos
              cubeta="publico"
              carpeta={`proveedores/${negocio.id}/perfil`}
              tipo="foto"
              compacto
              className={n.identidad}
              vista={
                <div className={n.logo} data-vacio={!logo || undefined}>
                  {logo ? <img src={fotoChica(logo.url)} alt="Logo" /> : <span>Logo</span>}
                </div>
              }
              ayuda={
                logo
                  ? 'Arrastra otra imagen al círculo para cambiar tu logo.'
                  : 'Arrastra tu logo al círculo o elígelo desde tu equipo.'
              }
              textoBoton={logo ? 'Cambiar logo' : 'Subir logo'}
              accion={
                logo && (
                  <button
                    type="button"
                    className={n.enlace}
                    onClick={() => void quitar('logo', logo)}
                  >
                    Quitar logo
                  </button>
                )
              }
              onSubido={subida('logo')}
            />
            {portada ? (
              <CargaArchivos
                key="con-portada"
                cubeta="publico"
                carpeta={`proveedores/${negocio.id}/perfil`}
                tipo="foto"
                compacto
                className={n.cargaPortada}
                vista={
                  <div className={n.portada}>
                    <img src={portada.url} alt="Portada" />
                  </div>
                }
                ayuda="Arrastra otra imagen sobre la foto para cambiar tu portada."
                textoBoton="Cambiar portada"
                accion={
                  <button
                    type="button"
                    className={n.enlace}
                    onClick={() => void quitar('portada', portada)}
                  >
                    Quitar portada
                  </button>
                }
                onSubido={subida('portada')}
              />
            ) : (
              <CargaArchivos
                key="sin-portada"
                cubeta="publico"
                carpeta={`proveedores/${negocio.id}/perfil`}
                tipo="foto"
                textoZona="Arrastra aquí tu foto de portada o elígela desde tu equipo"
                textoBoton="Subir portada"
                onSubido={subida('portada')}
              />
            )}
            <p className={n.nota}>
              {portada && 'Las imágenes pueden ser JPG, PNG o WebP, hasta 10 MB. '}También puedes
              usar como portada una foto de tus servicios desde la{' '}
              <Link to="/proveedor/negocio/galeria">Galería</Link>.
            </p>
            <TextField
              label="Nombre del negocio"
              value={p.nombre}
              maxLength={80}
              onChange={(x) => cambiar({ nombre: x.target.value })}
            />
            <label className={e.selector}>
              <span>Descripción</span>
              <textarea
                rows={3}
                maxLength={600}
                value={p.descripcion}
                onChange={(x) => cambiar({ descripcion: x.target.value })}
              />
            </label>
            <p className={n.nota}>{p.descripcion.length} de 600 caracteres</p>
          </section>

          <section className={e.tarjeta}>
            <h2>Ubicación</h2>
            <p className={styles.atenuado}>
              Se muestra como zona; la dirección exacta solo se comparte al apartar.
            </p>
            <div className={e.fila}>
              <TextField label="Estado" value={p.estado} disabled />
              <TextField label="Municipio" value={p.municipio} disabled />
            </div>
            <div className={e.fila}>
              <TextField
                label="Colonia"
                value={p.colonia}
                maxLength={80}
                onChange={(x) => cambiar({ colonia: x.target.value })}
              />
              <TextField
                label="Vas a eventos en un radio de"
                inputMode="numeric"
                value={p.cobertura}
                placeholder="20"
                trailing={<span className={e.sufijo}>km</span>}
                onChange={(x) =>
                  cambiar({ cobertura: x.target.value.replace(/\D/g, '').slice(0, 3) })
                }
              />
            </div>
            <p className={n.nota}>
              El estado y el municipio se cambian escribiéndonos, porque definen tus permisos.
            </p>
          </section>

          <section className={e.tarjeta}>
            <h2>Contacto</h2>
            <div className={e.reembolso}>
              <strong>Tus datos de contacto se mantienen privados</strong>
              <span>
                Los clientes los ven solo después de apartar tu servicio y pagar el anticipo.
              </span>
            </div>
            <div className={e.fila}>
              <PhoneField
                label="WhatsApp"
                value={p.whatsapp}
                onChange={(v) => cambiar({ whatsapp: v })}
              />
              <TextField
                label="Teléfono (opcional)"
                inputMode="tel"
                value={p.telefono}
                maxLength={20}
                onChange={(x) => cambiar({ telefono: x.target.value })}
              />
            </div>
            <div className={e.fila}>
              <TextField
                label="Correo de contacto"
                type="email"
                value={p.correo}
                maxLength={120}
                onChange={(x) => cambiar({ correo: x.target.value })}
              />
              <TextField
                label="Instagram"
                value={p.redes.instagram ?? ''}
                placeholder="@tunegocio"
                maxLength={60}
                onChange={(x) => cambiar({ redes: { ...p.redes, instagram: x.target.value } })}
              />
            </div>
            <div className={e.fila}>
              <TextField
                label="Facebook"
                value={p.redes.facebook ?? ''}
                placeholder="facebook.com/tunegocio"
                maxLength={120}
                onChange={(x) => cambiar({ redes: { ...p.redes, facebook: x.target.value } })}
              />
              <TextField
                label="TikTok (opcional)"
                value={p.redes.tiktok ?? ''}
                placeholder="@tunegocio"
                maxLength={60}
                onChange={(x) => cambiar({ redes: { ...p.redes, tiktok: x.target.value } })}
              />
            </div>
          </section>

          <section className={e.tarjeta}>
            <h2>Sobre tu negocio</h2>
            <div className={n.anio}>
              <TextField
                label="¿En qué año empezaste?"
                inputMode="numeric"
                value={p.anio}
                placeholder="2014"
                onChange={(x) => cambiar({ anio: x.target.value.replace(/\D/g, '').slice(0, 4) })}
              />
            </div>
            <label className={e.selector}>
              <span>Tu historia (opcional)</span>
              <textarea
                rows={4}
                maxLength={1000}
                value={p.historia}
                placeholder="Cómo empezaste, qué te hace diferente…"
                onChange={(x) => cambiar({ historia: x.target.value })}
              />
            </label>
          </section>
        </div>

        <aside className={e.lateral}>
          <section className={`${e.tarjeta} ${e.vista}`}>
            {portada ? (
              <img src={portada.url} alt="" />
            ) : (
              <div className={e.vistaSinFoto}>Tu portada aparecerá aquí</div>
            )}
            <div>
              <small className={e.sobretitulo}>ASÍ TE VERÁN EN LAS BÚSQUEDAS</small>
              <h3>{p.nombre.trim() || 'Tu negocio'}</h3>
              <p className={styles.atenuado}>
                {publicados.length} {publicados.length === 1 ? 'servicio' : 'servicios'} ·{' '}
                {p.municipio || 'tu zona'}
              </p>
              {desde.length > 0 && (
                <p className={e.vistaPrecio}>
                  Desde <strong>{formatMoney(Math.min(...desde), { cents: false })}</strong>
                </p>
              )}
            </div>
          </section>
          <section className={e.tarjeta}>
            <p className={n.avance}>
              <strong>Tu perfil está al {Math.round((hechos / pasos.length) * 100)}%</strong>
              <span>
                {hechos} de {pasos.length}
              </span>
            </p>
            <ul className={n.pasos}>
              {pasos.map(([t, ok, mientras]) => (
                <li key={t}>
                  <span>
                    {t}
                    {!ok && <small className={n.mientras}>{mientras}</small>}
                  </span>
                  {ok ? (
                    <small>Listo</small>
                  ) : t.startsWith('Al menos') ? (
                    <Link to="/proveedor/servicios/nuevo">Completar</Link>
                  ) : (
                    <small className={n.falta}>Falta</small>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
