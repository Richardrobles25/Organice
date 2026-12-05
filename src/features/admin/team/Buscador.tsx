import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { leerNegocios, type NegocioAdmin } from '../business/api'
import { puede, type Permisos } from './api'
import { menuDe } from './modulos'
import m from './Marco.module.css'

// Pieza 1.11 · Búsqueda ⌘K del panel: desde cualquier pantalla se busca un negocio o se va a un
// módulo con el teclado (↑ ↓, Enter, Esc). Clientes, reservas y disputas se suman con sus bloques.

const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

type Resultado = { grupo: string; titulo: string; detalle: string; href: string }

export function Buscador({ permisos, alCerrar }: { permisos: Permisos; alCerrar: () => void }) {
  const { client } = useAuth()
  const navigate = useNavigate()
  const [texto, setTexto] = useState('')
  const [negocios, setNegocios] = useState<NegocioAdmin[]>([])
  const [activo, setActivo] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)

  useEffect(() => {
    entrada.current?.focus()
    if (!puede(permisos, 'aprobar_negocios') && !puede(permisos, 'ver_dinero')) return
    let vigente = true
    leerNegocios(client).then(
      (n) => vigente && setNegocios(n),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client, permisos])

  const resultados = useMemo<Resultado[]>(() => {
    const q = sinAcentos(texto.trim())
    const negs = negocios
      .filter((n) => !q || sinAcentos(`${n.nombre} ${n.dueno} ${n.correo}`).includes(q))
      .slice(0, q ? 6 : 3)
      .map((n) => ({
        grupo: 'Negocios',
        titulo: n.nombre,
        detalle: [n.dueno, n.lugar].filter(Boolean).join(' · '),
        href: `/admin/negocios/${n.id}`,
      }))
    const modulos = menuDe(permisos)
      .flatMap((g) => g.modulos)
      .filter((x) => !q || sinAcentos(x.label).includes(q))
      .slice(0, q ? 6 : 4)
      .map((x) => ({ grupo: 'Ir a', titulo: x.label, detalle: '', href: x.href }))
    return [...negs, ...modulos]
  }, [texto, negocios, permisos])

  const seleccionado = Math.min(activo, Math.max(resultados.length - 1, 0))

  function ir(r: Resultado) {
    alCerrar()
    navigate(r.href)
  }

  return (
    <div className={m.capa} role="presentation" onMouseDown={alCerrar}>
      <div
        className={m.buscador}
        role="dialog"
        aria-modal="true"
        aria-label="Buscar"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={m.buscadorEntrada}>
          <input
            ref={entrada}
            value={texto}
            placeholder="Busca un negocio, dueño o módulo"
            aria-label="Buscar"
            onChange={(e) => {
              setTexto(e.target.value)
              setActivo(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') alCerrar()
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActivo((n) => Math.min(n + 1, resultados.length - 1))
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActivo((n) => Math.max(n - 1, 0))
              }
              if (e.key === 'Enter' && resultados[seleccionado]) ir(resultados[seleccionado])
            }}
          />
          <kbd>Esc</kbd>
        </div>
        {resultados.length === 0 ? (
          <p className={m.buscadorVacio}>Nada coincide con “{texto}”.</p>
        ) : (
          <ul className={m.buscadorLista} role="listbox" aria-label="Resultados">
            {resultados.map((r, i) => (
              <li key={r.grupo + r.href} role="presentation">
                {(i === 0 || resultados[i - 1].grupo !== r.grupo) && (
                  <span className={m.buscadorGrupo}>{r.grupo}</span>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === seleccionado}
                  className={m.buscadorOpcion}
                  onMouseEnter={() => setActivo(i)}
                  onClick={() => ir(r)}
                >
                  <strong>{r.titulo}</strong>
                  {r.detalle && <span>{r.detalle}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className={m.buscadorPie}>
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> Moverte
          </span>
          <span>
            <kbd>Enter</kbd> Abrir
          </span>
          <span>
            <kbd>Esc</kbd> Cerrar
          </span>
        </div>
      </div>
    </div>
  )
}
