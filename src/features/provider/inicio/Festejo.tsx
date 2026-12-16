import b from './Bienvenida.module.css'

// La palomita con confeti de "¡Tu negocio fue aprobado!" y "¡Tu servicio fue aprobado!". Cae una
// sola vez, sin animación si la persona pidió menos movimiento.

// Piezas de confeti: posición final (x, y en px desde la palomita), color y giro.
const COLORES = ['#8b6f4e', '#2f9e5b', '#e8a93d', '#d93b3b', '#17181a', '#8cb2e6']
const CONFETI = Array.from({ length: 28 }, (_, i) => {
  const angulo = (-170 + (160 * i) / 27) * (Math.PI / 180)
  const distancia = 70 + ((i * 37) % 90)
  return {
    x: Math.round(Math.cos(angulo) * distancia * 1.6),
    y: Math.round(Math.sin(angulo) * distancia * 0.8),
    color: COLORES[i % COLORES.length],
    giro: (i * 47) % 180,
    redondo: i % 3 === 0,
  }
})

export function Festejo() {
  return (
    <div className={b.marca}>
      <span className={b.palomita} aria-hidden="true">
        ✓
      </span>
      <span className={b.confeti} aria-hidden="true">
        {CONFETI.map((c, i) => (
          <i
            key={i}
            style={
              {
                '--x': `${c.x}px`,
                '--y': `${c.y}px`,
                '--giro': `${c.giro}deg`,
                background: c.color,
                borderRadius: c.redondo ? '50%' : '2px',
                width: c.redondo ? 8 : i % 2 ? 12 : 6,
                height: c.redondo ? 8 : i % 2 ? 6 : 12,
                animationDelay: `${((i * 5) % 9) * 35}ms`,
              } as React.CSSProperties
            }
          />
        ))}
      </span>
    </div>
  )
}
