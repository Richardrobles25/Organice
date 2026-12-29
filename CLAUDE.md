# CLAUDE.md — Contexto de ORGANICE

Este archivo es lo primero que debes leer al empezar cualquier sesión en este repositorio. Contiene el negocio, las decisiones técnicas ya tomadas y las reglas de trabajo. No las cuestiones ni las cambies sin que el equipo lo pida explícitamente.

## 1. Qué es ORGANICE

Marketplace que centraliza la organización de fiestas y eventos sociales (XV años, bodas, cumpleaños, bautizos) en Tepic, Nayarit, con la meta de operar a nivel nacional. Conecta organizadores con proveedores en 7 categorías: salones, catering, espectáculos, mobiliario, decoración, fotografía y pastelería. Su diferenciador es el "Armador de Fiesta Completa": el usuario arma toda la fiesta en un solo flujo, viendo solo lo disponible para su fecha. El Armador es opcional: cada servicio también se puede buscar y reservar por separado, y **toda reserva pertenece a un evento** (si se aparta un solo servicio, el sistema crea un evento con ese servicio y después se pueden agregar más).

Las invitaciones digitales (RF-049 a RF-055) son una herramienta propia de ORGANICE, no una categoría de proveedores.

**Se construye el producto completo**, no un MVP recortado: los 124 requisitos (`RF-001` a `RF-124`) de `Documentos/ORGANICE_Especificacion_Funcional.md`, agrupados en 5 módulos (Autenticación, Usuarios finales, Proveedores, Administración, Backend/Sistema).

**Equipo:** Ricardo y Nicolás, estudiantes de Ingeniería en Sistemas del Tecnológico de Tepic. Tiempo limitado por la escuela. Dirigen, revisan y prueban todo lo que Claude Code programa.

**Documento de referencia completo:** `Documentos/ORGANICE_Guia_de_desarrollo.md`. Contiene el roadmap por fases, el detalle de cada bloque de trabajo y los puntos de integración. Este `CLAUDE.md` resume lo que Claude Code necesita para programar; la guía es la fuente de verdad del plan.

## 2. Reglas de negocio (no negociables sin aprobación del equipo)

