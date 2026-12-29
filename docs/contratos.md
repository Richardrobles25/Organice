# Contratos compartidos (cimiento 1.5)

Aprobados por Nicolás el 28/11/2026 y por Ricardo al revisar el pull request. Cambiarlos requiere un PR con las pruebas en verde y avisar antes a la otra persona (desde el 01/12/2026 ya no se espera su aprobación).

- **Tipos:** `src/shared/contracts/types.ts` (la interfaz `Contracts`).
- **Versión simulada:** `src/shared/contracts/mock.ts`, en memoria y sin base de datos.
- **Reales:** funciones de Postgres (RPC) con el mismo nombre en `snake_case`. Llegan en el bloque de su dueño. Ya existen las de Track A del bloque A2 (migración `20261209000001_motor_reservas.sql`): `check_availability`, `create_booking`, `confirm_booking` (solo con la llave del servidor), `cancel_booking`, `reschedule_booking` y `answer_reschedule`; en la app se llaman desde `src/features/bookings/api.ts`. Del bloque B3 (migración `20261210000002_reservas_proveedor.sql`, Track B) son `reservas_proveedor`, `reserva_proveedor`, `modificar_reserva` (el proveedor propone invitados; las notas se guardan al momento), `responder_cambio` (el cliente acepta o rechaza esa propuesta), `calificar_cliente`, `responder_resena` y `equipo_evento` (los demás proveedores de la fiesta, RF-125; migración `20261215000001_equipo_evento.sql`); el proveedor cancela con el mismo `cancel_booking` y responde la nueva fecha que pidió el cliente con `answer_reschedule`. Se llaman desde `src/features/provider/reservas/api.ts`. Del bloque B2 (migración `20261217000001_calendario_proveedor.sql`, Track B) son `block_dates` y `unblock_dates`, más `block_weekly` (cerrado cada lunes) y `calendario_proveedor` (la agenda); se llaman desde `src/features/provider/calendar/api.ts`. `block_dates` todavía no recibe el origen: siempre es manual hasta que exista la sincronización (RF-065, RF-066). Desde `20261217000002_anticipacion.sql`, una fecha más allá de la anticipación del negocio no se puede apartar (`ORINV`), `service_calendar` la devuelve como `sin_abrir` y `check_availability` como `unavailable`. Del bloque A6 (migración `20261229000001_resenas_y_reputacion.sql`, Track A) son `publicar_resena`, `mis_resenas`, `resenas_negocio`, `resenas_recibidas`, `mi_reputacion`, `reportar_resena` y `reportar_calificacion`; se llaman desde `src/features/reviews/api.ts`, y `reserva_proveedor` trae además la reputación del cliente. `refund_booking` llega con A3. Sus errores usan códigos propios: `ORTKN` (date_taken), `ORNFD` (not_found), `ORFBD` (forbidden), `ORINV` (invalid) y `ORNAL` (not_allowed).

| Función | Dueño | Quién la llama | Recibe | Devuelve |
|---|---|---|---|---|
| `checkAvailability` | A | Cualquiera | proveedor, fecha, turno opcional | libre, parcial u ocupado, por servicio y turno |
| `createBooking` | A | Usuario | servicio, fechas, turno, invitados, notas, evento opcional, extras, forma de pago, días seguidos (`days`) | evento, una reserva por fecha (o una sola si son días seguidos), total y anticipo |
| `confirmBooking` | A | Servidor | reservas, referencia del pago | reservas con anticipo pagado |
| `cancelBooking` | A | Usuario, proveedor o Soporte | reserva, motivo | quién canceló, reembolso y si hay multa |
| `rescheduleBooking` | A | Usuario | reserva, fecha y turno nuevos | solicitud pendiente |
| `answerReschedule` | A | Proveedor | solicitud, aceptar o rechazar | reserva |
| `refundBooking` | A | Servidor o Finanzas (Soporte lo solicita, RF-089) | reserva, monto, motivo | reembolso |
| `blockDates` | B | Proveedor (manual) o servidor (calendarios) | proveedor, fechas, origen, turno | bloqueadas y en conflicto |
| `unblockDates` | B | Proveedor o servidor | bloqueo | — |
| `notify` | B | Servidor | persona, tipo, datos | aviso |
| `getProviderPublic` | B | Cualquiera | proveedor | datos públicos, **sin contacto** |

Además, `providers.payment_account_id`: lo llena Track B y lo usa Track A para cobrar dividido. La app no puede leerlo directo (ver `docs/permisos.md`).

## Reglas que las funciones reales deben cumplir

