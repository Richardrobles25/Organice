import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { agruparPermisos } from './agrupar'
import { leerPermisosPorRevisar, type PermisoAdmin } from './api'
import { MarcoAdmin } from './MarcoAdmin'
import { PermisoFila } from './PermisoFila'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import s from './Admin.module.css'

// Bloque B1 · RF-085 · Permisos de servicios por revisar (licencias, Protección Civil, aviso
// sanitario…), por negocio y, dentro, por servicio. Al aprobar los obligatorios de un servicio, se publica solo.

let avisos = 0

export function PermisosPage() {
  const [version, setVersion] = useState(0)
  return (
    <MarcoAdmin seccion="permisos" version={version}>
      <Permisos alCambiar={() => setVersion((v) => v + 1)} />
    </MarcoAdmin>
  )
}

function Permisos({ alCambiar }: { alCambiar: () => void }) {
  const { client } = useAuth()
  const [lista, setLista] = useState<PermisoAdmin[]>()
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error'; texto: string; clave: number }>()
  const negocios = useMemo(() => lista && agruparPermisos(lista), [lista])
  const paginas = usePaginas(negocios, 5)

  const cargar = useCallback(
    () => leerPermisosPorRevisar(client).then(setLista, () => setLista([])),
    [client],
  )
  useEffect(() => {
    void cargar()
  }, [cargar])

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Permisos</h1>
          <p className={s.atenuado}>
            Documentos legales de cada servicio. Cuando apruebas los obligatorios, el servicio se
            publica solo.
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
      <Paginacion paginas={paginas} nombre="negocios">
        <h2>
          Por revisar · {lista?.length ?? 0}
          {!!negocios?.length &&
            ` de ${negocios.length} ${negocios.length === 1 ? 'negocio' : 'negocios'}`}
        </h2>
      </Paginacion>
      {!lista ? (
        <div className={s.cargando} aria-busy="true" />
      ) : lista.length === 0 ? (
        <p className={s.vacio}>No hay permisos por revisar.</p>
      ) : (
        paginas.visibles.map((n) => (
          <section key={n.negocio} className={s.grupoNegocio} aria-label={n.nombre}>
            <header>
              <h3>
                <Link to={`/admin/negocios/${n.negocio}`}>{n.nombre}</Link>
              </h3>
              <span className={s.atenuado}>
                {n.permisos} {n.permisos === 1 ? 'permiso' : 'permisos'}
              </span>
            </header>
            {n.servicios.map((x) => (
              <div key={x.nombre} className={s.grupoServicio}>
                <h4>{x.nombre}</h4>
                <ul className={s.lista}>
                  {x.permisos.map((p) => (
                    <PermisoFila
                      key={p.id}
                      p={p}
                      alCambiar={() => {
                        void cargar()
                        alCambiar()
                      }}
                      alAviso={(tipo, texto) => setAviso({ tipo, texto, clave: ++avisos })}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))
      )}
    </>
  )
}
