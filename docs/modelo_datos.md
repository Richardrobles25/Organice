# ORGANICE · Modelo de datos (cimiento 1.3)

**Estado: aprobado por Nicolás y Ricardo (PR #3).** Las migraciones están en `supabase/migrations/` y ya están aplicadas en el proyecto de Supabase en la nube (OrganiceBD).

76 tablas que cubren los 124 requisitos, más 2 propuestas del 02/12/2026 (`permit_requirements` y `provider_permits`, decisión 7) y 3 del 04/12/2026 para el equipo interno (`role_permissions`, `staff_members` y `staff_invitations`, decisión 8). Dueño **A** = Track A, **B** = Track B, **Compartida** = cambios solo con PR de ambos.

## Decisiones

Tomadas por Nicolás y aprobadas por Ricardo (26/11/2026):

1. **Varios eventos a la misma hora:** sí, con "recursos". Cada recurso es un lugar o equipo que se ocupa (un salón tiene 1; un catering con 2 equipos, 2).
2. **Apartar sin pagar:** lo decide cada proveedor (`providers.requires_deposit_to_book`, por defecto exige anticipo). Sin pago, la fecha se bloquea 24 h; mientras se paga, 15 minutos. El contacto del proveedor no se comparte nunca.
3. **Reprogramación:** no es un estado. La reserva conserva su estado de pago y el cambio se guarda en `booking_changes`.
4. **Facturas:** `invoices` es solo para lo que factura ORGANICE; el servicio lo factura el proveedor (RF-036 corregido; confirmar con el contador).
5. **`resource_slots`:** tabla compartida.

6. **Estado `esperando_pago`:** con proveedores que exigen anticipo, dura 15 minutos con tarjeta o hasta 24 h con OXXO o SPEI, y pasa a `anticipo_pagado` o a `expirada`. La ventana de 24 h del proveedor empieza al recibir el pago.

7. **Alta del proveedor en dos niveles** (propuesta de Ricardo del 02/12/2026, programada en las migraciones 20261203000004 y 20261203000005; falta confirmarla con Nicolás): el negocio (`providers`) es la marca y lleva solo documentos de identidad y fiscales según su tipo de persona (`person_type`); los permisos van por categoría de servicio en `permit_requirements` (editable por administración) y `provider_permits` (lo que sube cada proveedor, por negocio o por lugar, `services.place`). Un servicio con permisos obligatorios se publica solo cuando están aprobados.

8. **Roles del equipo interno** (decisión de Ricardo y Nicolás del 04/12/2026; programadas en la pieza 1.11, migración `20261204000001_equipo_interno.sql`): el rol `admin` de `user_roles` se reemplaza por `dueno`, `soporte` y `finanzas`. Cada rol tiene permisos en `role_permissions`, que es lo que revisan las funciones. Las cuentas del equipo van aparte de las personales y llegan solo por invitación (`staff_invitations`); `staff_members` guarda si están activas o suspendidas.

Siguen por definir en las reglas de negocio (el modelo ya deja el espacio): política de cancelación, monto de la multa, proveedores fundadores y pasarela.

## Vista general

```mermaid
erDiagram
  profiles ||--o{ events : organiza
  profiles ||--o{ providers : "es dueño de"
  providers ||--o{ services : ofrece
  providers ||--o{ resources : tiene
  events ||--o{ bookings : agrupa
  services ||--o{ bookings : "se reserva en"
  resources ||--o{ resource_slots : ocupa
  bookings ||--o| resource_slots : bloquea
  bookings ||--o{ payments : "se paga con"
  bookings ||--o| reviews : "reseña del usuario"
  bookings ||--o| client_reviews : "calificación al cliente"
  events ||--o{ invitations : tiene
  invitations ||--o{ guests : invita
```

## Cómo se impide la doble reserva

Reservas, apartados temporales y bloqueos viven en una sola tabla, `resource_slots`, con una restricción de exclusión:

```sql
create extension if not exists btree_gist;

alter table resource_slots
  add constraint resource_slots_sin_traslape
  exclude using gist (resource_id with =, during with &&);
```

La base de datos rechaza dos rangos que se crucen en el mismo recurso, aunque dos personas reserven en el mismo segundo.

- `create_booking` crea la reserva y su rango en una sola transacción. Si el rango choca, no se crea nada.
- Un turno de "día completo" choca solo con los turnos de medio día, porque se comparan horas y no nombres.
- Al cancelar o expirar una reserva se borra su rango y la fecha se libera.
- Un apartado temporal (mientras se paga) tiene `expires_at`; los vencidos se limpian antes de intentar reservar y con una tarea programada.
- Si un evento de Google Calendar choca con una reserva, no la pisa: se marca el conflicto y se avisa al proveedor.

## Cuentas y privacidad

La contraseña, el login social, la verificación de email, el 2FA y las sesiones viven en `auth.users` de Supabase Auth; no se crean tablas propias para eso.

```mermaid
erDiagram
  profiles
  profiles ||--o{ user_roles : ""
  profiles ||--o{ consents : ""
  profiles ||--o{ privacy_requests : ""
  profiles ||--o{ user_sanctions : ""
  profiles ||--o| staff_members : ""
  user_roles }o--o{ role_permissions : ""
  profiles ||--o{ staff_invitations : invita
```

| Tabla | Dueño | Para qué | Columnas principales | RF |
|---|---|---|---|---|
| `profiles` | Compartida | Datos de la persona. Al eliminar la cuenta se anonimiza, no se borra. | id = auth.users.id<br>full_name, last_name, phone, phone_verified_at<br>avatar_url, birth_date, favorite_event_type<br>status (activa, suspendida, bloqueada, eliminada) | 1-4, 6-12, 82, 83 |
| `user_roles` | Compartida | Roles (usuario, proveedor; del equipo: dueno, soporte, finanzas. `admin` se retira en la 1.11). Aparte de `profiles` para que nadie se lo cambie solo. | profile_id, role | 8, 82, 122 |
| `role_permissions` | Compartida | Permisos de cada rol del equipo (por ejemplo `ver_dinero`, `reembolsar`, `aprobar_negocios`, `leer_disputas`, `gestionar_equipo`). Solo se cambia por migración. | role, permission, escritura | 122 |
| `staff_members` | Compartida | Quién es del equipo y en qué estado. | profile_id, status (activo, suspendido), read_only, invited_by, joined_at, suspended_at, suspended_reason | 122, 123 |
| `staff_invitations` | Compartida | Invitaciones al equipo; el enlace lo manda Supabase Auth y vence en 24 horas. | email, full_name, roles, read_only, invited_by, expires_at, accepted_at, accepted_by, revoked_at | 123 |
| `consents` | Compartida | Aceptación de términos y aviso de privacidad. | profile_id, document, version, accepted_at, ip | 1, 109 |
| `privacy_requests` | B | Solicitudes ARCO y portabilidad. | profile_id, type, status, resolved_at | 12, 109 |
| `user_sanctions` | B | Suspensiones, bloqueos y advertencias. | profile_id, type, reason, ends_at, admin_id | 84, 120, 121 |
| `private.login_attempts` | Compartida | Intentos fallidos de inicio de sesión por correo; bloqueo de 15 minutos tras 5 seguidos. Solo la usa el servidor. | email, failures, locked_until | 6 |

## Proveedores y catálogo

El contacto va en una tabla aparte: la seguridad por fila (RLS) protege filas, no columnas, y así el teléfono solo lo leen su dueño y el equipo que aprueba negocios.

```mermaid
erDiagram
  profiles ||--o{ providers : ""
  providers ||--o{ provider_contacts : ""
  providers ||--o{ provider_documents : ""
  providers ||--o{ face_checks : ""
  categories ||--o{ permit_requirements : ""
  providers ||--o{ provider_permits : ""
  permit_requirements ||--o{ provider_permits : ""
  providers ||--o{ provider_billing : ""
  providers ||--o{ provider_contracts : ""
  categories ||--o{ categories : ""
  providers ||--o{ provider_categories : ""
  categories ||--o{ provider_categories : ""
  providers ||--o{ services : ""
  categories ||--o{ services : ""
  services ||--o{ service_addons : ""
  categories ||--o{ amenities : ""
  services ||--o{ service_amenities : ""
  amenities ||--o{ service_amenities : ""
  services ||--o{ prices : ""
  shifts ||--o{ prices : ""
  providers ||--o{ media : ""
  services ||--o{ media : ""
  providers ||--o{ floor_plans : ""
  profiles ||--o{ floor_plans : ""
```

| Tabla | Dueño | Para qué | Columnas principales | RF |
|---|---|---|---|---|
| `providers` | B | Negocio. Parte pública. | owner_id, name, slug, description, history, founded_year<br>colonia, lat, lng, coverage_km, business_hours<br>time_zone (zona de México, por defecto Tepic)<br>history y founded_year ("Sobre tu negocio" del perfil); business_hours queda sin uso en el perfil (los horarios son de cada servicio)<br>person_type (fisica, moral) · state, municipality · submitted_at<br>status (pendiente, aprobado, rechazado, falta_info, suspendido)<br>verified_at, premium_badge (sin uso: no hay Premium por ahora), is_founder<br>commission_rate (comisión propia que fija administración; vacía = la general; el dueño no la lee directo)<br>review_note (nota de administración al pedir correcciones o rechazar)<br>deposit_pct (20 a 50), requires_deposit_to_book, cancellation_policy<br>payment_account_id, payout_frequency<br>rating_avg, cancel_rate, closing_rate (las dos últimas solo internas) | 20, 56, 57, 59, 74, 79, 85, 86, 105, 106 |
| `provider_contacts` | B | Teléfono, WhatsApp, email y redes (social: instagram, facebook, tiktok). Solo lo ven su dueño y el equipo interno; el cliente, nunca. | provider_id, phone, whatsapp, email, social | 20, 59, 71 |
| `provider_documents` | B | Documentos del **negocio** (nivel 1): identidad y datos fiscales. Uno por tipo. | provider_id, type (identificacion, video_rostro, comprobante_domicilio, constancia_fiscal; persona moral: acta_constitutiva, poder_representante), file_path, file_name, size_bytes, status, reviewed_by | 56, 57, 85, 86 |
| `face_checks` | B | Cada intento de grabar el video del rostro: código de un solo uso, movimientos pedidos y si terminó. El video vive en la cubeta `identidad` y se borra al aprobar. Migración `20261216000002`. | provider_id, profile_id, token_hash (nunca el código tal cual), moves, consent_version, expires_at, opened_at, completed_at, file_path, file_deleted_at | 57, 85 |
| `document_scans` | B | Cada código QR para escanear con el teléfono un documento del negocio o un permiso de un servicio: de un solo uso y 20 minutos. El archivo queda en la cubeta `privado`, registrado igual que uno subido a mano. Migración `20261217000005`. | provider_id, profile_id, token_hash (nunca el código tal cual), type o service_id y requirement_id, expires_at, opened_at, completed_at, file_path | 56, 62 |
| `permit_requirements` | B | Lista editable de permisos por categoría (nivel 2). | category_id, code, name, issuer, required, question_key y question (la pregunta de sí o no que lo activa, o vacías), per_location (uno por lugar), state, municipality (vacíos = todo el país), position, active | 57, 62, 85 |
| `provider_permits` | B | Permiso que sube un proveedor y su revisión. Sirve para todos sus servicios de esa categoría (o de ese lugar). | provider_id, requirement_id, place (vacío si no va por lugar), file_path, file_name, size_bytes, folio, holder (a nombre de quién está), expires_on (vacío con holder = no vence), status (en_revision, aprobado, correcciones), notes, reviewed_by, reviewed_at | 57, 62, 85 |
| `provider_billing` | B | RFC y CLABE cifrados a nivel de campo. | provider_id, rfc_enc, clabe_enc, bank, holder, verified_at | 56, 74 |
| `provider_contracts` | B | Contrato firmado, versión e IP. | provider_id, version, signed_at, ip, pdf_path, expires_at | 58 |
| `categories` | B | Las 7 categorías y subcategorías. | parent_id, name, slug, icon, color | 14, 96, 98 |
| `provider_categories` | B | Categorías que atiende cada proveedor: se eligen en el registro y se actualizan con las de sus servicios publicados. | provider_id, category_id | 14, 59 |
| `services` | B | Paquete o servicio que se reserva. | provider_id, category_id, name, description<br>capacity_min, capacity_max, duration_min<br>attributes (menú, etc.), included_items, search_vector, active<br>kind (principal, extra), deposit_pct, requires_deposit<br>balance_due_days (regla P05: días antes del evento en que vence el saldo, 1 a 30; vacío = 3)<br>permit_answers (respuestas de sí o no, por ejemplo alcohol), publish_requested (pidió publicar; `active` se enciende cuando los permisos obligatorios están aprobados)<br>place (texto del lugar: llave de los permisos por lugar; sale de la dirección)<br>address_street, address_number, address_interior, address_colonia, address_postal_code (5 números), address_municipality, address_state (calle y número solo los ve el dueño) | 15, 16, 20, 62, 94, 116<br>multi_day_max, multi_day_discount_pct, multi_day_discount_from (RF-126: días seguidos y su descuento)<br>hourly_start_from, hourly_start_until, hourly_buffer_min, hourly_max_per_day, hourly_step_min (RF-067: por horas; vacío = horarios fijos) |
| `service_combos` | B | Paquete: dos servicios del mismo negocio que, apartados juntos en un evento, tienen descuento sobre la suma. El par se guarda una vez (service_a < service_b) y se ve desde los dos. | provider_id, service_a, service_b, discount_pct (1 a 30) | 63 |
| `service_addons` | B | Cargos extra con precio fijo. Se escribe solo con `fijar_extras`. | service_id, name, price, max_quantity (cuántos por reserva) | 62, 63 |
| `amenities` | B | Aire acondicionado, alberca, cocina, sonido… | name, category_id | 16, 25 |
| `service_amenities` | B | Qué incluye cada servicio. | service_id, amenity_id | 16 |
| `prices` | B | Precio normal (sin fechas ni días) y excepciones por fechas o días de la semana; también turno. Precio de una fecha: `precio_de_fecha(servicio, fecha)` (gana la más específica: con fechas antes que sin fechas, el rango más corto, con días antes que sin días, la más cara). | service_id, unit (fijo, persona, hora, dia), amount<br>season_name, season_start, season_end, season_yearly (las fechas se repiten cada año; el rango puede cruzar el fin de año)<br>weekdays (0 = domingo), shift_id<br>Un solo precio normal por servicio | 63, 67 |
| `media` | B | Fotos, videos y tour 360. Del negocio solo el logo y la portada (section `logo`, `portada`); el resto son fotos de cada servicio (service_id): hasta 20, y `section` es su sección (`Cocina`, `Pista de baile`…; vacía = "Más fotos"). | provider_id, service_id, type, url, section, position, is_main, moderation_status, moderation_note (motivo si no se aprueba) | 20, 22, 23, 60, 61, 94, 114, 115 |
| `floor_plans` | B | Acomodo de mesas de un salón. | provider_id, owner_id, layout (json), capacity | 24 |

## Calendario y disponibilidad

Aquí está la protección contra la doble reserva (ver sección siguiente).

```mermaid
erDiagram
  providers ||--o{ resources : ""
  services ||--o{ service_resources : ""
  resources ||--o{ service_resources : ""
  providers ||--o{ shifts : ""
  providers ||--o{ calendar_blocks : ""
  providers ||--o{ provider_open_dates : ""
  providers ||--o{ yearly_closures : ""
  providers ||--o{ own_events : ""
  providers ||--o{ agenda_items : ""
  services ||--o{ date_waits : ""
  profiles ||--o{ date_waits : ""
  calendar_blocks ||--o{ resource_slots : ""
  calendar_blocks ||--o{ availability : ""
  resources ||--o{ availability : ""
  shifts ||--o{ availability : ""
  resources ||--o{ resource_slots : ""
  bookings ||--o{ resource_slots : ""
  providers ||--o{ calendar_connections : ""
  calendar_connections ||--o{ external_events : ""
  providers ||--o| calendar_feeds : ""
  providers ||--o{ external_calendars : ""
  external_calendars ||--o{ external_busy : ""
  external_calendars ||--o{ resource_slots : ""
```

| Tabla | Dueño | Para qué | Columnas principales | RF |
|---|---|---|---|---|
| `resources` | B | Lo que se puede ocupar: un salón, un jardín, un equipo de catering. Si un proveedor puede atender 2 eventos a la vez, tiene 2 recursos. | provider_id, name, active | 64, 68 |
| `service_resources` | B | Qué recursos sirven para cada servicio. | service_id, resource_id | 62, 64 |
| `shifts` | B | Turnos que define cada proveedor, para todo su negocio. `name` es Mañana, Tarde, Noche, Día completo u otro que él escribe; si `end_time` no es mayor que `start_time`, termina al día siguiente. Al aprobarse el negocio nace con dos: Mañana (10:00-15:00) y Noche (18:00-01:00). | provider_id, name, start_time, end_time | 21, 67 |
| `availability` | B | Bloqueos recurrentes y cierres (p. ej. cerrado los lunes). | resource_id, weekday, shift_id, from_date, to_date, block_id | 64 |
| `resource_slots` | Compartida | Cada rango de tiempo ocupado. Solo se escribe por funciones (RPC). | resource_id, during (tstzrange)<br>kind (reserva, apartado_temporal, bloqueo, externo)<br>booking_id, block_id, own_event_id, external_id, expires_at | 13, 21, 31, 32, 64, 68, 70 |
| `calendar_blocks` | B | Lo que el proveedor bloquea: una fila por fecha o por día de la semana. Lo guardado junto comparte `group_id`. El motivo es privado; se usa solo con funciones (RPC). | provider_id, group_id, service_id, kind (cerrado, vendido_fuera), reason, day, weekday, from_date, to_date, shift_id, yearly | 64 |
| `provider_open_dates` | B | Fechas sueltas que el proveedor abre más allá de `providers.booking_window_months` (meses de anticipación, 12 de inicio). Se usa solo con funciones (RPC). | provider_id, day | 64 |
| `date_waits` | B | Clientes que esperan una fecha que el proveedor no abre ("Avísame cuando abra"). Se borra al avisar o cuando la fecha pasa. | user_id, service_id, day | 64 |
| `yearly_closures` | B | Días que un negocio no trabaja cada año: un festivo (`holiday`) o uno propio (`month`, `day`). Crea `calendar_blocks` con `yearly` para los próximos 5 años; una tarea diaria agrega los que siguen. | provider_id, holiday, name, month, day, to_year (vacío = siempre), filled_until | 64 |
| `own_events` | B | Evento que el proveedor vendió fuera de ORGANICE, con los datos de su cliente. Ocupa **un** espacio del servicio en `resource_slots` (`own_event_id`), no todo el negocio. | provider_id, service_id, resource_id, day, during, shift_id, all_day, title, client_name, client_phone, place, guest_count, price, notes | 64 |
| `agenda_items` | B | Cita (con hora) o pendiente (se marca hecho) del proveedor. **No** ocupa horario ni espacio. | provider_id, kind, title, day, start_time, end_time, client_name, client_phone, place, notes, done_at | 64 |
| `calendar_feeds` | B | El enlace secreto para ver la agenda de ORGANICE en otro calendario. Se cambia cuando el proveedor quiera; se usa solo con funciones. | provider_id, token, last_read_at | 66 |
| `external_calendars` | B | Calendarios de fuera (iCal) que cierran horas aquí. La dirección es privada: ni a su dueño se le devuelve. | provider_id, service_id (vacío = todos), name, url, close_free_days, last_sync_at, last_error, failures | 66 |
| `external_busy` | B | Horas o días ocupados en esos calendarios, sin títulos ni invitados. De aquí salen los `resource_slots` de tipo `externo`; una reserva siempre gana. | calendar_id, during o day, free | 66 |
| `calendar_connections` | B | (Sin usar todavía) Conexión directa con Google Calendar; lo de iCal está en `external_calendars`. Los tokens van cifrados. | provider_id, type, tokens_enc, ical_url, sync_minutes, last_sync_at | 65 |
| `external_events` | B | Eventos importados; si chocan con una reserva se marcan y se avisa. | connection_id, external_id, during, conflict | 65, 66 |

## Eventos y reservas

Toda reserva pertenece a un evento. Los montos se copian a la reserva al crearla, para que un cambio de precio no altere reservas viejas.

```mermaid
erDiagram
  profiles ||--o{ events : ""
  events ||--o{ event_items : ""
  services ||--o{ event_items : ""
  bookings ||--o{ event_items : ""
  event_templates
  events ||--o{ event_tasks : ""
  events ||--o{ bookings : ""
  profiles ||--o{ bookings : ""
  providers ||--o{ bookings : ""
  services ||--o{ bookings : ""
  resources ||--o{ bookings : ""
  coupons ||--o{ bookings : ""
  bookings ||--o{ booking_package_items : ""
  services ||--o{ booking_package_items : ""
  bookings ||--o{ booking_addons : ""
  service_addons ||--o{ booking_addons : ""
  bookings ||--o{ booking_changes : ""
  profiles ||--o{ booking_changes : ""
  profiles ||--o{ quote_requests : ""
  providers ||--o{ quote_requests : ""
  events ||--o{ quote_requests : ""
  quote_requests ||--o{ quotes : ""
  bookings ||--o{ quotes : ""
  profiles ||--o{ visits : ""
  providers ||--o{ visits : ""
  providers ||--o{ visit_hours : ""
  providers ||--o{ visit_days : ""
  services ||--o{ visits : ""
  profiles ||--o{ visit_questions : ""
  categories ||--o{ visit_questions : ""
  providers ||--o{ visit_questions : ""
```

| Tabla | Dueño | Para qué | Columnas principales | RF |
|---|---|---|---|---|
| `events` | A | La fiesta. | user_id, type, name, date, guest_count, budget<br>time_zone (la del lugar de la fiesta; todas sus reservas la usan)<br>status (borrador, activo, pasado, cancelado), wizard_step<br>day_part (día, tarde o noche: el momento elegido en el Armador)<br>task_reminders (avisos del checklist, prendidos de inicio) | 27, 28, 29, 30, 47, 55 |
| `event_items` | A | Lo elegido en el Armador, aún sin reservar o ya reservado. | event_id, service_id, booking_id, estimated_price<br>shift_id (turno elegido para apartarlo) | 27, 29, 30 |
| `event_templates` | A | Checklist por tipo de evento. | event_type, items (con esencial u opcional) | 28 |
| `event_tasks` | A | Checklist de cada evento. | event_id, title, essential, done_at, remind_at<br>category (la que la palomea sola al apartar), due_date (fecha límite)<br>source (plantilla o propia), done_by (persona o reserva) | 28, 47 |
| `bookings` | A | Reserva de un servicio. | event_id, user_id, provider_id, service_id, resource_id, during<br>guest_count, notes<br>status (confirmada, anticipo_pagado, pagada, completada, esperando_pago, expirada, cancelada)<br>total, deposit_amount, user_fee, commission_rate, commission_amount, discount<br>confirmed_at, deposit_due_at, provider_free_cancel_until<br>folio, shift_id (vacío si es por horas, RF-067), deposit_paid_at (bloque A2)<br>balance_due_at (regla P05: hasta cuándo se paga el saldo; se congela al apartar; si ya pasó, deposit_amount = total y vence con el anticipo)<br>cancelled_at, cancelled_by, cancel_reason, policy_snapshot | 31, 32, 37, 38, 46, 68-72, 87, 121<br>days (RF-126: días seguidos; `during` va del primero al último) |
| `booking_package_items` | A | Los otros servicios de un paquete en una reserva (el principal es `bookings.service_id`). Se escribe solo con `create_booking`. | booking_id, service_id, discount_pct, days_discount_pct (como estaban al apartar) | 63 |
| `booking_addons` | A | Extras contratados, como estaban al apartar. Se escribe solo con `create_booking`. | booking_id, name, quantity, price, addon_id (null si el proveedor ya lo quitó) | 31, 62 |
| `booking_changes` | A | Solicitudes de cambio, aprobación e historial. | booking_id, requested_by, before, after, status, fee | 38, 72 |
| `quote_requests` | A | Solicitud de cotización. | user_id, provider_id, event_id, date, guest_count, requirements, budget | 42 |
| `quotes` | A | Propuesta del proveedor con vigencia. | request_id, amount, detail, valid_until, status, booking_id | 42 |
| `visits` | A | Visitas al salón: se agendan, cambian y cancelan solo con funciones; dos confirmadas del mismo negocio no se enciman. | user_id, provider_id, service_id, scheduled_at, ends_at, people, status, cancelled_by | 40 |
| `visit_hours` | B | Horario de siempre en que el proveedor recibe visitas (la duración va en `providers.visit_minutes`). | provider_id, weekday, start_time, end_time | 40 |
| `visit_days` | B | Días sueltos con otro horario de visitas; sin horas, ese día no hay visitas. Mandan sobre el horario de siempre. | provider_id, day, start_time, end_time | 40 |
| `visit_questions` | A | "Qué preguntar": plantillas y preguntas propias marcadas. | user_id (vacío = plantilla), category_id, provider_id, question, asked | 41 |

## Pagos y dinero

Nunca se guardan datos de tarjetas: solo las referencias que devuelve la pasarela. ORGANICE no retiene dinero.

```mermaid
erDiagram
  bookings ||--o{ payments : ""
  payments ||--o{ payment_attempts : ""
  payments ||--o{ refunds : ""
  profiles ||--o{ refunds : ""
  gateway_events
  profiles ||--o{ billing_profiles : ""
  profiles ||--o{ invoices : ""
  payments ||--o{ invoices : ""
  providers ||--o{ payouts : ""
  providers ||--o{ claims : ""
  payouts ||--o{ claims : ""
  providers ||--o{ provider_penalties : ""
  bookings ||--o{ provider_penalties : ""
  payouts ||--o{ provider_penalties : ""
  providers ||--o{ subscriptions : ""
  subscriptions ||--o{ subscription_charges : ""
  bookings ||--o{ disputes : ""
  profiles ||--o{ disputes : ""
  refunds ||--o{ disputes : ""
  disputes ||--o{ dispute_evidence : ""
  profiles ||--o{ dispute_evidence : ""
```

| Tabla | Dueño | Para qué | Columnas principales | RF |
|---|---|---|---|---|
| `payments` | A | Cada cobro, con su división. | booking_id, kind (anticipo, saldo, total), method (tarjeta, oxxo, spei), msi<br>amount, platform_fee, gateway_fee, provider_amount<br>gateway, gateway_ref, status, due_at, paid_at, release_at | 31, 33-35, 73, 75, 90, 91, 105, 106 |
| `payment_attempts` | A | Reintentos y errores. | payment_id, attempt, status, error, created_at | 107 |
| `refunds` | A | Reembolsos totales o parciales. | payment_id, amount, reason, requested_by, status, gateway_ref | 37, 70, 89, 121 |
| `gateway_events` | A | Webhooks recibidos, para no procesar dos veces. | gateway, event_id (único), payload, processed_at | 105, 106 |
| `billing_profiles` | A | Datos fiscales del usuario (RFC cifrado). | user_id, rfc_enc, legal_name, cfdi_use, tax_regime, zip | 36, 71 |
| `invoices` | B | CFDI emitidos, XML y PDF. | concept (comision, tarifa_servicio, premium), receiver_id, payment_id, cfdi_uuid, xml_path, pdf_path | 36, 92, 119 |
| `payouts` | B | Depósitos al proveedor según la pasarela. | provider_id, amount, scheduled_for, paid_at, gateway_ref, status | 73, 75, 91 |
| `claims` | B | Reclamaciones de pagos no recibidos. Una sin resolver por reserva; se crean solo con `crear_reclamacion`. | folio, provider_id, booking_id, payout_id, description, expected_amount, received_amount, status, due_at, response, responded_at, handled_by | 76 |
| `provider_penalties` | B | Multa por cancelar después de 24 h. | provider_id, booking_id, amount, status, applied_to_payout_id | 121 |
| `subscriptions` | B | Plan gratuito o Premium. | provider_id, plan, status, current_period_end, next_plan | 60, 79-81, 92 |
| `subscription_charges` | B | Cobros mensuales y sus 3 intentos. | subscription_id, amount, attempt, status, gateway_ref | 81, 92 |
| `disputes` | B | Disputa entre usuario y proveedor. | booking_id, opened_by, description, status, resolution, refund_id | 87, 88 |
| `dispute_evidence` | B | Fotos, documentos y mensajes de prueba. | dispute_id, uploaded_by, file_path, note | 88 |

## Chat, reseñas y favoritos

Las reseñas de ambos lados tienen `published_at` vacío hasta que las dos partes califican o pasan 14 días. `providers.rating_avg` lo calcula la base (disparador `reviews_promedio`) con las publicadas; nadie lo escribe a mano. Todo se escribe con funciones: `publicar_resena`, `calificar_cliente`, `responder_resena`, `reportar_resena` y `reportar_calificacion` (migración `20261229000001`).

```mermaid
erDiagram
  profiles ||--o{ conversations : ""
  providers ||--o{ conversations : ""
  events ||--o{ conversations : ""
  conversations ||--o{ messages : ""
  profiles ||--o{ messages : ""
  bookings ||--o{ reviews : ""
  bookings ||--o{ client_reviews : ""
  reviews ||--o{ review_reports : ""
  client_reviews ||--o{ review_reports : ""
  profiles ||--o{ review_reports : ""
  profiles ||--o{ favorites : ""
  providers ||--o{ favorites : ""
  profiles ||--o{ favorite_shares : ""
  profiles ||--o{ activity_events : ""
  providers ||--o{ activity_events : ""
```

| Tabla | Dueño | Para qué | Columnas principales | RF |
|---|---|---|---|---|
| `conversations` | A | Un hilo entre un usuario y un proveedor. | user_id, provider_id, event_id, last_message_at | 39, 42, 47 |
| `messages` | A | Mensajes. Se marcan si se ocultó un teléfono o correo. | conversation_id, sender_id, body, attachment_path, read_at, contact_filtered | 39, 42, 88 |
| `reviews` | A | Reseña del usuario al proveedor. | booking_id (único), rating, punctuality, quality, service, value<br>comment (20 a 500), photos (máx. 5), published_at<br>reply, replied_at | 20, 43, 44, 93 |
| `client_reviews` | B | Calificación del proveedor al cliente. Nunca pública. | booking_id (único), rating, payment_punctuality, respect, agreements, comment (máx. 300), published_at | 71, 120 |
| `review_reports` | A | Reportes de reseñas y calificaciones. | review_id o client_review_id, reporter_id (uno por persona), reason, note (máx. 300), status, action | 45, 93, 120 |
| `favorites` | A | Proveedores guardados. | user_id, provider_id | 19, 26 |
| `favorite_shares` | A | Enlace para compartir la lista. | user_id, token, expires_at | 26 |
| `activity_events` | A | Vistas y búsquedas, para sugerencias y estadísticas. | user_id (opcional), type, provider_id, query, source, created_at | 15, 19, 77, 78, 99, 100 |

## Invitaciones digitales

El invitado no tiene cuenta: entra con un enlace con token.

```mermaid
erDiagram
  providers ||--o{ invitation_templates : ""
  events ||--o{ invitations : ""
  invitation_templates ||--o{ invitations : ""
  invitations ||--o{ guests : ""
  guests ||--o{ invitation_sends : ""
```

| Tabla | Dueño | Para qué | Columnas principales | RF |
|---|---|---|---|---|
| `invitation_templates` | A | Plantillas gratuitas y premium. | creator_provider_id, event_type, style, design, price | 49, 54 |
| `invitations` | A | Invitación de un evento. | event_id, template_id, design (json), place, lat, lng, public_token, status, max_companions | 49-51, 55 |
| `guests` | A | Invitados y su confirmación. | invitation_id, name, phone, email, token<br>rsvp (pendiente, confirmado, declinado), companions, diet_notes, private_notes | 51-53, 55 |
| `invitation_sends` | A | Envíos y reenvíos. | guest_id, channel, status, sent_at | 51, 53, 55 |

## Notificaciones y administración

```mermaid
erDiagram
  profiles ||--o{ notifications : ""
  notifications ||--o{ notification_deliveries : ""
  profiles ||--o{ notification_preferences : ""
  profiles ||--o{ push_subscriptions : ""
  notification_templates
  categories ||--o{ coupons : ""
  providers ||--o{ coupons : ""
  coupons ||--o{ coupon_redemptions : ""
  bookings ||--o{ coupon_redemptions : ""
  profiles ||--o{ coupon_redemptions : ""
  providers ||--o{ banners : ""
  categories ||--o{ banners : ""
  profiles ||--o{ app_settings : ""
  profiles ||--o{ audit_logs : ""
  providers ||--o{ api_keys : ""
  providers ||--o{ webhooks : ""
  webhooks ||--o{ webhook_deliveries : ""
```

| Tabla | Dueño | Para qué | Columnas principales | RF |
|---|---|---|---|---|
| `notifications` | B | Aviso dentro de la app (lo crea `notify`). | user_id, category, type, data, read_at | 48, 101-104 |
| `notification_deliveries` | B | Cola y resultado por canal. | notification_id, channel (email, push, sms, whatsapp), status, attempts, opened_at | 101-104 |
| `notification_preferences` | B | Qué quiere recibir cada quien. | user_id, category, channel, enabled | 9, 48, 102 |
| `push_subscriptions` | B | Dispositivos para push. | user_id, token, platform | 102 |
| `notification_templates` | B | Plantillas de mensajes. | type, channel, subject, body, provider_status | 101, 104 |
| `coupons` | B | Cupones. | code, kind, value, starts_at, ends_at, max_uses, category_id, provider_id | 97 |
| `coupon_redemptions` | B | Uso de cupones. | coupon_id, booking_id, user_id | 97 |
| `banners` | B | Contenido de la página de inicio. | title, image_path, link, provider_id, category_id, starts_at, ends_at | 98 |
| `app_settings` | B | Comisiones, tarifa de servicio, precio Premium, multa y políticas. | key, value, updated_by | 80, 95, 121 |
| `audit_logs` | B | Quién hizo qué. Solo se agrega, no se edita. | actor_id, actor_roles, action, entity, entity_id, before, after, ip, created_at<br>actor_roles: roles del equipo que tenía al hacerlo (lo llena la base, 1.11) | 72, 84, 112, 121, 124 |
| `api_keys` | B | Llaves de la API pública (se guarda el hash). | provider_id, key_hash, scopes, revoked_at | 117 |
| `webhooks` | B | URLs que configura el proveedor. | provider_id, url, secret_enc, events | 118 |
| `webhook_deliveries` | B | Envíos y reintentos. | webhook_id, event, status, attempts | 118 |

## Requisitos sin tabla propia

| RF | Cómo se resuelve |
|---|---|
| RF-005 | `profiles.phone_verified_at`; el código SMS lo maneja Supabase Auth |
| RF-017 | Consulta sobre `services`, `reviews` y `bookings` |
| RF-018 | Usa `providers.lat/lng` |
| RF-025 | Solo interfaz (se apoya en `services`, `prices` y `shifts`). Próximamente, cuando el proveedor los pueda capturar: tipo de espacio, estacionamiento y hora límite de música; y cuando existan chat y reseñas: tiempo de respuesta y número de reseñas |
| RF-108 | Cifrado de Supabase y campos `*_enc` |
| RF-110 | Configuración de seguridad y límites, sin tablas |
| RF-111 | Respaldos de Supabase, sin tablas |
| RF-113 | Caché fuera de la base |
| RF-119 | Exportación desde `invoices` |

## Reglas generales para las migraciones

- Todas las tablas llevan `id uuid`, `created_at` y, si cambian, `updated_at`. Las tablas de unión usan llave compuesta.
- Dinero en `numeric(12,2)`, siempre en MXN. Fechas con zona horaria (`timestamptz`), mostradas en hora de Nayarit.
- RLS activado en la misma migración que crea la tabla. Sin políticas, nadie lee nada; las políticas se completan en el cimiento 1.4.
- Reservas, pagos y `resource_slots` no se escriben directo desde la app, solo con funciones RPC.