- Crear reservas de varias fechas es **todo o nada**: si un día está ocupado, no se aparta ninguno.
- **Días seguidos (RF-126, migración `20261222000001_varios_dias.sql`):** con `days` > 1 y una sola fecha se crea **una sola reserva** (`bookings.days`) cuyo horario va del inicio del turno el primer día al final del turno el último, noches incluidas. El servicio fija el máximo (`services.multi_day_max`) y el descuento (`multi_day_discount_pct` desde `multi_day_discount_from`, guardado en `policy_snapshot`). El total es la suma de cada día menos el descuento, con un anticipo. `reschedule_booking` recibe el nuevo primer día y mueve todos; `cancel_booking` cancela todo. `opciones_renta` cotiza (sin sesión) cuántos días siguen libres desde un primer día y cuánto cuesta cada opción; `fijar_varios_dias` lo configura el dueño del servicio. `Booking.days` dice cuántos días son.
- **Por horas (RF-067, migración `20261231000001_por_horas.sql`):** un servicio que cobra por hora puede apartarse por horas: el dueño fija con `fijar_por_horas(p_servicio, p_desde, p_hasta, p_entre, p_maximo, p_cada)` desde y hasta qué hora se puede empezar, cada cuánto se ofrece una hora de inicio (`p_cada`: de 5 a 720 minutos; 30 si no elige), el tiempo libre después de cada evento (de 0 a 720 minutos; 60 si no elige) y cuántos eventos acepta al día (`p_maximo`, de 1 a 50; vacío = sin límite); las horas que se rentan son `services.duration_min`. Con `p_desde` vacío vuelve a sus horarios fijos. Ese día `service_calendar` devuelve una sola fila "Por horas" con `shift_id` vacío, y `horas_inicio(p_service, p_day)` (sin sesión) da las horas de inicio con su hora de fin y si están libres. `create_booking` y `reschedule_booking` reciben `p_start` (HH:MM) en lugar del turno: la reserva guarda `shift_id` vacío y su `during` es el evento; lo que ocupa en la agenda suma el tiempo libre; el máximo al día se cuenta con sus espacios bloqueados. Por horas se aparta un solo día, sin paquete; el Armador todavía no los aparta (pide hacerlo desde la ficha). El precio es la tarifa por hora por las horas que se rentan. La solicitud de cambio guarda `start` en `before` y `after`. **Calendario del proveedor (migración `20270102000001_agenda_por_horas.sql`):** `agenda_por_horas(p_provider, p_from, p_to, p_service)` da, para el dueño, las reglas de cada servicio por hora, a qué horas todavía puede empezar un evento cada día (`ventanas`, las mismas que ve el cliente), los turnos libres de sus otros servicios y los minutos que cada reserva deja apartados al terminar; es `null` si en esas fechas nada se vende por hora, y la pantalla sigue por turnos.
- **Paquetes (RF-063, migración `20261226000001_paquetes.sql`):** `packageServiceIds` (`p_package`) suma otros servicios del mismo negocio, con el descuento de `service_combos`. Es **una sola reserva** con un total, un anticipo y un saldo; ocupa un horario en `resource_slots` por cada servicio y se cancela o cambia de fecha completa. Solo con una fecha (o una renta de días seguidos). La versión simulada no lo calcula.
- **Cargos extra (RF-063, migración `20261227000001_cargos_extra.sql`):** `addons` (`p_addons`, `[{ id, cantidad, precio? }]`) agrega extras con precio fijo del servicio. Se suman al total después de los descuentos. Si se manda `precio` y ya cambió, responde `not_allowed` en vez de cobrar otro. Solo con una fecha (o una renta de días seguidos). La versión simulada no lo calcula.
- Si el proveedor exige anticipo, la reserva nace `esperando_pago` (15 minutos con tarjeta, 24 h con OXXO o SPEI). Si no, nace `confirmada` con 24 h para pagar.
- Las 24 h del proveedor para cancelar empiezan al confirmarse la reserva (con anticipo exigido, al recibir el pago).
- Reprogramar no cambia el estado de la reserva.
- Los errores usan los códigos de `ContractErrorCode`.
- Quién llama sale de la sesión, nunca de un parámetro.
- **Zona horaria del lugar, nunca la de quien mira ni UTC.** Cada evento tiene la zona de donde se celebra (`events.time_zone`) y todas sus reservas se muestran y calculan en ella (`Booking.timeZone`), aunque el proveedor venga de otra ciudad. Al crear el evento, `createBooking` toma `eventTimeZone` o, si no llega, la zona del proveedor (lo correcto al apartar un salón). La disponibilidad del proveedor (`checkAvailability`, `blockDates`) se calcula en su propia zona (`providers.time_zone`): el 14/02 de un salón en Cancún empieza a las 00:00 de Cancún.

## Cómo usar la versión simulada

```ts
import { createMockContracts, createMockStore } from '@/shared/contracts'

const store = createMockStore()
const user = createMockContracts(store, 'user')
const server = createMockContracts(store, 'server') // comparten los datos
```

Proveedores de ejemplo: `salon-demo` (exige anticipo) y `banquetes-demo` (permite apartar sin pagar). No coinciden con los de `supabase/seed.sql`.

La versión simulada es más sencilla que la real: no revisa de quién es cada reserva y no hace expirar las reservas sin pago.

## Por resolver en su bloque

- **Pago de varias fechas sueltas (A3):** `payments` tiene una referencia de pasarela única por fila; un solo cobro para varias reservas necesitará agrupar los pagos. Una renta de días seguidos (RF-126) es una sola reserva, así que lleva un solo cobro de anticipo y uno de saldo.
- **Calendario mensual (A1):** `checkAvailability` es por día; conviene agregar una consulta por mes.
- **Reembolso completo:** dentro de los 7 días siguientes al pago y siempre antes de que empiece el evento. Los textos y las fechas límite salen de `src/features/bookings/plazos.ts`; ninguna pantalla los escribe por su cuenta.
- **Reembolso después de 7 días:** `refundAmount` es `null` hasta definir la política de cancelación (regla X01).