- **El pago pasa por la app.** Nada de "solo contacto, pagas aparte" y nada de pagar en efectivo directo al proveedor (el efectivo se paga por OXXO). Cada proveedor decide si exige el anticipo para apartar (opción por defecto) o si permite apartar sin pagar y cobrarlo dentro de las 24 horas siguientes. El anticipo lo fija el proveedor (20% a 50% del precio del servicio, con un mínimo de $500 MXN), reembolsable en su totalidad durante los 7 días siguientes al pago y antes de que empiece el evento, y paga con tarjeta, OXXO o SPEI.
- **Plazo del saldo (regla P05, 08/12/2026):** cada proveedor fija en cada servicio hasta cuántos días antes del evento se paga el saldo (1 a 30; 3 si no elige). Se congela en la reserva al apartar; si no se paga a tiempo, la reserva se cancela con la política de cancelación. Si al apartar ese plazo ya pasó (evento de último momento), se paga el total al apartar.
- **Pagos divididos (split).** ORGANICE nunca retiene dinero de proveedores. La pasarela manda su parte al proveedor y la comisión a ORGANICE directamente. Lo que antes se llamaba "retención" es un pago diferido que maneja la pasarela: libera la parte del proveedor 24 a 48 horas después del evento. Confirmar con un abogado que esto no requiere ningún permiso.
- **Comisión:** 7% al proveedor. **Por ahora no hay plan Premium** (decisión del 02/12/2026; RF-080, RF-086 y RF-092 quedan para después). A un proveedor "fundador" administración le pone a mano una comisión propia (de 0% a la general) en Administración · Negocios, con su motivo, y queda en la bitácora. Al usuario, una "tarifa de servicio" de 3% que se puede activar o desactivar desde la configuración: arranca en 0% durante la beta cerrada y se activa en el lanzamiento público. La cuota de la pasarela nunca la absorbe ORGANICE.
- **ORGANICE solo factura su comisión.** No emite CFDI al usuario final por el servicio del proveedor; eso lo factura el proveedor con su propio RFC.
- **Anti-fuga de comisión:** el teléfono, WhatsApp y correo **nunca** se comparten, ni con el anticipo pagado, ni del proveedor al cliente ni al revés: se habla por el chat (decisión de Ricardo del 25/12/2026, que sustituye a la de mostrarlos con el anticipo). El chat y las notas de la reserva ocultan esos datos siempre. Soporte lee un chat solo si hay disputa, y queda en la bitácora. Los permisos están en `docs/permisos.md`. Solo quien reservó por la app puede dejar reseña. La tasa de cierre por la app se usa internamente para el ranking del proveedor, nunca como etiqueta pública de "este proveedor incumple".
- **Reserva instantánea:** si la fecha y el turno están libres, la reserva queda confirmada al instante, sin aprobación del proveedor (si exige anticipo, al recibir el pago). El proveedor tiene 24 horas para cancelar sin penalización; después hay multa del 10 % del precio de la reserva (decisión del 10/12/2026; un dueño la ajusta en Configuración · Límites), descontada de su siguiente pago, y baja de visibilidad. Si el proveedor cancela, el usuario recibe el 100% de reembolso y alternativas. La tasa de cancelación del proveedor se usa internamente para el ranking, nunca como etiqueta pública. Al lanzamiento es obligatoria para todos; la modalidad "con aprobación" queda como mejora futura.
- **Calificación de clientes:** después del evento el proveedor califica al cliente (1 a 5 estrellas y categorías). La ve el proveedor que la escribió, los proveedores a quienes ese cliente ya les pagó un anticipo y administración; nunca es pública y el cliente solo ve su promedio, sus eventos y su antigüedad. El proveedor ve la antigüedad y los eventos del cliente desde que aparta; el promedio, los temas y los comentarios (sin decir qué negocio los escribió), con el anticipo pagado. Las calificaciones de ambos lados se publican a ciegas, al mismo tiempo, cuando ambas partes calificaron o a los 14 días.
- **Doble reserva:** debe ser imposible a nivel de base de datos (no solo validación en el frontend), incluso con dos solicitudes simultáneas.
- **Una cuenta, dos modos:** la misma cuenta organiza fiestas y puede ser proveedor (al guardar su negocio recibe también el rol `proveedor`). Se entra con el enlace **"Hazte proveedor"** del encabezado (solo texto, beige oscuro #8B6F4E) (sin sesión o cuenta de cliente): sin negocio lleva a `/proveedores`; con el registro empezado, al punto en que va. Con el negocio aprobado el botón desaparece y el interruptor "Modo proveedor" del menú de cuenta abre el Inicio del proveedor (`/proveedor`). Detalle en RF-056.
- **Alta del proveedor en dos niveles** (propuesta del 02/12/2026; confirmar con Nicolás, un abogado y un contador): el **negocio** es la marca, su perfil de proveedor (puede ser una sola persona con un solo servicio). Al registrarlo elige persona física o moral y sube solo documentos de identidad y fiscales (INE, video corto del rostro para compararlo con la INE, constancia fiscal, comprobante de domicilio; si es empresa, también acta constitutiva y poder). Los **permisos** (licencia, Protección Civil, aviso sanitario…) dependen de la categoría de cada **servicio**, se piden al publicarlo y el servicio no se publica hasta que administración aprueba los obligatorios. La lista de permisos vive en una tabla editable por administración, nunca fija en el código. La CLABE se pide al conectar la pasarela, no en el registro. Detalle en RF-056, RF-057, RF-062 y RF-085.
- **Equipo interno con roles** (decisión de Ricardo y Nicolás del 04/12/2026, RF-122 a RF-124): no hay un "admin" que lo pueda todo. **Dueño** (solo Ricardo y Nicolás, con cuentas aparte de las personales; el rol se da solo con SQL, nunca desde la app), **Soporte** (clientes, aprobaciones, disputas y moderación; nunca ve montos) y **Finanzas** (cobros, reembolsos, pagos a proveedores, multas, facturas, cupones y reportes; no lee chats). Las cuentas del equipo llegan solo por invitación de un dueño, usan verificación en dos pasos obligatoria y no tienen modo cliente ni proveedor. Cada función revisa un permiso en la base (`private.tiene_permiso`), no solo la pantalla. Qué hace cada rol: tabla de RF-122 y `docs/permisos.md`.
- **Horarios del proveedor (RF-067, decisión del 15/12/2026):** el proveedor da de alta los horarios en que renta (Mañana, Tarde, Noche, Día completo u otro, con hora de inicio y fin) y el cliente elige uno al apartar. Si cobra por hora, el proveedor fija cuántas horas y el cliente pone la hora de inicio (pendiente de programar; mientras, usa los horarios fijos).
- **Rentar varios días seguidos (RF-126, 16/12/2026):** cada proveedor decide por servicio si se renta varios días seguidos (hasta 30) y si da descuento desde cierto número de días. Es una sola reserva: el lugar queda ocupado todo ese tiempo (también las noches), el precio es la suma de los días menos el descuento, lleva un anticipo y un saldo, y se cancela o cambia de fecha completa. Sigue siendo reserva instantánea.
- **Un proveedor puede bloquear fechas vendidas fuera de la app** (manual o por sincronización de Google Calendar), para que el calendario nunca mienta.

## 3. Arquitectura (ADRs aceptadas)

| Decisión | Elegido | Por qué |
|---|---|---|
| Frontend | React + TypeScript, PWA (Vite) | Un solo código para web y celular, sin pasar por tiendas de apps |
| Backend | Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions) | Un servicio administrado cubre datos, login, archivos y tiempo real; menos código propio = menos huecos de seguridad |
| Hosting | Cloudflare Workers (`wrangler.jsonc`), con vista previa por rama en cada PR | CDN incluido |
| Pruebas | Vitest (unitarias) + Playwright (flujos completos) | — |
| Motor de reservas | Funciones de Postgres (RPC) + restricción de exclusión por fecha/turno | Hace la doble reserva imposible a nivel de base de datos |
| Pagos | Adaptador `PaymentProvider`. La primera versión usa **una sola pasarela** (Stripe Connect o Conekta, la que gane la comparación en modo de prueba); la otra se agrega después con el mismo adaptador. Mercado Pago queda descartado | Pagos divididos y pago diferido sin que ORGANICE retenga dinero |
| Búsqueda | Texto completo de Postgres al inicio; Elasticsearch después detrás de la misma interfaz | No bloquea el resto del desarrollo |

