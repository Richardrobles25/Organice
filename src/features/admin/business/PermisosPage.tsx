import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { leerPermisosPorRevisar, type PermisoAdmin } from './api'
import { MarcoAdmin } from './MarcoAdmin'
import { PermisoFila } from './PermisoFila'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import s from './Admin.module.css'

// Bloque B1 · RF-085 · Permisos de servicios por revisar (licencias, Protección Civil, aviso
// sanitario…). Al aprobar los obligatorios de un servicio, se publica solo.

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
  const paginas = usePaginas(lista, 8)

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
      <Paginacion paginas={paginas} nombre="permisos">
        <h2>Por revisar · {lista?.length ?? 0}</h2>
      </Paginacion>
      {!lista ? (
        <div className={s.cargando} aria-busy="true" />
      ) : lista.length === 0 ? (
        <p className={s.vacio}>No hay permisos por revisar.</p>
      ) : (
        <ul className={s.lista}>
          {paginas.visibles.map((p) => (
            <PermisoFila
              key={p.id}
              p={p}
              conNegocio
              alCambiar={() => {
                void cargar()
                alCambiar()
              }}
              alAviso={(tipo, texto) => setAviso({ tipo, texto, clave: ++avisos })}
            />
          ))}
        </ul>
      )}
    </>
  )
}
