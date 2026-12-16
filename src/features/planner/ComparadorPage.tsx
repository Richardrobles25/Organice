import { useNavigate, useSearchParams } from 'react-router'
import { leerBusqueda } from '@/features/search/busqueda'
import { Encabezado } from '@/features/search/Marco'
import { TablaComparar } from './TablaComparar'
import { aComparar, leerLista, limpiarLista } from './comparador'
import s from './comparador.module.css'

// RF-025 · La comparación en su propia pantalla: para enlaces compartidos y para una fiesta.
//   /comparar?categoria=…&n=negocio-1,negocio-2&fecha=…&invitados=…
//   /comparar?categoria=…&n=…&evento=…   usa la fecha, los invitados y el turno de la fiesta.
// Desde la ficha se abre encima, como ventana (VentanaComparar).

export function ComparadorPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { categoria, fecha, invitados } = leerBusqueda(params)
  const evento = params.get('evento')
  const enEvento = params.get('desde') === 'evento'
  const n = params.get('n')
  const lista = limpiarLista(n === null ? leerLista(categoria) : n.split(','))

  return (
    <div className={s.pagina}>
      <Encabezado celular={{ titulo: 'Comparar' }} />
      <main className={s.principal}>
        <TablaComparar
          categoria={categoria}
          lista={lista}
          fecha={fecha}
          invitados={invitados}
          evento={evento}
          enEvento={enEvento}
          onCambiar={(cambio) =>
            void navigate(
              aComparar(
                { categoria, evento, enEvento, fecha, invitados, ...cambio },
                cambio.lista ?? lista,
              ),
              { replace: true, preventScrollReset: true },
            )
          }
        />
      </main>
    </div>
  )
}
