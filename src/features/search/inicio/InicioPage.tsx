import { useState } from 'react'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { ultimaBusqueda } from '../busqueda'
import { Encabezado, Pestanas } from '../Marco'
import {
  ArmadorYSueltos,
  Carrusel,
  CategoriasFila,
  FranjaProveedores,
  PieDePagina,
  Portada,
} from './secciones'
import { useFilas } from './filas'
import { InicioCelular } from './InicioCelular'
import s from './inicio.module.css'

/** Página de inicio (RF-013 y RF-014). Figma: "Inicio · escritorio" e "Inicio · celular". */
export function InicioPage() {
  const [busqueda] = useState(ultimaBusqueda)
  // Las filas enseñan siempre lo libre de mañana.
  const { fecha, resumen, elegida, elegir, filas } = useFilas(busqueda.categoria)
  const celular = useEsCelular()

  // En celular, el inicio tiene su propio diseño (mismos datos).
  if (celular)
    return (
      <InicioCelular
        busqueda={busqueda}
        categoria={elegida}
        fecha={fecha}
        onCategoria={elegir}
        filas={filas}
      />
    )

  return (
    <div className={s.pagina}>
      <Encabezado />
      <main>
        <Portada />
        <CategoriasFila activa={elegida} resumen={resumen} onElegir={elegir} />
        {filas.map((fila, i) => (
          <Carrusel
            key={fila.categoria}
            {...fila}
            fecha={fecha}
            busqueda={busqueda}
            conFecha={i === 0}
          />
        ))}
        <ArmadorYSueltos resumen={resumen} />
        <FranjaProveedores />
      </main>
      <PieDePagina />
      <Pestanas />
    </div>
  )
}
