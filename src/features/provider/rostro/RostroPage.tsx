import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, Checkbox } from '@/shared/components'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { MarcoRegistro } from '../registro/MarcoRegistro'
import registro from '../registro/RegistroNegocio.module.css'
import { estadoRostro, iniciarRostro, subirRostro, type CodigoRostro } from './api'
import { CodigoQr } from './CodigoQr'
import { Grabadora } from './Grabadora'
import s from './Rostro.module.css'

// Bloque B1 · RF-057 · Video del rostro del representante, dentro del paso 2 del registro: el permiso,
// y después la cámara. En computadora se ofrece primero seguir en el teléfono con un QR.

const DOCUMENTOS = '/proveedor/registro/documentos'
const CADA = 3000

export function RostroPage() {
  const { client } = useAuth()
  const navigate = useNavigate()
  const celular = useEsCelular()
  const [acepta, setAcepta] = useState(false)
  const [codigo, setCodigo] = useState<CodigoRostro>()
  const [aqui, setAqui] = useState(false)
  const [pidiendo, setPidiendo] = useState(false)
  const [error, setError] = useState<string>()

  async function pedir() {
    setPidiendo(true)
    setError(undefined)
    try {
      setCodigo(await iniciarRostro(client))
    } catch (e) {
      setError((e as { message?: string }).message ?? 'Algo salió mal. Inténtalo de nuevo')
    } finally {
      setPidiendo(false)
    }
  }

  return (
    <MarcoRegistro paso={2}>
      <section className={`${registro.tarjeta} ${s.hoja}`}>
        <Link className={s.regresar} to={DOCUMENTOS}>
          ← Regresar a tus documentos
        </Link>
        {error && <Alert type="error" title={`${error}.`} />}
        {!codigo ? (
          <>
            <h1>Graba un video corto de tu cara</h1>
            <p>
              Debe grabarlo la persona que sale en la identificación. Lo comparamos con su foto para
              que nadie registre un negocio a nombre de otra persona.
            </p>
            <ul className={s.puntos}>
              <li>Busca un lugar con luz, sin lentes oscuros ni gorra.</li>
              <li>Pon tu cara en el óvalo y haz los 3 movimientos que te pida.</li>
              <li>Toma menos de un minuto y no graba sonido.</li>
            </ul>
            <div className={s.permiso}>
              <Checkbox checked={acepta} onChange={(e) => setAcepta(e.target.checked)}>
                Autorizo a ORGANICE a usar el video de mi cara, que es un dato personal sensible,
                solo para compararlo con mi identificación. Lo ve únicamente el equipo que revisa mi
                solicitud y se borra cuando se aprueba.{' '}
                <Link to="/privacidad">Aviso de privacidad</Link>
              </Checkbox>
            </div>
            <Button fullWidth disabled={!acepta} loading={pidiendo} onClick={() => void pedir()}>
              Continuar
            </Button>
          </>
        ) : celular || aqui ? (
          <Grabadora
            movimientos={codigo.movimientos}
            alUsar={async (video) => {
              await subirRostro(client, codigo.token, video)
              navigate(DOCUMENTOS)
            }}
          />
        ) : (
          <EnTelefono
            key={codigo.token}
            codigo={codigo}
            alTerminar={() => navigate(DOCUMENTOS)}
            alPedirOtro={() => void pedir()}
            pidiendo={pidiendo}
            alUsarAqui={() => setAqui(true)}
          />
        )}
      </section>
    </MarcoRegistro>
  )
}

function EnTelefono({
  codigo,
  alTerminar,
  alPedirOtro,
  alUsarAqui,
  pidiendo,
}: {
  codigo: CodigoRostro
  alTerminar: () => void
  alPedirOtro: () => void
  alUsarAqui: () => void
  pidiendo: boolean
}) {
  const { client } = useAuth()
  const [abierto, setAbierto] = useState(false)
  const [vencido, setVencido] = useState(false)

  // Pregunta cómo va el teléfono hasta que termina o se vence el código.
  useEffect(() => {
    let vigente = true
    const reloj = setInterval(() => {
      estadoRostro(client).then(
        (e) => {
          if (!vigente || !e) return
          setAbierto(e.abierto)
          if (e.terminado) alTerminar()
          else if (e.vencido) {
            setVencido(true)
            clearInterval(reloj)
          }
        },
        () => {},
      )
    }, CADA)
    return () => {
      vigente = false
      clearInterval(reloj)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola espera por código
  }, [client])

  const enlace = `${window.location.origin}/rostro#${codigo.token}`
  const enEstaMaquina = ['localhost', '127.0.0.1'].includes(window.location.hostname)

  return (
    <>
      <h1>Sigue en tu teléfono</h1>
      {vencido ? (
        <>
          <p role="status">Este código ya venció. Pide otro para continuar.</p>
          <Button loading={pidiendo} onClick={alPedirOtro}>
            Crear otro código
          </Button>
        </>
      ) : abierto ? (
        <p role="status">
          Tu teléfono ya abrió el código. Sigue lo que te pide ahí; esta página avanza sola cuando
          termines.
        </p>
      ) : (
        <div className={s.qr}>
          <CodigoQr enlace={enlace} titulo="Código QR para grabar el video en tu teléfono" />
          <div>
            <ol>
              <li>Abre la cámara de tu teléfono.</li>
              <li>Apunta al código y toca el enlace.</li>
              <li>Graba tu video. Esta página avanza sola.</li>
            </ol>
            <p>El código sirve 20 minutos y una sola vez. No lo compartas.</p>
          </div>
        </div>
      )}
      {enEstaMaquina && !vencido && (
        <p>
          Estás en la versión de prueba de tu computadora: el teléfono no puede abrir este código.
        </p>
      )}
      <button type="button" className={s.enlace} onClick={alUsarAqui} disabled={vencido}>
        Usar la cámara de esta computadora
      </button>
    </>
  )
}