**Reglas técnicas fijas:**
- Nunca implementar login o hash de contraseñas a mano: usar Supabase Auth, que también emite los JWT y cifra la base de datos en reposo. El cifrado propio, a nivel de campo, se reserva para datos muy sensibles como RFC y CLABE.
- Nunca guardar datos de tarjetas.
- Toda tabla con datos de un usuario lleva políticas RLS (Row Level Security) desde que se crea.
- Español de México en toda la interfaz: fechas DD/MM/AAAA, moneda MXN. Formatear siempre con `src/shared/lib/formato.ts`.
- Las horas se muestran y se calculan en la zona horaria **del lugar**, nunca en la de quien mira la app: cada evento tiene la de donde se celebra (`events.time_zone`) y todas sus reservas la usan, aunque el proveedor venga de otra ciudad; la agenda de cada proveedor usa la de su negocio (`providers.time_zone`). Así el sistema funciona igual al crecer a otras ciudades.

## 4. Cómo está dividido el trabajo

El trabajo se divide en dos tracks de bloques, programados contra contratos compartidos para que ninguno espere al otro. **El reparto es alternado**: cada quien programa bloques de los dos tracks.

| Persona | GitHub / git | Bloques, en orden |
|---|---|---|
| Nicolás | `Nicoco15` | A1, B2, A3, B4, A5, B6, A7, B8 |
| Ricardo | `Richardrobles25` (en git, `Ricardo Nolasco`) | B1, A2, B3, A4, B5, A6, B7, A8 |

