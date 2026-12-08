import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { leerNegocios, type NegocioAdmin } from '../business/api'
import { puede, type Permisos } from './api'
import { menuDe } from './modulos'
import m from './Marco.module.css'

// Pieza 1.11 · Búsqueda del panel, dentro de la barra superior: se escribe ahí mismo y los
// resultados salen debajo (negocios y módulos). ⌘K o Ctrl+K pone el cursor en ella; ↑ ↓ para
// moverse, Enter para abrir y Esc para cerrar. Clientes, reservas y disputas se suman con sus bloques.

const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

type Resultado = { grupo: string; titulo: string; detalle: string; href: string }

export function Buscador({ permisos }: { permisos: Permisos }) {
  const { client } = useAuth()
  const navigate = useNavigate()
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [negocios, setNegocios] = useState<NegocioAdmin[]>()
  const [activo, setActivo] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)
  const caja = useRef<HTMLDivElement>(null)
  const buscaNegocios = puede(permisos, 'aprobar_negocios') || puede(permisos, 'ver_dinero')

  // ⌘K o Ctrl+K pone el cursor en la búsqueda desde cualquier pantalla del panel.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        entrada.current?.focus()
        setAbierto(true)
      }
    }
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [])

  // Un clic fuera la cierra.
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('pointerdown', fuera)
    return () => document.removeEventListener('pointerdown', fuera)
  }, [abierto])

  // Los negocios se piden la primera vez que se abre.
  useEffect(() => {
    if (!abierto || negocios || !buscaNegocios) return
    let vigente = true
    leerNegocios(client).then(
      (n) => vigente && setNegocios(n),
      () => vigente && setNegocios([]),
    )
    return () => {
      vigente = false
    }
  }, [abierto, negocios, buscaNegocios, client])

  const resultados = useMemo<Resultado[]>(() => {
    const q = sinAcentos(texto.trim())
    const negs = (negocios ?? [])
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
    setAbierto(false)
    setTexto('')
    entrada.current?.blur()
    navigate(r.href)
  }

  return (
    <div className={m.buscar} ref={caja}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
        <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input
        ref={entrada}
        className={m.buscarTexto}
        value={texto}
        placeholder="Buscar negocio, dueño o módulo"
        aria-label="Buscar"
        role="combobox"
        aria-expanded={abierto}
        aria-controls="resultados-busqueda"
        aria-autocomplete="list"
        onFocus={() => setAbierto(true)}
        onChange={(e) => {
          setTexto(e.target.value)
          setActivo(0)
          setAbierto(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setAbierto(false)
            entrada.current?.blur()
          }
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
      {!abierto && <kbd>⌘K</kbd>}
      {abierto && (
        <div className={m.resultados} id="resultados-busqueda">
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
      )}
    </div>
  )
}
