import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/components'
import { DOCUMENTOS } from '../registro/documentos'
import s from '../rostro/Rostro.module.css'
import { abrirEscaneo, subirEscaneo, type EscaneoAbierto } from './api'
import { Escaner } from './Escaner'

// Bloque B1 · RF-056 y RF-062 · Lo que abre el QR en el teléfono para escanear un documento, sin
// iniciar sesión. El código va después del `#`, así no llega a los registros de ningún servidor.

type Estado =
  | { paso: 'abriendo' }
  | { paso: 'falla'; texto: string }
  | { paso: 'inicio' | 'escanear' | 'listo'; abierto: EscaneoAbierto }

export function EscanearTelefonoPage() {
  const { client } = useAuth()
  const [token] = useState(() => window.location.hash.slice(1))
  const [estado, setEstado] = useState<Estado>({ paso: 'abriendo' })

  useEffect(() => {
    let vigente = true
    abrirEscaneo(client, token).then(
      (abierto) => vigente && setEstado({ paso: 'inicio', abierto }),
      (e: { code?: string; message?: string }) =>
        vigente &&
        setEstado({
          paso: 'falla',
          texto:
            e.code === 'P0002' && e.message
              ? `${e.message}.`
              : 'No pudimos abrir el código. Revisa tu internet y vuelve a escanearlo.',
        }),
    )
    return () => {
      vigente = false
    }
  }, [client, token])

  const abierto = 'abierto' in estado ? estado.abierto : undefined
  const titulo = abierto?.tipo ? DOCUMENTOS[abierto.tipo].titulo : (abierto?.permiso ?? 'Documento')

  return (
    <main className={s.telefono}>
      <div className={s.hoja}>
        {estado.paso === 'abriendo' && <p aria-busy="true">Abriendo…</p>}
        {estado.paso === 'falla' && (
          <>
            <h1>Este código no sirve</h1>
            <p role="alert">{estado.texto}</p>
          </>
        )}
        {estado.paso === 'inicio' && (
          <>
            <h1>{titulo}</h1>
            <p>
              Es para <strong>{estado.abierto.negocio}</strong> en ORGANICE. Solo lo ve el equipo
              que revisa los documentos.
            </p>
            <ul className={s.puntos}>
              <li>Busca un lugar con luz y ponlo sobre una mesa de otro color.</li>
              <li>Acomódalo en el recuadro hasta que se ponga verde.</li>
              <li>Si tu teléfono pregunta, deja que use la cámara.</li>
            </ul>
            <Button
              fullWidth
              onClick={() => setEstado({ paso: 'escanear', abierto: estado.abierto })}
            >
              Abrir la cámara
            </Button>
          </>
        )}
        {estado.paso === 'escanear' && (
          <Escaner
            identificacion={estado.abierto.tipo === 'identificacion'}
            nombre={titulo}
            alUsar={async (archivo) => {
              await subirEscaneo(client, token, archivo)
              setEstado({ paso: 'listo', abierto: estado.abierto })
            }}
          />
        )}
        {estado.paso === 'listo' && (
          <>
            <h1>Listo, ya lo recibimos</h1>
            <p role="status">Puedes cerrar esta página y seguir en la computadora.</p>
          </>
        )}
      </div>
    </main>
  )
}
