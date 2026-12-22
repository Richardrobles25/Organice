import { Link } from 'react-router'
import f from './Finanzas.module.css'

// Piezas que comparten las pantallas de Finanzas. La cuenta de pago (RF-074) se agrega a las
// pestañas cuando se conecte la pasarela.

const PESTANAS = [
  { id: 'resumen', label: 'Resumen', href: '/proveedor/finanzas' },
  { id: 'pagos', label: 'Pagos', href: '/proveedor/finanzas/pagos' },
  { id: 'reclamaciones', label: 'Reclamaciones', href: '/proveedor/reclamaciones' },
] as const

export function PestanasFinanzas({ activa }: { activa: (typeof PESTANAS)[number]['id'] }) {
  return (
    <nav className={f.pestanas} aria-label="Secciones de Finanzas">
      {PESTANAS.map((p) => (
        <Link key={p.id} to={p.href} aria-current={p.id === activa ? 'page' : undefined}>
          {p.label}
        </Link>
      ))}
    </nav>
  )
}