B9 y las fases compartidas son de los dos.

### Dueño de cada carpeta (igual que `.github/CODEOWNERS`)

| Dueño | Carpetas de `src/features/` |
|---|---|
| Nicolás | `search`, `catalog`, `payments`, `chat`, `notifications`, `invitations`, `account`, `provider/calendar`, `admin/operation` |
| Ricardo | `auth`, `bookings`, `events`, `planner`, `reviews`, `subscriptions`, `provider` (menos `calendar`), `admin/business`, `admin/team` |
| Los dos | `media`, `admin` (lo demás) |

**Compartido (se cambia por PR avisando antes a la otra persona):** `src/shared/`, `supabase/`, `docs/`, `.github/`, `CLAUDE.md` y la configuración de la raíz.

**Cómo entra un cambio a `main` (decisión del 01/12/2026):** todo entra por Pull Request para que corran las pruebas y quede la vista previa. Quien hizo el PR lo une cuando las pruebas pasan, sin esperar aprobación de la otra persona. Si el cambio toca algo compartido o una carpeta de la otra persona, se le avisa antes de unirlo.

**Track A — Organizador y transacciones**
Carpetas: `src/features/{search,catalog,planner,bookings,payments,chat,reviews,invitations,events}`
Tablas: `bookings, payments, events, event_items, conversations, messages, reviews, invitations, guests, favorites`
Requisitos: RF-013 a 021, RF-025 a 043, RF-045 a 055, RF-068, RF-105 a 108, 110, 113, 116, 117

**Track B — Proveedor, administración y plataforma**
Carpetas: `src/features/{provider,admin,notifications,account,media,subscriptions}`
Tablas: `providers, services, prices, media, availability, subscriptions, payouts, claims, notifications, coupons, categories, banners, audit_logs, client_reviews, provider_penalties`
Requisitos: RF-002, 003, 005, 008, 010 a 012, RF-022 a 024, RF-044, RF-056 a 067, RF-069 a 104, RF-109, 111, 112, 114, 115, 118, 119, RF-120, RF-121

**Roles del equipo interno (pieza 1.11, compartida):** RF-122 a RF-124 y la verificación en dos pasos del equipo (RF-008). Tablas `role_permissions`, `staff_members` y `staff_invitations` (compartidas, como `user_roles`). La programa Ricardo y la revisa Nicolás, antes de B6 y B7.

**Tabla compartida:** `resource_slots` (horarios ocupados). La usan los dos tracks, se escribe solo con funciones RPC y se cambia por PR avisando antes a la otra persona.

**Regla de oro:** cada quien modifica solo sus carpetas y las tablas del bloque que está haciendo. Los contratos compartidos (`docs/contratos.md`, tipos de TypeScript, tablas de otro track) solo se cambian por Pull Request y avisando antes a la otra persona.

### Contratos compartidos (definidos en la Fase 1, en `docs/contratos.md`)

- `check_availability`, `create_booking`, `confirm_booking` (solo el servidor, al llegar el anticipo), `cancel_booking`, `reschedule_booking`, `answer_reschedule`, `refund_booking` — dueño: Track A
- `block_dates`, `unblock_dates`, `notify`, `get_provider_public` — dueño: Track B
- Firmas y versión simulada en `src/shared/contracts/`. Varios días seguidos (`create_booking` con `p_days`, RF-126) son una sola reserva; fechas sueltas crean una reserva por fecha y se pagan juntas
- `providers.payment_account_id` — alta: Track B, lo usa Track A para cobros divididos
- Estados de reserva: `confirmada → anticipo_pagado → pagada → completada`, además `expirada` y `cancelada` (con quién canceló: usuario o proveedor, y si fue dentro de las 24 h). Ya no existen los estados `pendiente` ni `reprogramada`: una reprogramación conserva el estado de la reserva y se guarda en `booking_changes`. Con proveedores que exigen anticipo, la reserva pasa por `esperando_pago` (15 minutos con tarjeta; hasta 24 h con OXXO o SPEI) y de ahí a `anticipo_pagado` o a `expirada`. Las 24 h del proveedor para cancelar empiezan cuando se recibe el pago. — dueño: Track A
- `cancel_booking` registra quién cancela y calcula si cae dentro de la ventana de 24 h del proveedor; si el proveedor cancela fuera de ella, avisa a Track B para crear la penalización (`provider_penalties`)

