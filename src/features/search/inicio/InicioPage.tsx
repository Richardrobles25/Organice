import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { libresDeCategoria, resumenCategorias, type Resultado, type ResumenCategoria } from '../api'
import { todayIn } from '@/shared/lib/formato'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { ultimaBusqueda, type Categoria } from '../busqueda'
import { Encabezado, Pestanas } from '../Marco'
import {
  ArmadorYSueltos,
  Carrusel,
  CategoriasFila,
  FranjaProveedores,
  PieDePagina,
  Portada,
} from './secciones'
import { InicioCelular } from './InicioCelular'
import s from './inicio.module.css'

type Carga<T> = { clave: string; datos?: T }

/** Página de inicio (RF-013 y RF-014). Figma: "Inicio · escritorio" e "Inicio · celular". */
export function InicioPage() {
  const { client } = useAuth()
  // La fila de proveedores libres siempre es de hoy: el día en que se abre la página.
  const [busqueda] = useState(ultimaBusqueda)
  const [fecha] = useState(() => todayIn())
  const [categoria, setCategoria] = useState<Categoria>(busqueda.categoria)
  const [resumen, setResumen] = useState<Carga<ResumenCategoria[]>>()
  const [libres, setLibres] = useState<Carga<Resultado[]>>()
  const claveLibres = `${categoria}|${fecha}`

  useEffect(() => {
    let activo = true
    resumenCategorias(client, fecha).then(
      (datos) => activo && setResumen({ clave: fecha, datos }),
      () => activo && setResumen({ clave: fecha }),
    )
    return () => {
      activo = false
    }
  }, [client, fecha])

  useEffect(() => {
    let activo = true
    libresDeCategoria(client, categoria, fecha).then(
      (datos) => activo && setLibres({ clave: claveLibres, datos }),
      () => activo && setLibres({ clave: claveLibres }),
    )
    return () => {
      activo = false
    }
  }, [client, categoria, fecha, claveLibres])

  const actual = libres?.clave === claveLibres ? libres : undefined
  const celular = useEsCelular()

  // En celular, el inicio tiene su propio diseño (mismos datos).
  if (celular)
    return (
      <InicioCelular
        busqueda={busqueda}
        categoria={categoria}
        fecha={fecha}
        onCategoria={setCategoria}
        proveedores={actual?.datos}
        error={Boolean(actual && !actual.datos)}
      />
    )

  return (
    <div className={s.pagina}>
      <Encabezado />
      <main>
        <Portada />
        <CategoriasFila activa={categoria} resumen={resumen?.datos} onElegir={setCategoria} />
        <Carrusel
          categoria={categoria}
          fecha={fecha}
          busqueda={busqueda}
          proveedores={actual?.datos}
          error={Boolean(actual && !actual.datos)}
        />
        <ArmadorYSueltos resumen={resumen?.datos} />
        <FranjaProveedores />
      </main>
      <PieDePagina />
      <Pestanas />
    </div>
  )
}