Si necesitas algo del otro track que aún no existe, usa la versión simulada del contrato, nunca esperes al otro.

## 5. Cómo trabajar en cada sesión

1. Antes de programar, di qué bloque vas a trabajar (por ejemplo "Bloque A3 — Pagos") y qué requisitos cubre (RF-XXX), según la Guía v2.
2. Averigua quién te está pidiendo el cambio (`git config user.name`) y trabaja solo dentro de sus carpetas y las tablas de su bloque (sección 4). Si hace falta tocar una carpeta de la otra persona o algo compartido, **no lo hagas todavía**: dilo explícitamente y pide confirmación.
3. Primero da un plan corto de lo que vas a hacer, luego implementa un requisito o un grupo pequeño a la vez.
4. Cada requisito o grupo pequeño va en su propia rama: `feat/<track>-<bloque>-<tema>` (ej. `feat/A3-pagos-stripe`).
5. Todo lo relacionado con reservas, pagos y doble reserva lleva pruebas automáticas obligatorias.
6. Sigue el formato de commits: `feat(RF-XXX): descripción`, `fix(RF-XXX): descripción`, `docs: descripción`.
7. Nunca inventes servicios externos o credenciales; si hace falta una cuenta o llave que no está configurada, dilo y detente.

## 6. Estado del proyecto

- **Fase actual (al 08/12/2026):** cierre de la Fase 1, Cimientos (23/11 al 13/12/2026), con la Fase 2 ya empezada en paralelo. Las piezas 1.1 a 1.11 están listas, unidas a `main` y en la nube. La 1.6 (autenticación) está probada de punta a punta en la app publicada: registro, confirmación de correo, inicio de sesión, recuperación y bloqueo tras 5 intentos. Diseños de la Fase 1 listos en Figma: D01, D02 y D04 (hoja Tareas de `Documentos/ORGANICE_Plan_de_trabajo.xlsx`).
- **Pieza 1.11, equipo interno (publicada el 07/12/2026, PR #42 a #50):** roles Dueño, Soporte y Finanzas con permisos revisados en la base, verificación en dos pasos obligatoria, cierre de sesión tras 1 hora sin uso y suspensiones de Soporte de hasta 30 días. El panel `/admin` tiene menú lateral por rol, Equipo, Bitácora, Configuración (con Límites) y además: Privacidad (derechos ARCO, también desde Mi cuenta en `/cuenta/privacidad`), notas internas y salud del negocio en la ficha de cada negocio, Avisos masivos, Interruptores de funciones, Casos de soporte, Reportes de usuarios e Intentos de contacto (el chat oculta siempre teléfonos, correos, enlaces y redes). Los avisos y respuestas llegan a `/notificaciones`; el correo se manda cuando exista `notify`. Migraciones hasta `20261208000004` aplicadas en la nube y función de servidor `equipo` publicada. Dueños en la nube: las cuentas de Ricardo y Nicolás, con dos pasos; `organiceadmin@gmail.com` ya no tiene rol. Antes del lanzamiento, el dueño de Ricardo debe pasar a una cuenta aparte de la personal.
- **Bloque B1 (Ricardo), unido a `main`:** registro del negocio en dos niveles (tipo de persona y documentos), cancelar solicitud, permisos por categoría con regla de publicación, sección Servicios con buscador y filtros, asistente de 6 pasos, perfil de la marca y galería por servicio, carga de archivos y foto de perfil, aviso de aprobado con confeti y recorrido guiado, y la revisión de administración (RF-085: solicitudes, permisos y negocios con comisión). **Publicado el 16/12/2026:** consulta de la constancia en el SAT (`constancia-sat`) y video del rostro con código QR y comparación con la INE (`video-rostro`, migración `20261216000002`, interruptor `video_rostro`); el video es un dato sensible, se borra al aprobar y un abogado debe revisar el permiso. La identificación y los permisos también se escanean con la cámara, que toma la foto sola, o con un código QR desde el teléfono (`escanear-documento`, migración `20261217000005`); el comprobante de domicilio y la constancia solo se suben. En la revisión, la INE se lee en el navegador (`leer-ine.ts`, PaddleOCR) y deja sus números listos para copiarlos en la página del INE. El escáner avisa si la foto sale borrosa, oscura o con reflejo, pero no comprueba que sean auténticos. Qué documento se puede comprobar y cuál no: tabla de RF-057. Las fotos de cada servicio van por secciones, hasta 20 y de menos de 1 MB, con portada aparte (RF-060, `SeccionFotos.tsx`, migración `20261219000001`); el equipo aprueba las de un servicio nuevo en `/admin/permisos`, junto con sus documentos, y las que se agregan después en `/admin/fotos` (RF-094, migraciones `20261220000002` y `20261221000002`) y hasta entonces solo las ve su dueño. Cada resultado de búsqueda es un servicio, con su nombre, no el del negocio (`search_services`, migración `20261220000001`). Los salones publicados enseñan su dirección completa (`direccion_salon`, migración `20261221000001`); `services` se lee por columnas: una columna nueva necesita su `grant select`. Falta pasar a Figma los diseños de celular del proveedor. A2 (motor de reservas, con la regla P05 del saldo) unido a `main` y en la nube.
- **Bloque B3 (Ricardo), unido a `main` y en la nube:** panel de reservas del proveedor, detalle con el cliente (nombre completo y promedio solo con anticipo pagado; su teléfono y correo, nunca), modificar invitados con aprobación del cliente y notas al momento, cancelar con motivo (sin multa dentro de las 24 h; después, multa del 10 % del precio que se descuenta de su siguiente pago), calificar al cliente a ciegas, responder reseñas y responder la nueva fecha que pide el cliente. Celular con diseño propio (componentes aparte con `useEsCelular`). La lista "Equipo del evento" (RF-125, etapa 1, migración `20261215000001`) va en el mismo bloque; el botón para escribirle a otro proveedor llega con el chat (A5). Pendiente de decidir: si la ventana de 24 h se corta al inicio del evento.
- **Bloque B5 (Ricardo), primera parte (21/12/2026):** lo que no depende de la pasarela. Finanzas del proveedor (`/proveedor/finanzas`: cobrado, comisión, lo que recibe, gráfica por mes y año, pagos por reserva y reporte CSV) y reclamaciones de pago (`/proveedor/reclamaciones`; Finanzas las responde en `/admin/pagos` en 24 horas hábiles). Migración `20261225000001`. Falta, con la pasarela: cuenta de pago (RF-074), depósitos y comprobantes (RF-075); con el abogado, el contrato (RF-058); adjuntar comprobantes a una reclamación y estadísticas (RF-077).
- **Varios días seguidos (RF-126, 17/12/2026):** el proveedor lo activa en cada servicio (máximo de días y descuento opcional), el cliente toca en el calendario de la ficha el primer día y luego el último, y aparta una sola renta (`opciones_renta`, `fijar_varios_dias`, `bookings.days`, migración `20261222000001`). Cambia el contrato `createBooking` (`days`).
- **Paquetes (RF-063, 21/12/2026):** el proveedor junta un servicio con otros suyos y les baja el precio (`service_combos`); el cliente los suma al apartar y quedan en una sola reserva (`create_booking` con `p_package`, `booking_package_items`, migración `20261226000001`). Se cancela o cambia de fecha completa. Falta aplicarlo en el Armador. Se quitó de los requisitos el descuento por apartar con anticipación.
- **Cargos extra (RF-063, 22/12/2026):** el proveedor escribe extras con precio fijo en cada servicio (`fijar_extras`, tabla `service_addons`) y el cliente los agrega al apartar (`create_booking` con `p_addons`); la reserva guarda nombre y precio de ese día (`booking_addons`, migración `20261227000001`). No alargan el horario. Lo hecho a la medida va por el chat (RF-042, A5). Falta agregarlos en el Armador.
- **Por qué cambia el precio y extras en la ficha (23/12/2026):** las reglas de precio por fecha viven en `src/shared/lib/tarifas.ts` (iguales a `precio_de_fecha`) y `AvisoPrecio` dice la razón ("Navidad") en la página del servicio, al apartar y en el panel de la fiesta. `catalog/cuentaFicha.ts` y `bookings/cuenta.ts` arman la misma cuenta en las dos pantallas. Los extras se agregan desde la página del servicio y viajan en la dirección (`extras=id,id:2`). Al editar un servicio siempre se ve si hay cambios sin guardar.
- **Plazos y devoluciones (23/12/2026):** lo que se devuelve, hasta cuándo y cuánto tiempo hay para pagar sale solo de `src/features/bookings/plazos.ts` (nunca pasa del inicio del evento); ninguna pantalla escribe esos textos por su cuenta. El Armador y el comparador cobran el total cuando ya pasó el plazo del saldo. Los precios por fecha se pliegan cuando son muchos (`catalog/PreciosPorFecha.tsx` y las excepciones del proveedor). Pendiente de decidir: qué se devuelve después de los 7 días (regla X01) y si P03 cambia.
- **Perfil público del negocio (RF-127, 22/12/2026):** `/negocio/:slug` es el perfil de la marca (`catalog/perfil/`, función `provider_profile`); con `?servicio=` o `?categoria=` sigue siendo la página de ese servicio. Se arma solo con "Mi negocio", conserva la fecha buscada y junta las reseñas. El buscador enseña los negocios aparte, arriba de los servicios (`search_businesses`). El nombre, la descripción y la historia ya no aceptan datos de contacto (disparador `providers_sin_contacto`, migración `20261228000001`). Falta el botón de mensaje (A5) y pasar el diseño a Figma.
- **Bloque A6 (Ricardo), primera parte (22/12/2026):** reseñas y reputación. El cliente escribe su reseña en `/reservas/:id/calificar` (hasta 14 días después del evento, con fotos), se lee en el perfil y en cada servicio (`ResenasNegocio`), el proveedor las responde en `/proveedor/resenas` y ve la reputación del cliente en cada reserva, y el cliente ve la suya en `/cuenta`. Las dos partes pueden reportar. Las piezas viven en `src/features/reviews/`; migración `20261229000001`. Faltan la cola del equipo (RF-093, B6), mapa, recomendaciones (RF-018, RF-019) y factura (RF-036, con PAC).
- **Fotos y fluidez (22/12/2026):** cada foto dice "Por aprobar" encima y se puede deshacer al quitarla (10 segundos). El visor de fotos (`media/Galeria.tsx`) tiene el mismo diseño en teléfono y computadora, y en el teléfono las fotos de arriba de la ficha se pasan con el dedo, con la portada primero. Las fotos se achican en otro hilo (`achicar.worker.ts`) y las ya vistas se guardan en el navegador (`vite.config.ts`). Los avisos entran y salen con `src/shared/lib/movimiento.ts`: no agregar sacudidas ni animaciones propias.
- **El contacto nunca se comparte (25/12/2026):** ni las pantallas ni la base entregan teléfono, WhatsApp o correo de la otra parte (migración `20261230000001`). **El chat (A5) es obligatorio antes del lanzamiento:** sin él, cliente y proveedor no tienen cómo hablar después de apartar.
- **Nicolás:** A1 (inicio con 4 filas por categoría de lo libre mañana, siempre el día siguiente, búsqueda por fecha, "ver todas" y fotos en resultados) unido a `main`; A4 (armador, checklist y comparador) unido a `main`. B2: turnos iniciales y horarios listos, y calendario del proveedor (RF-064, `/proveedor/calendario`, migraciones `20261217000001` a `20261217000006`, `20261218000001` y `20261218000002`, con límite de anticipación, "Avísame cuando abra", fechas de cada año, eventos propios, y citas y pendientes); faltan la sincronización con Google e iCal (RF-065, RF-066) y la hora de inicio elegida por el cliente (RF-067).
- **Vistas previas por rama:** si salen en blanco, faltan `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en Cloudflare (*Settings, Builds, Previews*); en *Production* ya están. Mientras tanto, revisar en local antes de abrir el PR (ver README).
- **App guardada (PWA):** el service worker no guarda el HTML (las páginas se piden a la red primero) y `index.html` trae un rescate que borra la copia guardada si el archivo principal no carga. Así una publicación nunca deja la app en blanco. Una versión nueva nunca recarga a media tarea: se toma al cambiar de pantalla (`src/shared/lib/actualizaciones.ts`), y al publicar se conservan 7 días los archivos de las anteriores (`scripts/conservar-anteriores.mjs`) para las pestañas abiertas. La revisión de solicitudes guarda en la pestaña sus marcas y notas (`useEnPestana`).
- **Direcciones (29/12/2026):** el dominio es `organice.mx`, comprado en Cloudflare. `organice.mx` es la página pública (landing, se publica aparte de este repositorio); `pruebas.organice.mx` es la app; `admin.organice.mx` es solo el panel del equipo, con su propio inicio de sesión. Son la misma app: qué enseña cada una está en `src/shared/lib/sitios.ts` y se declaran en `wrangler.jsonc`. La anterior, `https://organice.organiceadmin.workers.dev`, sigue abierta con todo junto (la usan las publicaciones, `scripts/conservar-anteriores.mjs`). Se publican solas al unir a `main`. Falta pasar la Site URL de Supabase Auth a `pruebas.organice.mx` y poner Cloudflare Access en `admin.`.
- **Correos de la cuenta:** salen por el SMTP de Gmail de `organiceadmin@gmail.com` mientras no exista el dominio propio; al comprarlo se cambia a un proveedor de correo transaccional.
- **Reparto:** alternado (sección 4).
- **Carpeta del proyecto:** no clonarlo dentro de iCloud, OneDrive u otra carpeta sincronizada.
- **Correo del proyecto:** `organiceadmin@gmail.com` (cuenta principal para todas las cuentas de servicio). **Dominio propio:** `organice.mx`, comprado el 29/12/2026 (vence el 29/12/2027). Falta pasar a él los correos de la cuenta, el login con Google y Facebook y WhatsApp Business.
- **Pasarela de pagos elegida:** Por definir. La primera versión usa una sola: se abren cuentas de prueba en Stripe Connect y Conekta y se elige comparando pagos divididos, OXXO, SPEI, meses sin intereses y pago diferido. Cuentas de ambas en proceso de alta.
- **Figura legal / RFC:** Por definir.

> Actualiza esta sección conforme avance el proyecto, para que cualquier sesión nueva de Claude Code sepa en qué punto van.

## 7. Qué NO hacer

- No recortar el alcance a un MVP: el producto se construye completo, por bloques, no por "lo mínimo indispensable".
- No implementar autenticación, hash de contraseñas o manejo de tarjetas a mano.
- No modificar carpetas de la otra persona ni algo compartido sin avisarle antes y sin pasar por un PR con las pruebas en verde.
- No mostrar nunca el teléfono, WhatsApp o correo del proveedor al cliente, ni los del cliente al proveedor (tampoco con el anticipo pagado).
- No permitir que una reserva se confirme sin pasar por las funciones RPC con la restricción de exclusión.
