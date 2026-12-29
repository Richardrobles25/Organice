# ORGANICE — Especificación Funcional Completa

*Documento de referencia para desarrollo del sistema*
**Marketplace de servicios para eventos y fiestas**

Autor: Nicolás · Tepic, Nayarit · Abril 2026 · *Versión 1.12 (actualizada el 25/12/2026)*

> **Cambios de la versión 1.12:** el teléfono, WhatsApp y correo **nunca se comparten** entre cliente y proveedor, ni con el anticipo pagado (decisión de Ricardo, 25/12/2026; sustituye a la regla F01, que los mostraba al pagarlo). Se habla por el chat interno, que por eso es obligatorio para el lanzamiento, y el filtro de contacto se aplica siempre. Toca RF-005, RF-020, RF-032, RF-039, RF-042, RF-056, RF-059 y RF-071.

> **Cambios de la versión 1.11:** la devolución completa en 7 días **nunca pasa del inicio del evento**: si el evento es antes, la app dice hasta qué día y hora se puede cancelar. El tiempo para pagar tampoco pasa de ese momento. Todas las pantallas (página del servicio, apartar, la reserva, cancelar, Mis reservas, el Armador, el comparador y el panel del proveedor) usan la misma regla (`bookings/plazos.ts`). Los precios por fecha se muestran en renglones y se pliegan cuando son muchos (pedido de Ricardo, 23/12/2026). Toca RF-020, RF-027, RF-031, RF-032, RF-033, RF-037 y RF-062.

> **Cambios de la versión 1.10:** el cliente ve **por qué cambia el precio** de una fecha ("Navidad", "Fines de semana") y agrega los cargos extra desde la página del servicio; al guardar un servicio, el proveedor siempre sabe si ya quedó (pedido de Ricardo, 23/12/2026). Toca RF-020, RF-031, RF-062 y RF-063.

> **Cambios de la versión 1.9:** nuevo requisito **RF-127 · Perfil público del negocio** (decisión de Ricardo, 22/12/2026): cada negocio tiene su página, que se arma sola con lo que llena en "Mi negocio", con sus servicios y sus reseñas juntas. Se llega tocando su nombre, desde el buscador o con un enlace para compartir. Los textos del negocio ya no pueden llevar datos de contacto. Toca RF-015, RF-020 y RF-059.

> **Cambios de la versión 1.8:** nuevo requisito **RF-126 · Rentar varios días seguidos** (decisión de Ricardo, 16/12/2026), para expos, ferias y bodas de fin de semana. Cada proveedor decide por servicio si lo permite, hasta cuántos días y si da descuento. Es **una sola renta**: un anticipo, un saldo y un folio, el lugar queda apartado todo el tiempo (también las noches) y se cancela o cambia de fecha completa. La reserva sigue siendo instantánea. Toca RF-021, RF-031, RF-037, RF-038 y RF-063.

> **Cambios de la versión 1.7:** el negocio graba un **video corto del rostro** al registrarse y el equipo lo compara con la foto de su identificación (decisión de Ricardo, 16/12/2026; RF-056, RF-057 y RF-085). También puede **escanear** su identificación y los permisos de cada servicio con la cámara, que toma la foto sola y avisa si sale borrosa, oscura o con reflejo (RF-056 y RF-062). La INE se lee sola para copiar sus números en la consulta del INE (RF-085). El video es un dato personal sensible: pide permiso aparte y se borra al aprobar. Se agrega en RF-057 la tabla de qué documentos ya se pueden comprobar y cuáles no. Falta que un abogado revise el permiso y el aviso de privacidad.

> **Cambios de la versión 1.6:** nuevo requisito **RF-125 · Equipo del evento** (idea de Nicolás, 08/12/2026): cuando una fiesta tiene más de un proveedor, cada uno ve en su panel a los demás proveedores de esa fiesta para coordinarse sin que el cliente haga de mensajero. Se hace en tres etapas: la lista (con B3), el chat de grupo del evento y el programa del día (con A5).

> **Cambios de la versión 1.5:** roles del equipo interno (decisión de Ricardo y Nicolás del 04/12/2026). El rol único de administrador se divide en **Dueño** (solo Ricardo y Nicolás), **Soporte** (atiende clientes y proveedores, sin ver dinero) y **Finanzas** (cobros, reembolsos, pagos a proveedores, facturas y reportes). Las cuentas del equipo van aparte de las personales, se crean solo por invitación de un dueño y usan verificación en dos pasos obligatoria (RF-008). Cada requisito de administración dice qué rol lo hace (RF-082 a RF-100) y hay tres nuevos: roles y permisos internos (RF-122), equipo (RF-123) y bitácora para los dueños (RF-124). Se quitó el 4 % del plan Premium de RF-095. Lo marcado **propuesta, por confirmar** espera la revisión de los dos.

> **Cambios de la versión 1.4:** alta del proveedor en dos niveles (decisión de Ricardo, pendiente de confirmar con Nicolás y con un abogado y un contador). El **negocio** es la marca: su perfil de proveedor, que puede ser una sola persona con un solo servicio; al registrarlo se elige persona física o moral y se piden solo documentos de identidad y fiscales (RF-056, RF-057). Los **permisos** dependen de la categoría de cada **servicio** y se piden al publicarlo; el servicio no se publica hasta que administración los aprueba (RF-062, RF-085). La CLABE se pide al conectar la pasarela, no en el registro. Tras la aprobación: aviso, confeti y recorrido guiado (RF-056).

> **Cambios de la versión 1.3:** la contraseña pide solo mínimo 8 caracteres que mezclen letras y números; mayúsculas y símbolos son opcionales (RF-001, RF-007, RF-009; decisión de Ricardo). Registro de proveedor con "una cuenta, dos modos", el enlace "Hazte proveedor" del encabezado y el Inicio del proveedor (RF-056).

> **Cambios de la versión 1.2:** al implementar la autenticación (cimiento 1.6): la contraseña pide también minúscula y un símbolo, como el diseño de Figma (RF-001), y "Recordarme" mantiene la sesión abierta hasta que la persona la cierre, sin vencer a los 30 días (RF-006; decisión de Ricardo para no pedir iniciar sesión a cada rato).

> **Cambios de la versión 1.1:** se resolvieron contradicciones con CLAUDE.md y la Guía v2: monto y reembolso del anticipo (RF-031, RF-037), pago diferido en lugar de retención (RF-074, RF-075), tarifa de servicio al usuario (RF-095), pago en efectivo solo por OXXO y sin Mercado Pago (RF-035), contacto del proveedor solo tras apartar (RF-020, RF-042), categorías con Pastelería (RF-014), reserva de un solo servicio como evento (RF-027, RF-031, RF-047), pasarela única en la primera versión (RF-105, RF-106) y seguridad delegada a Supabase Auth (RF-001, RF-108).

> 💡 **Cómo usar este documento:** cada funcionalidad tiene un ID único (RF-XXX). Cuando estés desarrollando, puedes referirte a ellos directamente en tu tablero de tareas, commits o documentación técnica.

## Índice

1. [Introducción](#1-introducción)
2. [Módulo de Autenticación y Cuentas](#2-módulo-de-autenticación-y-cuentas) — RF-001 a RF-012
3. [Módulo de Usuarios Finales (Organizadores)](#3-módulo-de-usuarios-finales-organizadores) — RF-013 a RF-055
4. [Módulo de Proveedores](#4-módulo-de-proveedores) — RF-056 a RF-081, RF-120, RF-121 y RF-125
5. [Módulo de Administración (Backoffice)](#5-módulo-de-administración-backoffice) — RF-082 a RF-100 y RF-122 a RF-124
6. [Funcionalidades del Sistema (Backend)](#6-funcionalidades-del-sistema-backend) — RF-101 a RF-119
7. [Requerimientos No Funcionales](#7-requerimientos-no-funcionales)
8. [Organización del Desarrollo por Módulos](#8-organización-del-desarrollo-por-módulos)
9. [Glosario de Términos](#9-glosario-de-términos)

---

## 1. Introducción

### 1.1 Propósito del documento

Este documento describe TODAS las funcionalidades que debe tener la plataforma ORGANICE de forma completa e integral. Sirve como referencia principal durante el desarrollo, permite estimar tiempos y comunicar el alcance total del sistema a desarrolladores, colaboradores o inversionistas.

### 1.2 Alcance del sistema

ORGANICE es un marketplace digital que conecta a personas que organizan eventos sociales (XV años, bodas, cumpleaños, bautizos) con proveedores locales (salones, catering, espectáculos, mobiliario, decoración, fotografía, pastelería). Su valor diferencial es el "Armador de Fiesta Completa": el usuario puede reservar todos los elementos de su evento sincronizados por fecha en un solo flujo. El Armador es opcional: cada servicio también se puede buscar y reservar por separado. Las invitaciones digitales (RF-049 a RF-055) son una herramienta propia de ORGANICE, no una categoría de proveedores.

### 1.3 Tipos de usuarios del sistema

El sistema atiende a tres tipos de usuarios externos y a un equipo interno, con permisos y funcionalidades diferentes:

- **Visitante** (no registrado): navega el catálogo pero no puede reservar hasta registrarse.
- **Usuario Final** (Organizador de eventos): busca, compara y reserva servicios.
- **Proveedor**: publica sus servicios, gestiona disponibilidad y responde a reservas. Es la misma cuenta del usuario en "modo proveedor" (RF-056).
- **Equipo interno** (administración), con tres roles (RF-122):
  - **Dueño** (Ricardo y Nicolás): todo lo de administración, más el equipo (RF-123), la configuración general (RF-095) y la bitácora completa (RF-124).
  - **Soporte**: atiende a clientes y proveedores (aprobaciones, disputas, suspensiones, moderación, categorías y banners). Nunca ve montos, comisiones ni datos de pago.
  - **Finanzas**: cobros, reembolsos, pagos a proveedores, multas, facturas de ORGANICE, cupones y reportes. No lee chats ni aprueba o modera.

Las cuentas del equipo interno son solo para trabajar: van aparte de las personales, no organizan fiestas ni tienen negocio, y se crean solo por invitación de un dueño. Las dos cuentas de dueño se crean una sola vez directo en la base, nunca desde la app. En este documento, "administración" es el equipo interno; cada requisito de la sección 5 dice qué rol lo hace.

### 1.4 Identificación de funcionalidades

Cada funcionalidad tiene un ID único con el formato RF-XXX (Requerimiento Funcional). Este documento describe el sistema completo: todas las funcionalidades aquí listadas forman parte del alcance total de ORGANICE.

---

## 2. Módulo de Autenticación y Cuentas

Todas las funcionalidades relacionadas con el registro, inicio de sesión y gestión de perfiles de usuarios y proveedores.

### 2.1 Registro de usuarios finales

#### RF-001 — Registro con email y contraseña

*Permite a un usuario crear una cuenta usando su email y una contraseña segura.*

- Formulario con campos: nombre completo, email, contraseña, confirmación de contraseña.
- Validación de email en formato correcto y que no esté ya registrado.
- Validación de contraseña: mínimo 8 caracteres que mezclen letras y números (al menos una letra y un número). Mayúsculas y símbolos son opcionales. Supabase Auth revisa lo mismo (`password_requirements = letters_digits`).
- La contraseña se protege con el hash que aplica Supabase Auth; no se implementa a mano.
- Envío automático de email de verificación al registrarse.
- El usuario no puede reservar hasta que verifique su email.
- Aceptación explícita de términos y condiciones (checkbox obligatorio).
- Aceptación explícita del aviso de privacidad (obligatorio por LFPDPPP en México).
- Junto al formulario, una tarjeta rota reseñas reales de quienes ya apartaron (4 o 5 estrellas, publicadas, con el sello "Reserva verificada"), escritas letra por letra y con unos 6 segundos para leer cada una; se pausa con el cursor encima o con su botón. Mientras no haya reseñas reales (beta cerrada), muestra reseñas ilustrativas que dicen "Reseña ilustrativa" y nunca llevan el sello.

#### RF-002 — Registro con Google (OAuth)

*Permite a un usuario registrarse o iniciar sesión con su cuenta de Google en un solo clic.*

- Botón "Continuar con Google" en pantalla de registro y login.
- Integración con Google OAuth 2.0.
- Al primer login con Google, se crea automáticamente la cuenta y se marca el email como verificado.
- Si el email ya existe con contraseña, se vincula la cuenta de Google al perfil existente.
- Solicita permisos mínimos: nombre, email, foto de perfil.

#### RF-003 — Registro con Facebook

*Similar al de Google pero usando Facebook Login.*

- Botón "Continuar con Facebook" en pantallas de registro y login.
- Integración con Facebook Login SDK.
- Manejo especial cuando Facebook no proporciona email.

#### RF-004 — Verificación de email

*Envío de correo con enlace único para confirmar que el email es válido.*

- Al registrarse, se envía email automáticamente con link único (token válido 24 horas).
- El link redirige a una página que confirma la verificación y activa la cuenta.
- Opción de reenviar el email de verificación si el usuario no lo recibe.
- Si el enlace se abre en otro equipo (se registró en la computadora y lo abre en el teléfono), la página que esperaba entra sola a su cuenta.
- Mensaje claro en la app: "Verifica tu email antes de reservar".

#### RF-005 — Verificación de teléfono por SMS

*Verificar el número de teléfono del usuario mediante código SMS.*

- Al reservar por primera vez, se pide verificar teléfono.
- Envío de código de 6 dígitos vía SMS (usando Twilio, Vonage o similar).
- Código válido por 10 minutos.
- Máximo 3 intentos fallidos por sesión, luego se bloquea temporalmente.
- El teléfono verificado lo usa ORGANICE para avisos y soporte; los proveedores no lo ven.

### 2.2 Inicio de sesión y recuperación

#### RF-006 — Login con email y contraseña

*Pantalla de inicio de sesión con email y contraseña.*

- Formulario simple: email y contraseña.
- Opción "Recordarme" que mantiene la sesión activa hasta que la persona la cierre (sin vencimiento). Sin "Recordarme", la sesión se cierra al cerrar el navegador.
- Mensajes de error claros pero sin revelar si el email existe o no (por seguridad).
- Bloqueo temporal (15 minutos) después de 5 intentos fallidos consecutivos.
- Redirect automático a la pantalla que intentaba visitar antes del login.

#### RF-007 — Recuperación de contraseña

*Permite recuperar acceso cuando el usuario olvida su contraseña.*

- Enlace "Olvidé mi contraseña" visible en pantalla de login.
- Formulario para ingresar email.
- Envío de email con link único para restablecer (token válido 1 hora).
- Por seguridad nunca se dice si el correo tiene cuenta (evita que alguien averigüe quién usa ORGANICE): el mensaje es el mismo en los dos casos. Sí se muestra el correo escrito ("Si ana@gmail.com tiene una cuenta, recibirás un enlace…") con "¿No es tu correo? Corrígelo", para notar un error de dedo.
- Pantalla para crear nueva contraseña (con misma validación de seguridad). Si la cuenta tiene verificación en dos pasos, ahí mismo se pide el código de 6 dígitos (16/12/2026).
- El equipo interno también la cambia desde el panel, en su cuenta (arriba a la derecha), "Cambiar contraseña": pide la contraseña actual y el código de dos pasos.
- Notificación al usuario cuando su contraseña se cambia exitosamente.
- Invalidación de todas las sesiones activas al cambiar contraseña.
- "Cerrar sesión" solo cierra la de ese navegador o teléfono; en los demás sigue abierta.

#### RF-008 — Autenticación de dos factores (2FA)

*Capa adicional de seguridad para cuentas sensibles.*

- Opcional para usuarios, obligatorio para proveedores y para todo el equipo interno (dueño, soporte y finanzas, RF-122). Una cuenta del equipo no entra al panel sin haberla activado.
- Si alguien del equipo pierde su dispositivo, un dueño le reinicia la verificación y queda en la bitácora (RF-124).
- Soporte para apps como Google Authenticator, Authy.
- Códigos de respaldo (10) para uso en caso de perder el dispositivo.
- Configuración desde ajustes de cuenta.

### 2.3 Perfil de usuario

#### RF-009 — Ver y editar perfil personal

*Página donde el usuario puede ver y modificar sus datos personales.*

- Campos editables: nombre, apellidos, teléfono, foto de perfil, fecha de nacimiento (opcional). La foto se sube con "Cambiar foto" (JPG, PNG o WebP, hasta 10 MB) y se achica antes de subirla.
- Campo NO editable: email (solo con proceso especial de cambio).
- Preferencias: idioma, notificaciones (email, SMS, push), tipo de evento favorito.
- Guardado automático o botón "Guardar cambios".
- Confirmación visual de que los cambios se guardaron.

#### RF-010 — Cambio de contraseña

*Sección dentro del perfil para cambiar la contraseña.*

- Solicita contraseña actual + nueva + confirmación.
- Aplica las mismas reglas de seguridad de contraseña.
- Notificación por email cuando la contraseña se cambia exitosamente.

#### RF-011 — Cambio de email

*Permite al usuario cambiar su dirección de correo electrónico.*

- Solicita contraseña actual para confirmar identidad.
- Envía verificación al NUEVO email antes de aplicar el cambio.
- Envía notificación al email VIEJO informando del cambio (para detectar hackeos).

#### RF-012 — Eliminar cuenta

*Permite al usuario eliminar permanentemente su cuenta (requerido por LFPDPPP).*

- Confirmación en dos pasos.
- Explicación clara de qué se elimina y qué se conserva (por temas legales/fiscales).
- Los datos personales se eliminan; las reservas históricas se anonimizan.
- Email de confirmación al eliminar.

---

## 3. Módulo de Usuarios Finales (Organizadores)

Todas las funcionalidades diseñadas para las personas que buscan organizar un evento.

### 3.1 Búsqueda y descubrimiento

#### RF-013 — Búsqueda por fecha y número de invitados

*La funcionalidad central: buscar servicios disponibles según fecha del evento y capacidad requerida.*

- Formulario principal en homepage: fecha del evento + número aproximado de invitados.
- Filtrado automático de solo proveedores disponibles esa fecha.
- Filtrado automático de salones con capacidad suficiente.
- Búsqueda persistente: los filtros permanecen mientras navega.
- Sugerencia inteligente si no hay disponibilidad exacta: "¿Considerarías 2 días antes/después?".
- **Cada resultado es un servicio, no un negocio** (decisión del 16/12/2026): la tarjeta lleva el nombre y la foto del servicio, y debajo "De" y el nombre del negocio. Un negocio con dos salones sale dos veces. Igual en el inicio, la búsqueda por texto, las sugerencias y el Armador. Los contadores de las categorías también cuentan servicios.

#### RF-014 — Navegación por categorías

*Explorar servicios agrupados por tipo (salones, comida, espectáculos, etc.).*

- Página de categoría principal con las 7 categorías (salones, catering, espectáculos, mobiliario, decoración, fotografía, pastelería).
- Las invitaciones digitales no son una categoría de proveedores: son una herramienta propia (RF-049 a RF-055) que se abre desde "Mis eventos".
- Icono representativo y foto atractiva para cada categoría.
- Contador de proveedores disponibles por categoría.
- Filtros específicos por categoría (ej: en catering se muestran opciones de tipo de comida).

#### RF-015 — Búsqueda por texto libre

*Buscador tipo Google que permita encontrar proveedores por nombre o palabra clave.*

- Barra de búsqueda con autocompletado.
- Búsqueda en: nombre del servicio y del proveedor, descripción, categorías, tags.
- Los resultados son servicios. Los negocios que se llaman como lo buscado salen aparte, arriba, con su logo o sus iniciales, cuántos servicios tienen y su municipio, y llevan a su perfil (RF-127).
- Búsquedas recientes guardadas.
- Búsquedas populares sugeridas.

#### RF-016 — Filtros avanzados

*Refinar resultados con múltiples criterios.*

- Filtro por rango de precio (mínimo y máximo).
- Filtro por ubicación / colonia dentro de Tepic.
- Filtro por calificación mínima (4+, 3+ estrellas).
- Filtro por servicios incluidos (aire acondicionado, alberca, cocina, sonido, etc.).
- Filtro por capacidad exacta (para salones).
- Filtro combinable: múltiples filtros aplicados simultáneamente.
- Contador dinámico: "Se encontraron X resultados".

#### RF-017 — Ordenamiento de resultados

*Cambiar el orden en que se muestran los proveedores.*

- Opciones: relevancia (default), precio (menor a mayor), precio (mayor a menor), mejor calificados, más reservados, más cercanos.
- El ordenamiento se combina con los filtros aplicados.

#### RF-018 — Vista en mapa

*Ver los proveedores ubicados en un mapa interactivo de Tepic.*

- Integración con Google Maps o Mapbox.
- Pines de colores según categoría.
- Al hacer clic en un pin: vista rápida del proveedor.
- Filtros aplican tanto a la vista de lista como al mapa.
- Botón para alternar entre vista de lista y vista de mapa.

#### RF-019 — Recomendaciones personalizadas

*Sugerencias basadas en historial y preferencias del usuario.*

- Algoritmo básico basado en categorías vistas, favoritos, reservas previas.
- Sección "Para ti" en la homepage.
- Sugerencias contextuales: "Los usuarios que reservaron X también reservaron Y".

### 3.2 Ficha del proveedor / servicio

#### RF-020 — Vista detallada del proveedor

*Página completa con toda la información de un proveedor/servicio.*

- Galería de fotos (mínimo 5, máximo 20 según plan).
- Título: el nombre del servicio (16/12/2026); debajo, el nombre del negocio (que lleva a su perfil, RF-127), categoría y ubicación.
- Si quien la abre es el dueño del servicio, en lugar de "Apartar fecha" ve "Este servicio es tuyo" y "Editar servicio", y también sus fotos en revisión, con el aviso de que el cliente todavía no las ve.
- Descripción detallada del servicio.
- Precio o rango de precios (con nota si requiere cotización). Sin fecha se enseña el más bajo ("Desde") y la lista "Precios por fecha". Con fecha se enseña el de ese día y, si no es el normal, un aviso con la razón: el nombre que le puso el proveedor, cuándo aplica y cuánto es el precio normal (23/12/2026).
- **Extras que puedes agregar** (RF-063): cada uno con su botón "Agregar", o cuántos si se permite más de uno. Se suman al total en ese momento y pasan a la pantalla de apartar.
- Capacidad (para salones), menú (para catering), duración (para shows).
- Servicios incluidos (con 4 o más, en dos columnas) y adicionales.
- Políticas de reserva, cancelación, anticipo.
- Reseñas y calificación promedio.
- La información de contacto del proveedor (WhatsApp, teléfono, correo, redes) no se muestra nunca. La comunicación es por el chat interno (RF-039), antes y después de apartar.
- Dónde queda: los salones enseñan la dirección completa (calle, número, interior, colonia, código postal, municipio y estado) y "Cómo llegar", que abre Google Maps (decisión del 16/12/2026). Los demás servicios enseñan solo la zona.
- Ubicación en mapa.
- Badge de verificación si es proveedor premium.
- Botón principal de acción: "Ver disponibilidad y reservar".

#### RF-021 — Calendario de disponibilidad

*Visualización clara de qué días está disponible el proveedor.*

- Calendario mensual con días marcados: verde (disponible), rojo (ocupado), amarillo (parcial), gris (no disponible).
- Navegación entre meses.
- Al seleccionar un día disponible, muestra horarios/turnos disponibles.
- El cliente ve los turnos que dio de alta el proveedor (mañana, tarde, noche, día completo u otro), con sus horas y si están libres, y elige el que le acomode (RF-067).
- Si el servicio se renta varios días seguidos (RF-126), después del turno elige el **último día**: solo se ofrecen los días seguidos que siguen libres, cada uno con su total, y el calendario marca el rango completo.

#### RF-022 — Video walkthrough del lugar

*Video corto (2-5 minutos) mostrando el salón o instalaciones.*

- Reproducción integrada en la ficha del proveedor.
- Alojamiento en YouTube o Vimeo (embed) para no consumir storage propio.
- Botón destacado "Ver video del lugar".

#### RF-023 — Tour virtual 360°

*Recorrido inmersivo de 360° por las instalaciones.*

- Integración con Matterport o similar.
- Solo para proveedores Premium.
- Botón destacado "Tour virtual".

#### RF-024 — Simulador de acomodo virtual

*Herramienta para probar diferentes configuraciones de mesas y sillas en un salón.*

- Drag & drop de elementos (mesas redondas, rectangulares, pista de baile, escenario).
- Cálculo automático de capacidad según configuración.
- Vista superior 2D.
- Solo para proveedores Premium.

#### RF-025 — Comparador de proveedores

*Comparar hasta 3 proveedores lado a lado.*

- Botón "Comparar" en cada ficha de proveedor.
- Vista lateral con las 3 fichas mostrando: fotos principales, precios, capacidad, servicios incluidos, calificación.
- Botón para reservar directamente desde la comparación.

#### RF-026 — Favoritos

*Guardar proveedores para revisarlos después.*

- Icono de corazón en cada ficha de proveedor.
- Sección "Mis favoritos" en el perfil del usuario.
- Notificación cuando un favorito baja de precio o tiene promoción.
- Compartir lista de favoritos con familiares.

### 3.3 El Armador de Fiesta Completa (diferenciador clave)

#### RF-027 — Constructor de evento completo

*La funcionalidad estrella: armar toda la fiesta en un solo flujo.*

- Wizard de 5-6 pasos: fecha → invitados → salón → comida → espectáculo → extras.
- En cada paso muestra SOLO opciones disponibles para la fecha.
- Barra de progreso visible.
- Contador de presupuesto que actualiza en tiempo real.
- Posibilidad de saltar pasos y regresar.
- Guardado automático del progreso (por si abandona y regresa).
- Al final: resumen visual completo del evento y precio total.
- Armar la fiesta completa es opcional: cada servicio también se puede reservar por separado (RF-031). El Armador solo agrega servicios a un mismo evento.

#### RF-028 — Checklist inteligente por tipo de evento

*Lista de tareas y proveedores recomendados según el tipo de evento.*

- Templates predefinidos: XV años, boda, cumpleaños, bautizo, etc.
- Cada template muestra los proveedores "esenciales" vs "opcionales".
- Marcar cada item cuando esté completado.
- Recordatorios automáticos si falta algo cerca de la fecha.

#### RF-029 — Presupuesto en tiempo real

*Contador visible del gasto total mientras arma su fiesta.*

- Suma automática de todos los servicios seleccionados.
- Desglose por categoría (salón, comida, etc.).
- Alerta si supera un presupuesto previamente establecido.
- Sugerencia de alternativas más económicas si es muy alto.

#### RF-030 — Guardado de eventos en curso

*El usuario puede guardar el evento a medio armar y continuar después.*

- Botón "Guardar y continuar después" en cualquier paso del constructor.
- Lista de "Mis eventos guardados" en el perfil.
- Aviso si algún proveedor guardado ya no está disponible al regresar.

### 3.4 Reservas y pagos

#### RF-031 — Reserva con anticipo

*Reservar un servicio pagando solo un porcentaje (ej: 30%).*

- Formulario de reserva: fecha, hora, cantidad, notas especiales.
- Si el servicio lo permite, se pueden apartar **varios días seguidos** como una sola reserva, con un solo anticipo sobre el total (RF-126).
- La cuenta separa el precio normal, lo que sube o baja por la fecha (con su nombre), los extras y el total. Con varias fechas sueltas, cada una lleva su propio precio. Si se paga el total por ser una fecha cercana (regla P05), se dice por qué.
- Cálculo automático del anticipo: porcentaje que define el proveedor (20% a 50% del precio del servicio), con un mínimo de $500 MXN.
- El anticipo es reembolsable en su totalidad si el usuario cancela dentro de los 7 días siguientes al pago y antes de que empiece el evento. Con un evento a menos de 7 días, la app dice la fecha y la hora límite ("antes de que empiece tu evento, el 25/12/2026 a las 18:00"), no los 7 días.
- Toda reserva pertenece a un evento. Si el usuario aparta un solo servicio, el sistema crea automáticamente un evento con ese servicio, y después puede agregar más servicios para la misma fecha (con el Armador o desde "Mis eventos").
- Si la tarifa de servicio al usuario está activa (RF-095), se muestra como "Tarifa de servicio ORGANICE" en el resumen de pago.
- Método de pago: tarjeta de crédito/débito, mediante la pasarela elegida (ver RF-105 y RF-106).
- Mientras se espera el pago, la reserva queda en "Esperando pago" y la fecha bloqueada: 15 minutos con tarjeta y hasta 24 horas con OXXO o SPEI. Al recibirlo pasa a "Anticipo pagado" (ahí empiezan las 24 horas del proveedor para cancelar); si no llega, a "Expirada".
- Si la fecha y el turno están libres, la reserva queda **confirmada al instante**, sin esperar la aprobación del proveedor (ver RF-070).
- Confirmación por email y notificación inmediata al proveedor.
- Comprobante descargable en PDF.
- Nadie puede apartar un servicio de su propio negocio: la app no ofrece el botón y la base lo rechaza.

#### RF-032 — Reserva sin pago (solo apartar)

*Apartar la fecha sin pagar aún, solo con los proveedores que lo permiten.*

- Cada proveedor decide si exige el anticipo para apartar (opción por defecto) o si permite apartar sin pagar. La ficha lo indica antes de reservar.
- Si el proveedor exige anticipo, esta opción no aparece: se aparta pagando (RF-031) y la reserva se confirma al recibir el pago.
- Si el proveedor permite apartar sin pago y la fecha y el turno están libres, la reserva queda en estado "Confirmada" de inmediato (no hay estado "pendiente de aceptar").
- La fecha queda bloqueada para otros usuarios.
- El usuario tiene 24 horas para pagar el anticipo, o hasta que empiece el evento si falta menos. Si ya pasó el plazo del saldo, lo que paga es el total. Si no paga, la reserva pasa a "Expirada" y la fecha se libera.
- El contacto del proveedor no se muestra, ni antes ni después de pagar el anticipo.
- Mientras corra la ventana de cancelación del proveedor (RF-070), el usuario ve el aviso "El proveedor puede cancelar sin costo en las primeras 24 horas".

#### RF-033 — Pago del saldo restante

*Pagar el resto del monto después del anticipo.*

- **Plazo (regla P05, decidida el 08/12/2026):** cada proveedor fija en cada servicio hasta cuántos días antes del evento se paga el saldo, de 1 a 30 días (3 si no elige). El plazo se congela en la reserva al apartar (`bookings.balance_due_at`) y se muestra en la ficha antes de apartar y en el detalle de la reserva. Si no se paga a tiempo, la reserva se cancela con la política de cancelación.
- **Reservas de último momento:** si al apartar ya pasó el plazo del saldo (el evento es antes de los días que fijó el proveedor), el saldo vence junto con el anticipo y se paga el total al apartar; al recibirlo, la reserva queda "pagada". El plazo para pagar nunca pasa del inicio del evento. El Armador y el comparador también enseñan el total, no el anticipo, en esas fechas.
- Recordatorios automáticos: 7 días antes, 3 días antes, 1 día antes del evento.
- Botón "Pagar saldo" desde el detalle de la reserva.
- Mismos métodos de pago que el anticipo.
- Comprobante actualizado en PDF.

#### RF-034 — Pagos en cuotas / MSI

*Pagar en meses sin intereses para tickets grandes.*

- Disponible para reservas mayores a cierto monto ($10K MXN).
- 3, 6, 9, 12 MSI según banco.
- Integración con la funcionalidad de MSI de Conekta/Stripe.

#### RF-035 — Métodos de pago alternativos

*Opciones de pago además de tarjeta.*

- OXXO Pay (código para pagar en tienda).
- SPEI (transferencia bancaria).
- El pago en efectivo se hace solo por OXXO Pay. No se permite pagar en efectivo directamente al proveedor, porque el pago siempre pasa por la plataforma.
- Mercado Pago queda fuera del alcance.

#### RF-036 — Facturación electrónica (CFDI 4.0)

*Datos fiscales del usuario y factura de lo que cobra ORGANICE. El servicio lo factura el proveedor.*

- Formulario en checkout: RFC, razón social, uso de CFDI, régimen fiscal.
- Integración con PAC autorizado (Facturama, Contpaq, etc.).
- ORGANICE emite CFDI automático solo por lo que cobra (la tarifa de servicio, cuando está activa).
- El servicio lo factura el proveedor con su propio RFC; si el usuario pide factura, el proveedor recibe sus datos fiscales (RF-071). ORGANICE no emite ese CFDI.
- Descarga de XML y PDF de las facturas emitidas por ORGANICE.
- Historial de esas facturas en el perfil del usuario.
- Pendiente de confirmar con el contador.

#### RF-037 — Cancelación de reserva

*Cancelar una reserva y solicitar reembolso según política.*

- Botón "Cancelar reserva" visible.
- Muestra claramente la política de cancelación aplicable.
- Dentro de los 7 días posteriores al pago, y antes de que empiece el evento, se devuelve todo lo pagado: el anticipo o el total (ver RF-031).
- Después de esos 7 días aplica la política de cancelación, que sigue **por definir** (regla X01). Mientras, la app lo dice así y no promete un monto.
- Una vez que empezó el evento ya no se cancela desde la app; se escribe a Soporte.
- Si cancela el proveedor, se devuelve todo (RF-070).
- Una reserva cancelada dice quién la canceló, cuándo y qué se devuelve, y ya no enseña pagos pendientes.
- Notificación inmediata al proveedor.
- Reembolso procesado a los 5-10 días hábiles.

#### RF-038 — Reprogramación de reserva

*Cambiar la fecha de una reserva ya confirmada.*

- Sujeto a disponibilidad del proveedor.
- Solicitud enviada al proveedor para aprobación.
- Cargo administrativo pequeño (opcional según política).
- Notificaciones automáticas del cambio.

### 3.5 Comunicación con proveedores

#### RF-039 — Chat integrado

*Mensajería directa dentro de la plataforma con cada proveedor.*

- Chat en tiempo real (WebSockets).
- Historial completo de conversaciones por proveedor.
- Envío de imágenes y archivos.
- Notificaciones push, email y SMS de nuevos mensajes.
- Indicador de "leído" / "no leído".
- Filtro automático de datos de contacto, siempre activo (también con el anticipo pagado), para que el trato no salga de la plataforma (prevención de bypass).

#### RF-040 — Agendar visita al salón

*Programar visita física al lugar antes de reservar.*

- Calendario del proveedor mostrando horarios disponibles para visitas.
- Confirmación automática al proveedor.
- Recordatorios al usuario y proveedor 24h antes.
- Opción de reagendar o cancelar la visita.

#### RF-041 — Checklist "qué preguntar al visitar"

*Lista de preguntas útiles cuando el usuario va a visitar un salón.*

- Templates por tipo de servicio: "10 cosas que preguntar en un salón".
- El usuario puede marcar las que ya preguntó.
- Puede agregar preguntas personalizadas.

#### RF-042 — Cotización personalizada

*Solicitar una cotización específica cuando el precio depende de muchos factores.*

- Formulario: fecha, invitados, requerimientos especiales, presupuesto aproximado.
- El proveedor recibe la solicitud y responde con propuesta.
- Cotización con validez limitada (7-15 días).
- El usuario puede aceptar la cotización y convertirla en reserva.
- Las cotizaciones se responden por el chat interno (RF-039). El contacto del proveedor no se revela.

### 3.6 Reseñas y calificaciones

#### RF-043 — Publicar reseña

*Después del evento, calificar y comentar la experiencia con cada proveedor.*

- Solicitud automática 3 días después del evento (por email y push).
- Calificación de 1-5 estrellas.
- Categorías de calificación: puntualidad, calidad, atención, relación precio-calidad.
- Comentario en texto libre (mínimo 20 caracteres, máximo 500).
- Subir hasta 5 fotos del evento (opcional).
- Solo puede reseñar si tuvo una reserva completada por la app, una vez por reserva y hasta 14 días después del evento. La puede corregir mientras no se publique.
- No admite teléfonos, correos, enlaces ni redes. De quien escribe solo se ve el nombre y la inicial del apellido.
- **Dónde se escribe (22/12/2026):** en `/reservas/:id/calificar`; se llega desde Mis reservas, el detalle de la reserva o el aviso. Lo que lleva escrito se guarda en la pestaña. El aviso llega hoy dentro de la app; el correo y el push, cuando exista `notify`.
- **Dónde se lee (22/12/2026):** en el perfil del negocio y en la página de cada servicio, con el promedio siempre junto al número de reseñas. Desde 6 reseñas se ven también cuántas hay de cada estrella, el promedio por tema y los filtros (por estrellas o con fotos); con menos, una sola opinión pesaría demasiado.
- Reseña "a ciegas": la reseña del usuario y la calificación del proveedor al cliente (RF-120) se publican al mismo tiempo, cuando ambas partes ya calificaron o a los 14 días, lo que ocurra primero.
- Las reseñas publicadas de 4 o 5 estrellas pueden aparecer como testimonio en la pantalla de registro (RF-001), solo con el nombre, la inicial del apellido y la foto de perfil de quien la escribió, el tipo de evento y el mes.

#### RF-044 — Responder a reseñas

*El proveedor puede responder públicamente a cada reseña.*

- Respuesta única por reseña.
- Se muestra debajo de la reseña original.
- Se puede editar hasta 24 horas después.
- Notificación al usuario cuando el proveedor responde.
- **Reseñas recibidas (`/proveedor/resenas`, 22/12/2026):** todas juntas, con las que faltan por responder aparte. Al proveedor le llega un aviso cuando se publica una.

#### RF-045 — Reportar reseña

*Reportar reseñas inapropiadas o falsas para revisión por administradores.*

- Motivos: contenido ofensivo, información falsa, spam, competencia desleal.
- El administrador revisa y decide si eliminar.
- **Cómo funciona (22/12/2026):** hace falta sesión; cada persona reporta una misma reseña una sola vez, con un motivo y una nota opcional, y nadie reporta la suya. El cliente también puede reportar la calificación que le pusieron, sin leerla (RF-120). Reportar no la quita: sigue a la vista hasta que el equipo decide en RF-093.

### 3.7 Historial y gestión personal

#### RF-046 — Historial de reservas

*Ver todas las reservas pasadas y activas.*

- Pestañas: activas, pasadas, canceladas.
- Detalle de cada reserva: proveedor, fecha, monto, estado, comprobante.
- Filtros por año o rango de fechas.
- Exportar historial en Excel/PDF.

#### RF-047 — Mis eventos

*Vista unificada donde el usuario ve TODOS sus eventos organizados (múltiples reservas relacionadas).*

- Agrupa reservas del mismo evento (salón + comida + música = 1 evento). Un evento puede tener un solo servicio.
- Countdown al día del evento.
- Checklist de tareas pendientes.
- Chat unificado con todos los proveedores del evento.

#### RF-048 — Notificaciones

*Sistema de notificaciones dentro de la app.*

- Campana de notificaciones en la barra superior.
- Categorías: reservas, mensajes, promociones, sistema.
- Marcar como leído / no leído.
- Configuración de qué notificaciones recibir (email, SMS, push).

### 3.8 Invitaciones Digitales

Módulo para crear, personalizar y enviar invitaciones digitales del evento directamente desde ORGANICE, sin depender de apps externas.

#### RF-049 — Editor de invitaciones digitales

*Herramienta para diseñar la invitación del evento dentro de la plataforma.*

- Catálogo de plantillas prediseñadas por tipo de evento (XV años, boda, cumpleaños, bautizo, baby shower, etc.).
- Editor visual tipo drag & drop: cambiar colores, tipografías, fotos e imágenes de fondo.
- Campos editables: nombre del festejado, fecha, hora, lugar, dirección, código de vestimenta, mensaje personalizado.
- Subida de fotos propias para personalizar la invitación.
- Vista previa en tiempo real antes de guardar o enviar.
- Guardado de borradores para continuar editando después.

#### RF-050 — Invitación con mapa y ubicación integrada

*La invitación incluye la ubicación del evento con mapa interactivo.*

- Inserción automática del mapa cuando el lugar reservado es un proveedor de ORGANICE (salón, jardín de eventos, etc.).
- Botón "Cómo llegar" que abre Google Maps o Waze con la ruta.
- Opción de agregar ubicación manual si el evento es en un lugar no registrado en la plataforma.

#### RF-051 — Envío digital de invitaciones

*Enviar la invitación a los invitados por distintos canales.*

- Envío por WhatsApp con vista previa enriquecida (link con imagen y datos del evento).
- Envío por email a una lista de contactos.
- Generación de link único compartible para redes sociales.
- Código QR de la invitación para imprimir o compartir.
- Envío masivo a partir de una lista de contactos importada (CSV o desde contactos del teléfono).

#### RF-052 — Confirmación de asistencia (RSVP) digital

*Los invitados confirman su asistencia directamente desde la invitación digital.*

- Botón "Confirmar asistencia" / "No podré asistir" dentro de la invitación.
- Campo para indicar número de acompañantes (dentro del límite que defina el organizador).
- Campo opcional de restricciones alimenticias o alergias.
- El invitado no necesita crear cuenta en ORGANICE para confirmar.
- Notificación al organizador cada vez que alguien confirma o declina.

#### RF-053 — Panel de control de invitados

*Vista para que el organizador administre su lista de invitados y confirmaciones.*

- Lista completa de invitados con estado: confirmado, pendiente, declinado.
- Conteo automático de asistentes confirmados (incluyendo acompañantes).
- Comparación contra el límite de aforo del salón reservado, con alerta si se supera.
- Exportar lista de invitados y confirmaciones en Excel/PDF.
- Reenvío de invitación a quienes no han respondido, con un clic.
- Notas privadas por invitado (ej. mesa asignada, restricciones).

#### RF-054 — Plantillas temáticas y de marca

*Catálogo ampliable de diseños de invitación.*

- Plantillas gratuitas incluidas para todos los usuarios.
- Plantillas premium de diseñadores, con costo adicional o incluidas en reservas de cierto monto.
- Filtros por estilo: elegante, infantil, rústico, moderno, temático.
- Posibilidad de que proveedores de diseño/papelería se den de alta como creadores de plantillas dentro del marketplace.

#### RF-055 — Integración de la invitación con el evento del Armador de Fiesta

*La invitación se conecta automáticamente con los datos ya capturados del evento.*

- Autocompletado de fecha, hora y lugar a partir de los datos del Armador de Fiesta Completa.
- Actualización automática de la invitación si el usuario cambia fecha, hora o lugar de la reserva.
- Aviso a los invitados que ya confirmaron si hay un cambio relevante en fecha u hora.

---

## 4. Módulo de Proveedores

Todas las funcionalidades diseñadas para los negocios que ofrecen servicios en la plataforma.

### 4.1 Registro y onboarding de proveedores

#### RF-056 — Registro de proveedor

*Proceso especializado para que un negocio se registre en la plataforma.*

- Formulario paso a paso: datos del negocio, categoría, ubicación, servicios ofrecidos.
- Una misma cuenta puede organizar fiestas y ser proveedor. Al guardar su negocio, una cuenta de cliente recibe también el rol de proveedor.
- **"Hazte proveedor"** es un enlace de solo texto en beige oscuro (#8B6F4E, sin fondo) en el encabezado, junto a la lupa. Se ve sin sesión y con cuenta de cliente:
  - sin negocio (o sin sesión), lleva a la página para proveedores (`/proveedores`), que explica qué gana un negocio y desde donde se registra;
  - con el registro ya empezado (borrador, en revisión o con correcciones), lleva siempre a la pantalla del punto en que va su proceso.
- La página para proveedores cambia su encabezado según la sesión (sin sesión: "Iniciar sesión" y "Registrarse"; con sesión: notificaciones, lupa y menú de cuenta). "Registrar mi negocio" lleva a los pasos del registro; sin sesión, primero crea la cuenta.
- Las pantallas del registro (paso 1, documentos y estado de la solicitud) usan el mismo encabezado de la app, con "Hazte proveedor" mientras el negocio no esté aprobado.
- Con el negocio aprobado, el enlace "Hazte proveedor" desaparece del encabezado y aparece el interruptor **"Modo proveedor"** arriba del menú de cuenta. Al encenderlo cambia el entorno al Inicio del proveedor (`/proveedor`); al apagarlo se vuelve al inicio de organizador. El menú de cuenta no lleva otro acceso al registro.
- "Guardar y salir" guarda un borrador con solo el nombre; "Continuar" pide el paso completo.
- El Inicio del proveedor sigue el diseño completo (saludo con la hora del negocio, aviso, cifras, accesos, por atender, próximas reservas, hoy en tu negocio). Mientras no existan los bloques que lo alimentan (reservas, pagos, chat, reseñas, calendario), cada sección muestra un estado vacío, nunca datos de ejemplo.
- **El negocio es la marca** (el perfil del proveedor): nombre con el que lo encuentran, categorías generales, zona, WhatsApp y descripción. Puede ser una empresa o **una persona por su cuenta**, con uno o varios servicios (por ejemplo, alguien que solo vende comida, o alguien que renta su salón y también mobiliario con su RFC personal). Los servicios se agregan después, cada uno por separado, desde "Mi negocio" (RF-062). En el paso 1 el título es "Da de alta tu negocio" y el nombre se pide como "¿Con qué nombre te van a encontrar?" (puede ser su nombre o el de su negocio).
- **Tipo de persona** (paso 1): "¿Cómo ofreces tus servicios?" → *Por mi cuenta* (persona física, su propio RFC) o *Como empresa* (persona moral). Solo decide qué documentos se piden en el paso 2: en los dos casos se pueden ofrecer uno o varios servicios.
- **Documentos del negocio** (paso 2, nivel 1 de verificación): comprueban quién es y quién recibe el dinero, no los permisos de lo que vende.
  - Persona física: INE o pasaporte, video del rostro (RF-057), constancia de situación fiscal (RFC) y comprobante de domicilio.
  - Persona moral: lo mismo (la constancia es de la empresa) más acta constitutiva y poder del representante.
  - PDF, JPG o PNG hasta 10 MB; se guardan en almacenamiento privado que solo ven el dueño y administración. Uno por tipo (subir otro lo reemplaza). "Enviar solicitud" se activa con todos los documentos y el paso 1 completo; enviada, ya no se cambian hasta que administración pida correcciones.
  - **Escanear** (16/12/2026): junto a "Subir archivo", la identificación, los documentos de una empresa (acta y poder) y los permisos de servicios (RF-062) tienen "Escanear". El comprobante de domicilio y la constancia fiscal solo se suben como archivo. La foto se toma sola únicamente cuando se reconoce el documento y se lee con claridad (cambio del 16/12/2026): nunca por tiempo, ni borrosa, con reflejo u oscura. También hay un botón para tomarla a mano. En computadora ofrece un código QR para hacerlo con el teléfono sin iniciar sesión (sirve 20 minutos y una sola vez; la computadora avanza sola) o usar su propia cámara; en el teléfono abre la cámara directo.
    - Cuando algo queda en el recuadro, nítido, quieto y con luz, el mismo aparato lee ese cuadro. Si encuentra los textos del frente de la INE, los renglones para máquina de la vuelta o del pasaporte, o varias palabras en las hojas, el recuadro se pone verde y se guarda justo ese cuadro. Lo leído no se guarda ni se manda, y no comprueba que el documento sea auténtico. El lector pesa unos 5 MB y se baja al abrir la cámara; si no baja, se toma a mano. Mientras, dice qué corregir: acomodarlo, falta luz, hay un reflejo o se ve borrosa. Siempre se puede tomar a mano, o usar una foto si la cámara no abre.
    - La INE se toma por los dos lados y queda en una sola imagen; del pasaporte, la hoja de la foto. En ambos se revisa que se vea la cara. Los demás documentos aceptan hasta 12 hojas, que quedan en un PDF.
    - La persona ve la foto antes de enviarla. Si salió mal se le recomienda repetirla, pero puede usarla así. La revisión se hace en su aparato y **solo ayuda a que se lea: no comprueba que el documento sea auténtico**.
  - Las licencias y avisos (salón, comida, etc.) **no** se piden aquí: van con cada servicio (RF-062).
  - **Por definir con un contador:** si el RFC es obligatorio para todos o si se acepta sin RFC con una retención mayor. Las plataformas digitales que intermedian ventas o servicios de personas físicas pueden estar obligadas a retener ISR e IVA y reportarlo al SAT; eso decide también cómo se configuran los pagos divididos.
- En el paso 2, "← Regresar a los datos de tu negocio" vuelve al paso 1. En los pasos 2 y 3, **"Cancelar solicitud"** (pide confirmar) borra el negocio y sus documentos, y quita el rol de proveedor; la cuenta sigue igual para organizar fiestas y puede volver a registrarse. Un negocio ya aprobado no se cancela así: eso es una baja de proveedor.
- La CLABE para recibir pagos no se pide en el registro: se pide al conectar la pasarela de pagos (se guarda cifrada y la pasarela suele pedirla en su propio alta).
- Paso 3 · estado de la solicitud: en revisión (avance: enviada, documentos recibidos, revisión del equipo, aprobación) o requiere correcciones (lleva de vuelta a los documentos). "Hazte proveedor" lleva aquí mientras la solicitud está enviada.
- Verificación manual por parte del equipo ORGANICE (24-48 horas).
- **Al aprobarse** (Figma · D04 · APROBACIÓN):
  - llega una notificación "¡Tu negocio fue aprobado!" (y correo cuando exista el dominio propio);
  - "Hazte proveedor" aparece **una última vez**; al dar clic en él o en la notificación se abre "¡Tu negocio fue aprobado!" (con confeti que sale de la palomita, 1.2 s, una sola vez; sin animación si la persona pidió menos movimiento). Desde ahí desaparece y aparece el interruptor "Modo proveedor";
  - esa pantalla propone 4 pasos que siguen los dos niveles: **completar el perfil del negocio** (logo, portada, descripción y horarios), **agregar tus servicios** (cada uno con sus fotos, precio y anticipo; botón "Agregar servicio"), **subir los permisos que te pidan** (solo salón o comida) y **abrir tu calendario**. Las fotos van en cada servicio, no en el negocio;
  - "Ir a mi panel" abre el Inicio del proveedor con un **recorrido guiado de 4 pasos** (bienvenida, interruptor "Modo proveedor", "Servicios" para dar de alta lo que ofrece, "Calendario" para bloquear fechas), con "Atrás", "Siguiente" y "Ahora no". Sale una sola vez por cuenta.
  - en el Inicio del proveedor, el aviso beige "Tu negocio ya está aprobado" invita a agregar servicios y lleva el botón **"Dar de alta tus servicios"** (va a Servicios) mientras no tenga ninguno publicado.

#### RF-057 — Verificación de proveedor

*Proceso para validar la legitimidad del negocio.*

- Verificación en **dos niveles**:
  1. **Negocio** (al registrarse, RF-056): identidad y datos fiscales del dueño o de la empresa.
  2. **Servicio** (al publicarlo, RF-062): los permisos que pide su categoría.
- Revisión manual de documentos por administrador.
- **Video del rostro** (16/12/2026): lo graba la persona de la identificación (en una empresa, el representante).
  - Antes de abrir la cámara se pide un permiso aparte, con casilla sin marcar; queda en `consents` con su versión.
  - La pantalla muestra un círculo y pide **voltear a los dos lados, en orden al azar**, y regresar al centro (cambio del 16/12/2026; ya no se pide abrir la boca ni acercarse). Una cabeza 3D de líneas, al estilo de Face ID, hace el movimiento para copiarlo, y las rayitas del círculo se pintan de verde conforme la persona voltea de verdad. La misma cabeza sale antes de abrir la cámara. Si la cara se va, aparece otra persona o pasan 45 segundos, vuelve a empezar. Al final la persona ve su video y decide usarlo o repetirlo. No graba sonido.
  - En computadora se ofrece un **código QR** para grabarlo con el teléfono sin iniciar sesión: sirve 20 minutos y una sola vez, y la computadora avanza sola. También se puede usar la cámara de la computadora. Máximo 20 intentos al día.
  - Solo lo ve quien aprueba negocios; ni el proveedor puede volver a abrirlo. Se borra al aprobar, al cancelar la solicitud, al grabar otro o si la solicitud lleva 30 días detenida. El borrado corre cuando alguien usa esas pantallas: **no hay todavía una tarea programada**.
  - Se apaga y se enciende en Administración · Interruptores; apagado, el registro no lo pide.
- **Qué se puede comprobar de cada documento** (al 16/12/2026):

| Documento | Cómo se comprueba hoy | Estado |
|---|---|---|
| Constancia de situación fiscal | Consulta en el SAT con su QR, o con idCIF y RFC | Listo |
| INE: que sea la misma persona | Video del rostro comparado con la foto | Listo, decide una persona |
| CURP: que exista y sea de esa persona | La app la lee y la cruza con la INE; el equipo la copia en la página oficial, que contesta con el nombre (captcha) | Lectura lista; la consulta, a mano |
| INE: que esté vigente | La app lee el CIC y el identificador de la foto; el equipo los copia en la página del INE (captcha) | Lectura lista; la consulta, a mano |
| Pasaporte | Solo el video del rostro y la revisión a la vista | Pendiente |
| Comprobante de domicilio | Solo la fecha (menos de 3 meses) | Pendiente |
| Acta constitutiva | Solo a la vista | Pendiente |
| Poder del representante | Solo a la vista | Pendiente |
| Permisos de servicios (licencia, Protección Civil, aviso sanitario) | Vigencia, nombre, folio repetido y enlace del QR | A medias: se confirma con la dependencia |

- Visita física opcional para validar existencia (proveedores Premium).
- Badge de "Verificado" visible en la ficha del proveedor; "Permisos verificados" en los servicios que subieron también sus permisos opcionales (seguro, curso de manejo de alimentos).
- Diferenciación visual entre verificado y no verificado.

#### RF-058 — Contrato digital de servicios

*Firma electrónica del contrato entre proveedor y ORGANICE.*

- Contrato con términos de uso, comisión, políticas.
- Firma electrónica simple (checkbox + registro de IP y timestamp) o avanzada (con OTP).
- PDF descargable con el contrato firmado.
- Renovación anual automática.

### 4.2 Perfil del proveedor

#### RF-059 — Editor de perfil de negocio

*Editar la información pública de la marca (el negocio), no la de sus servicios. Cada campo corresponde a una columna existente.*

| Sección | Campos | Dónde se guarda |
|---|---|---|
| Identidad | Logo, foto de portada, nombre comercial, descripción | `media` (sección `logo` y `portada`), `providers.name`, `providers.description` |
| Ubicación | Calle y número, colonia, código postal, zona donde da servicio (en mapa) | `providers.colonia`, `lat`, `lng`, `coverage_km` |
| Contacto (privado: solo lo ve el equipo de ORGANICE) | WhatsApp, teléfono, correo, redes sociales (Instagram, Facebook, TikTok) | `provider_contacts.whatsapp`, `phone`, `email`, `social` |
| Sobre tu negocio | Año en que empezó, historia (opcional) | `providers.founded_year`, `providers.history` |

- **No van aquí** la capacidad ni los horarios: dependen de cada servicio (`services.capacity_max`, `duration_min` y los turnos de su calendario, RF-062 y RF-067). La columna `providers.business_hours` queda sin uso en el perfil.
- **Categorías:** se eligen en el registro (paso 1, "¿Qué tipo de servicios ofreces?") y se guardan en `provider_categories` para ubicar al negocio en el buscador; después se actualizan solas con las categorías de sus servicios publicados. No se editan en el perfil.
- Avance del perfil: logo, portada, descripción, año en que empezó, contacto y al menos un servicio publicado. En lo que falta se dice qué ve el cliente mientras tanto.
- Botón "Ver mi perfil como cliente": abre su perfil público (RF-127) en otra pestaña.
- El nombre no puede llevar teléfonos ni correos; la descripción y la historia, tampoco enlaces ni redes. Al guardar se dice cuál de los textos hay que corregir.

#### RF-060 — Gestión de galería de fotos

*Las fotos de los servicios del negocio, agrupadas por servicio.*

- La galería de "Mi negocio" muestra las fotos de **cada servicio, agrupadas** (filtro por servicio, cuántas tiene cada uno y "Editar fotos", que lleva al servicio). Las fotos se suben y ordenan desde cada servicio (asistente, paso 3), no desde la galería.
- Del negocio solo se elige la foto de portada del perfil.
- Por servicio: mínimo 3 fotos y hasta 20 (decisión del 16/12/2026; la base también lo revisa). Un servicio publicado no puede quedarse con menos de 3.
- **Secciones** (16/12/2026): cada foto puede ir en una sección, y es opcional. Se sugieren según la categoría (en salones: Salón, Pista de baile, Jardín, Fachada, Cocina, Baños, Estacionamiento y Área de niños) y el proveedor puede escribir una propia de hasta 30 letras, sin teléfonos, correos ni enlaces. Al subir varias se elige de qué son, y después se cambia la sección de cada una. Las que no tienen salen al final, en "Más fotos".
- **Portada:** es la foto que se ve primero en la búsqueda. Va aparte, con el botón "Cambiar portada". Si se quita, la siguiente toma su lugar.
- Se agregan, quitan, cambian de sección y reordenan al crear el servicio y después, en "Editar servicio". Cada cambio se guarda al momento.
- **Lo que ve el cliente:** arriba, la portada y una foto de cada sección; debajo, un botón por sección con cuántas fotos tiene ("Cocina · 4"), que también sale en el visor en grande.
- **Galería** (22/12/2026): el mismo diseño en teléfono y computadora. Primero salen todas las fotos por sección, con las secciones fijas arriba en miniatura; al tocar una se ve en grande. En el teléfono se pasa deslizando, se acerca con dos toques o dos dedos y se cierra jalándola hacia abajo; en la computadora hay flechas, miniaturas y teclado, y se acerca con un clic. "Atrás" cierra la galería sin salir de la página. Con una sola foto se abre directo en grande.
- En el teléfono, las fotos de arriba de la ficha se pasan con el dedo y la primera siempre es la portada.
- Compresión automática y optimización para carga rápida: antes de subirla, la foto se achica (lado máximo 2000 px) y se pasa a WebP. Se puede elegir un archivo de hasta 10 MB, pero ninguna foto se guarda con más de 1 MB: si hace falta se baja la calidad, y la base rechaza lo que pese más.
- De otra página (Google, Pinterest…) se pueden arrastrar o pegar ("Copiar imagen" y Ctrl + V con el mouse sobre el recuadro). Si la página no deja descargarla desde el navegador, la trae el servidor (`traer-imagen`).
- Orden: en computadora, arrastrando (también a otra sección o a la portada); sin arrastrar, como en el teléfono, con "Mover antes" y "Mover después" desde la foto en grande.
- Cada foto lleva encima "Por aprobar" o "No aprobada" con su motivo (RF-094), y arriba un aviso dice cuántas faltan por aprobar. El cliente solo ve las aprobadas.
- **Deshacer** (22/12/2026): al quitar una foto sale el aviso "Quitaste una foto" con el botón "Deshacer" durante 10 segundos; la foto se borra hasta que termina ese tiempo o al salir de la página.
- Aviso cuando un servicio no tiene fotos ("Un servicio sin fotos casi no recibe reservas").

#### RF-061 — Gestión de videos

*Subir o vincular videos del negocio.*

- Enlace a YouTube/Vimeo (no consume storage).
- Máximo 3 videos por proveedor.
- Video destacado que se reproduce automáticamente.

#### RF-062 — Catálogo de servicios

*Enlistar los servicios/paquetes específicos que ofrece.*

- Nombre del servicio, descripción, precio (o rango), fotos.
- Categorización dentro del negocio (ej: paquete básico, plata, oro).
- Servicios incluidos en cada paquete (checklist).
- Servicios opcionales/adicionales con precios (cargos extra, RF-063).
- Duración típica del servicio.
- Cada servicio es **principal** (salón, banquete) o **extra** (DJ, meseros) y se publica o se queda como borrador; solo los publicados se ven y se pueden apartar. Cada uno se aparta por separado y tiene su propio calendario, así un negocio puede tener varios salones. Las fotos de cada servicio se suben desde su pantalla (la primera es la principal) y pasan por moderación.
- **Dónde se dan de alta:** en **"Servicios"**, una sección propia del encabezado del proveedor (Inicio · Calendario · Reservas · Mensajes · Finanzas · **Servicios** · Mi negocio), y también en el menú de cuenta. "Mi negocio" queda para la marca (perfil y galería). Figma · PROVEEDOR · fila **D · Alta de servicios**:
  1. **Tus servicios** agrupados por **categoría**, con buscador por nombre, filtro de categoría (selector y atajos con conteo), orden (más recientes, precio, nombre), filtros de estado (Todos · Publicados · En revisión · Borradores), conteo de resultados y "Limpiar filtros". Sin servicios: estado vacío "Todavía no tienes servicios" con atajos a las categorías del negocio y "Agregar mi primer servicio".
  2. **"+ Nuevo servicio" abre un asistente de 6 pasos** con indicador de avance, vista previa "Lo que verá el cliente" a la derecha y "Atrás · Guardar borrador · Continuar":
     1. *Categoría* — las del negocio marcadas "De tu negocio"; cada una dice si pide permiso.
     2. *Datos* — nombre, principal o extra, capacidad, descripción y qué incluye.
     3. *Fotos* — mínimo 3, hasta 20, por secciones y con su portada aparte (RF-060); el visor en grande tiene flechas, teclado, secciones y tira de miniaturas; muestran el avance de carga y pasan por moderación.
     4. *Permisos y documentos legales* — primero la dirección del lugar por campos (calle, número exterior, interior opcional, colonia, código postal de 5 números, municipio y estado), con atajo para usar la de otro de sus servicios; para salones va un permiso por lugar y si ya hay uno aprobado para esa dirección se reutiliza. La dirección de un salón publicado se ve completa en su página (RF-020); la de las demás categorías no, porque puede ser la casa del proveedor. Luego los requisitos de la categoría; los que agrega una respuesta (alcohol, pirotecnia…) aparecen al final. Si la categoría no pide permisos, este paso se salta solo.
     5. *Precios y anticipo* — cómo cobra (por evento, persona, hora o día) y, junto a eso, las horas: por evento o por persona, las que incluye (un salón por evento no las pide: salen de sus horarios); por hora, el mínimo; por día no se piden (se guardan en `services.duration_min`). Debajo del precio normal, los horarios en que renta o trabaja (RF-067). Luego el **precio normal** (cualquier día) y las **excepciones**: nombre ("Semana Santa", "14 de febrero", "Fines de semana"), fechas del y al con "Se repite cada año" y/o días de la semana, y su precio; si dos se juntan, se cobra la más específica (la de menos días). Con más de 3 excepciones, las que ya están completas se ven en un renglón con "Editar". En la página del servicio los precios van en renglones (nombre, cuándo aplica y precio), se marca el de la fecha elegida y con más de 6 el resto se abre con "Ver los N precios". Cada precio dice cuánto le queda al proveedor después de la comisión de su plan, y "Lo que recibirás" muestra además lo que paga el cliente (con la tarifa de servicio cuando esté activa). Después, anticipo en % o pesos enlazados.
     6. *Revisar y publicar* — resumen por paso con "Editar", casilla de confirmación y botón **"Enviar a revisión"** (si falta aprobar un permiso obligatorio) o **"Publicar"** (si no pide o ya están aprobados).
  3. Al terminar: **"¡Listo! Tu servicio está en revisión"** (o "ya está publicado"), con lo que sigue y los botones "Agregar otro servicio" y "Ver mis servicios".
  4. Un servicio ya creado se edita en **una sola página** (datos, permisos, tarifas y anticipo), sin el asistente. Si falta algo, la página baja hasta ese campo; el error se quita al corregirlo; el botón dice "Guardando…" y junto a él queda escrito si hay cambios sin guardar o a qué hora se guardó (23/12/2026).
- **Permisos para publicar** (nivel 2 de verificación, Figma · D04 · Precios y anticipo y "Permisos para publicar · variantes por categoría"). Cada categoría tiene su lista de requisitos, obligatorios u opcionales, y preguntas de sí o no que agregan requisitos:

  | Categoría | Siempre | Opcional (suma "Permisos verificados") | Si contesta que sí |
  |---|---|---|---|
  | Salones y jardines | Licencia de funcionamiento municipal (Ayuntamiento) · dictamen o visto bueno de Protección Civil con el aforo | Seguro de responsabilidad civil (obligatorio si Protección Civil lo pide por el aforo) | ¿Bebidas alcohólicas? → licencia de alcoholes |
  | Catering | Aviso de funcionamiento sanitario (COFEPRIS por Digipris o Secretaría de Salud de Nayarit) | Constancia del curso de manejo higiénico de alimentos (NOM-251-SSA1-2009) · Distintivo H | ¿Cocinas en un local propio? → licencia de funcionamiento del local · ¿Bebidas alcohólicas? → licencia de alcoholes |
  | Pastelería | Aviso de funcionamiento sanitario | Constancia del curso de manejo higiénico de alimentos | ¿Local o venta al público? → licencia de funcionamiento |
  | Espectáculos | — | Seguro de responsabilidad civil | ¿Pirotecnia o efectos especiales? → permiso de la Defensa (SEDENA) de quien la maneja y visto bueno de Protección Civil · ¿Juegos inflables o mecánicos? → visto bueno de Protección Civil y seguro de daños a terceros |
  | Mobiliario | — | Seguro de responsabilidad civil | — |
  | Decoración | — | — | ¿Chisperos, pirotecnia fría o fuego? → visto bueno de Protección Civil |
  | Fotografía y video | — | — | ¿Dron de más de 250 g? → registro ante la AFAC (NOM-107-SCT3-2019) |

  - Un permiso se sube una vez y sirve para todos los servicios a los que aplica: el sanitario, para todos los de comida; la licencia y Protección Civil, para todos los del **mismo lugar** (dos salones en dos direcciones llevan dos licencias).
  - El servicio se puede guardar como borrador; **se publica cuando administración aprueba los obligatorios** (RF-085). Mientras tanto, el catálogo lo muestra como "Permiso en revisión". Sin permisos obligatorios, se publica al guardar.
  - Estados de cada requisito: falta, en revisión, aprobado o requiere correcciones.
  - **Cómo se muestran los estados** (en todo el panel del proveedor): con una palabra ("Publicado", "En revisión", "Borrador", "Falta", "Subido", "Aprobado"), sin puntos de color, palomitas en círculo ni íconos decorativos. Solo lo que requiere atención se destaca: "En revisión" o "por revisar" con fondo beige y los errores ("Con error", "Requiere correcciones") en rojo. El avance del asistente es texto ("Paso 2 de 6 · Datos") con una barra segmentada.
  - La lista de requisitos **no se programa fija**: vive en una tabla que administración puede editar (categoría, documento, obligatorio u opcional, pregunta que lo activa y estado o municipio donde aplica), para ajustarla a lo que diga el abogado y al crecer a otras ciudades.
  - Los requisitos de esta tabla son una propuesta: **hay que confirmarlos con un abogado y en el Ayuntamiento de Tepic** antes del lanzamiento.
- **Paquetes con otros servicios del negocio** (decisión del 02/12/2026): en "Precios y anticipo" el proveedor marca qué otros servicios suyos se pueden apartar junto con este y el descuento (1 % a 30 % sobre la suma). Al cliente se le sugiere "Apártalo junto con… y ahorra 10 %"; el descuento sale de lo que recibe el proveedor. **Cómo se aparta (21/12/2026):** el cliente los suma en la pantalla de apartar y quedan en **una sola reserva**, con un total, un anticipo y un saldo (con las reglas del servicio que abrió); se cancela o cambia de fecha completa, así nadie cancela una parte y se queda con el descuento. Cada servicio ocupa su propio calendario; si uno está ocupado, no se puede sumar. Con varios servicios, cada uno lleva su descuento y el principal el mayor. El descuento queda fijo al apartar. En el Armador (RF-027) todavía no se aplica.
- Mejora futura: espacios compartidos entre servicios.

#### RF-063 — Gestión de precios

*Configurar la estructura de precios de forma flexible.*

- Precio fijo, por persona, por hora, por día.
- Precios diferenciados por temporada (alta, media, baja).
- Precios diferenciados por día de la semana.
- Renta de varios días seguidos y su descuento opcional (RF-126).
- **Cargos extra con precio fijo** ("Hora extra, $800", "Mesero, $500"): el proveedor escribe hasta 20 por servicio, con su precio y cuántos se pueden agregar por reserva. El cliente los agrega en la página del servicio o al apartar y se suman al total, al anticipo y a la comisión. No llevan el descuento por paquete ni por varios días, no alargan el horario apartado y, en una renta de varios días, se cobran una vez. La reserva guarda el nombre y el precio de ese día. Lo que se hace a la medida se acuerda por el chat (RF-042). En el Armador (RF-027) todavía no se pueden agregar.
- Anticipo para apartar: el proveedor lo escribe en **porcentaje o en pesos**, en dos campos enlazados (al cambiar uno, el otro se recalcula). Se guarda el porcentaje (20 % a 50 %, mínimo $500) y se aplica a cada tarifa; los pesos se calculan sobre el precio base. La pantalla muestra si cumple la regla y cuánto pagaría el cliente en cada tarifa; fuera de la regla no se guarda.
- Interruptor "Exigir el anticipo para apartar" (encendido por defecto): apagado, el cliente aparta sin pagar y tiene 24 horas para pagar el anticipo.
- Cada servicio puede tener su propio anticipo; si no, usa el del negocio. La pantalla muestra lo que verá el cliente y lo que recibirá el proveedor después de la comisión (7 % o 4 % con Premium).

### 4.3 Calendario y disponibilidad

#### RF-064 — Calendario de disponibilidad

*Herramienta principal para marcar cuándo está disponible el negocio.*

- Vista mensual, semanal, diaria.
- Bloquear días completos o turnos específicos.
- Bloquear días recurrentes (ej: cerrado los lunes).
- Vacaciones o cierres temporales.
- Confirmación visual clara al cambiar disponibilidad.

#### RF-065 — Sincronización con Google Calendar

*Sincronizar el calendario de ORGANICE con Google Calendar del proveedor.*

- Sincronización bidireccional (eventos externos bloquean automáticamente).
- Autorización OAuth con Google.
- Frecuencia de sincronización configurable.

#### RF-066 — Sincronización con otros calendarios

*Soporte para Outlook, Apple Calendar y otros.*

- Estándar iCal para máxima compatibilidad.

#### RF-067 — Múltiples turnos por día

*Permitir 2-3 turnos diferentes en el mismo día (típico en salones).*

- **Horarios fijos** (decisión del 15/12/2026): en el paso *Precios y anticipo*, "¿En qué horarios rentas?" ("trabajas" si no es salón), el proveedor da de alta hasta 6 horarios. Cada uno lleva:
  - Nombre de una lista fija: **Mañana, Tarde, Noche, Día completo** u **Otro**, que él escribe. No se repiten dentro del negocio.
  - Hora de inicio y hora de fin (por ejemplo, entrega el salón a las 15:00 y se lo regresan a las 02:00). La duración se calcula sola; si la hora de fin no va después de la de inicio, termina al día siguiente.
- El cliente elige al apartar uno de los horarios que el proveedor dio de alta; no puede pedir otra hora.
- Si dos horarios se enciman, al apartarse uno se cierra el otro (RF-068).
- Los horarios son de todo el negocio. Al aprobarse nace con dos, Mañana (10:00 a 15:00) y Noche (18:00 a 01:00), que puede cambiar. Siempre queda al menos uno, y uno ya usado en una reserva no se borra, solo se le cambian las horas. Las reservas hechas conservan las suyas.
- En un salón que cobra por evento no se piden "Horas que incluye": las dan sus horarios.
- **Por hora, el cliente pone la hora** (decisión del 15/12/2026; pendiente de programar): el proveedor fija cuántas horas renta (por ejemplo, 8) y el cliente elige a qué hora empieza; la hora de fin se calcula sola y el proveedor se adapta a ese horario. Mientras se programa, quien cobra por hora usa también los horarios fijos y el precio se multiplica por las horas del que elija el cliente. Por definir: entre qué horas puede empezar el cliente, cuánto tiempo se deja entre un evento y otro, y si el proveedor puede limitarse a un evento al día.
- Precios diferenciados por turno (pendiente de programar).

#### RF-068 — Prevención de doble reserva

*El sistema NUNCA permite dos reservas confirmadas en el mismo horario.*

- Bloqueo automático al confirmar una reserva.
- Lock temporal (15 minutos) al iniciar proceso de reserva.
- Como la confirmación es instantánea, la fecha se bloquea en el mismo momento en que se crea la reserva.
- Manejo de concurrencia en base de datos.

### 4.4 Gestión de reservas del proveedor

#### RF-069 — Panel de reservas entrantes

*Dashboard con todas las reservas por atender.*

- Vista de: confirmadas (con cuenta regresiva de la ventana de 24 h para cancelar sin penalización), canceladas, pagadas, completadas.
- Filtros por fecha, estado, categoría.
- Detalles de cada reserva: cliente, fecha, monto, notas.
- Botones de acción: cancelar (según RF-070 y RF-121), contactar cliente.

#### RF-070 — Reserva confirmada al instante y ventana de cancelación

*La reserva se confirma sola si la fecha está libre; el proveedor tiene 24 horas para cancelar sin penalización.*

- Si la fecha y el turno del proveedor están libres, la reserva queda "Confirmada" al instante, con bloqueo de calendario automático.
- Notificación inmediata al proveedor por todos sus canales al recibir una reserva nueva.
- Durante las 24 horas siguientes a la confirmación, el proveedor puede cancelar sin penalización. Para cancelar debe dar un motivo obligatorio.
- Pasadas las 24 horas, cancelar tiene penalización (ver RF-121).
- Cuando el proveedor cancela: reembolso del 100% al usuario, notificación inmediata y sugerencia de proveedores similares disponibles en esa fecha.
- En el lanzamiento la reserva instantánea es obligatoria para todos los proveedores. Una modalidad opcional "con aprobación" queda como mejora futura, si los salones la piden.
- Como la reserva se confirma sin intervención del proveedor, el calendario debe estar al día: bloqueo manual o sincronización con Google Calendar (RF-065).

#### RF-071 — Ver detalles del cliente

*Información del cliente que hizo la reserva.*

- Nombre (completo cuando ya pagó el anticipo). Su teléfono y su correo no se muestran nunca: se le escribe por el chat (RF-039).
- Historial en la plataforma: desde cuándo tiene cuenta y cuántos eventos ha completado. Se ve desde que aparta; sin eventos dice "Cliente nuevo".
- Notas del cliente sobre la reserva.
- Calificación promedio del cliente dada por otros proveedores, por tema (pagos, trato y acuerdos), y sus comentarios, sin decir qué negocio los escribió. Solo con el anticipo pagado (ver RF-120).
- Datos de facturación si los requiere.

#### RF-072 — Modificar reserva existente

*Ajustar detalles de una reserva ya confirmada.*

- Modificar hora, cantidad de invitados, notas.
- Requiere aprobación del cliente si cambia condiciones importantes.
- Registro de cambios (audit trail).

#### RF-120 — Calificar al cliente

*Después del evento, el proveedor califica al cliente, como en Uber o Airbnb.*

- Solicitud automática al proveedor 1 día después del evento (por email y push), solo para reservas completadas.
- Calificación de 1-5 estrellas.
- Categorías: puntualidad en pagos, trato y respeto, cumplimiento de acuerdos (horarios, número de invitados, cuidado del lugar).
- Comentario opcional (máximo 300 caracteres).
- La calificación la ven el proveedor que la escribió, los proveedores a quienes ese cliente ya les pagó un anticipo (en RF-071) y administración; nunca es pública. Los comentarios se enseñan sin el nombre del negocio, solo con el mes. El cliente ve en Mi perfil su promedio general, desde cuándo tiene cuenta y cuántos eventos lleva, no los comentarios ni quién lo calificó.
- Calificación "a ciegas": se publica al mismo tiempo que la reseña del usuario (RF-043), cuando ambos calificaron o a los 14 días.
- El cliente puede reportar una calificación injusta; administración la revisa en RF-093.
- Una calificación baja no bloquea automáticamente al cliente. Administración decide si suspende o advierte.

#### RF-121 — Cancelación del proveedor y penalizaciones

*Qué pasa cuando un proveedor cancela una reserva ya confirmada.*

- Dentro de las 24 horas posteriores a la confirmación: sin multa y sin pérdida de visibilidad por esa cancelación individual.
- Después de las 24 horas: multa y baja de visibilidad en la búsqueda. **Monto de la multa: 10% del precio de la reserva** (decisión del 10/12/2026), descontado de su siguiente pago. Un dueño puede ajustar el porcentaje en Configuración · Límites (de 0% a 50%).
- Se calcula la tasa de cancelación de cada proveedor (todas las cancelaciones, incluso las gratuitas). Si supera un umbral configurable (por definir), baja su posición en el ranking.
- La tasa de cancelación se usa internamente para el ranking, nunca como etiqueta pública (mismo criterio que la tasa de cierre).
- Cancelaciones repetidas pueden llevar a advertencia o suspensión, decididas por Soporte. La multa la aplica Finanzas (RF-122).
- Toda cancelación del proveedor genera reembolso del 100% al usuario y queda en el registro de auditoría.

#### RF-126 — Rentar varios días seguidos

*Apartar un servicio por varios días seguidos, como una sola renta (decisión de Ricardo, 16/12/2026).*

Para expos, ferias, convenciones o bodas de fin de semana, donde el montaje se queda puesto.

- **El proveedor lo decide por servicio** (sección "Rentar varios días seguidos", junto a precios y anticipo): si lo permite y hasta cuántos días (2 a 30). Por defecto, un solo día.
- **Descuento opcional**: un porcentaje (1 % a 50 %) desde cierto número de días, por ejemplo 10 % desde 3 días. Sin descuento, el precio es la suma de los días.
- **El precio es la suma de los días**, cada uno con su tarifa (temporada, fin de semana…), menos el descuento si aplica. El descuento queda guardado en la reserva: cambiarlo después no toca lo ya apartado.
- **El cliente elige el primer día y el turno, y después el último día.** Solo se ofrecen los días seguidos que siguen libres y abiertos, y cada opción muestra su total. Antes de apartar ve el desglose: suma de los días, descuento, total, anticipo y saldo.
- **El lugar queda ocupado todo el tiempo**: desde el inicio del turno elegido el primer día hasta el final de ese turno el último, también las noches de en medio, para dejar el montaje puesto. Nadie más puede apartar en medio, y un cierre del proveedor en cualquiera de esos días impide la renta.
- **Es una sola renta**: un folio, un anticipo (el porcentaje del proveedor sobre el total, mínimo $500), un saldo que vence los días que fijó el proveedor antes del primer día (regla P05) y una sola calificación. Si el primer día ya está dentro de ese plazo, se paga el total al apartar.
- **Se cancela o cambia de fecha completa** (RF-037, RF-038): al reprogramar se elige el nuevo primer día y se revisa que todos los días sigan libres. La cancelación y la multa del proveedor (RF-121) se calculan sobre el total.
- **Reserva instantánea**, igual que un solo día (RF-070): sin aprobación del proveedor.
- El proveedor ve en sus reservas y en su calendario cuántos días son y del cuándo al cuándo.

#### RF-127 — Perfil público del negocio

*Una página por negocio (la marca), con todo lo que ofrece (decisión de Ricardo, 22/12/2026).*

- **Se arma sola** con lo que el proveedor llena en "Mi negocio" (RF-059): logo, portada, nombre, descripción, historia, año en que empezó y zona. No hay nada extra que editar.
- **Cómo se llega:** tocando el nombre del negocio en cualquiera de sus servicios, desde el buscador (RF-015) o con el enlace que comparte el proveedor (`/negocio/<nombre>`).
- **Qué se ve:** sus categorías y su municipio, "Negocio verificado", desde qué año trabaja, sus servicios publicados con su precio, y sus reseñas juntas, cada una con el servicio del que habla y la respuesta del proveedor. Se puede guardar en favoritos y compartir. El botón para escribirle llega con el chat (RF-039).
- **La fecha se conserva:** si el cliente buscaba un día, el perfil dice qué servicios están libres ese día y cuáles ocupados; también puede elegir o quitar la fecha ahí. Desde el Armador se conserva la fiesta.
- **Se aparta igual que siempre:** cada servicio lleva a su página, donde se eligen la fecha y el turno.
- **Sin huecos:** sin logo salen sus iniciales, sin portada sale la mejor foto de sus servicios, y sin reseñas dice "Nuevo en ORGANICE" en lugar de cero reseñas.
- **Nunca enseña** teléfono, WhatsApp, correo ni redes, la dirección (la de los salones sale en cada servicio, RF-020), ni cancelaciones o tasas internas. Si un texto escrito antes de esta regla lleva un dato de contacto, sale tapado.
- **Cuándo existe:** el negocio está aprobado y tiene al menos un servicio publicado. Si se suspende o apaga todos sus servicios, desaparece. Su dueño siempre lo puede ver, con un aviso de que aún no es público o de que su logo o portada están por aprobar.
- **En la computadora:** a la izquierda, siempre a la vista, una ficha con quién es, su calificación y la fecha de la fiesta; a la derecha, sus fotos (la portada y las que no salen ya en sus servicios), sus servicios en renglones con el precio, su historia y sus reseñas. "Ver las fotos" abre todas, por servicio.
- En el teléfono lleva su propio diseño.
- Más adelante: seguir a un negocio y videos.

#### RF-125 — Equipo del evento (coordinación entre proveedores)

*Los proveedores de una misma fiesta se ven entre sí y se coordinan, para que el cliente haga lo menos posible.*

Hoy el cliente es el mensajero entre el salón, el banquete y el DJ (a qué hora llegan, dónde se conectan, cuántas mesas hay). Con esto se ponen de acuerdo entre ellos.

**Etapa 1 · Lista "Equipo del evento"** (lo mínimo útil; va con las reservas del proveedor, bloque B3)

- En el detalle de cada reserva, el proveedor ve a los demás proveedores de esa misma fiesta: nombre del negocio, qué hace (salón, banquete, DJ…), su turno y su horario.
- También ve dónde es la fiesta (el salón, si ya hay uno apartado) y cuántos invitados son.
- Botón para escribirle a cada uno por el chat de ORGANICE (RF-039). *Se agrega con el bloque A5, cuando exista el chat.*
- Solo aparece cuando la fiesta tiene más de un proveedor.

**Etapa 2 · Chat del evento** (con el bloque A5)

- Un solo chat de grupo por fiesta, con todos sus proveedores y el cliente.
- El cliente puede leerlo y opinar, pero no necesita estar al pendiente.

**Etapa 3 · Programa del día** (con el bloque A5)

- Línea de tiempo compartida de la fiesta ("4:00 montaje de mobiliario, 5:00 llega el banquete, 7:00 prueba de sonido").
- Cada proveedor anota lo suyo; el cliente solo lo aprueba.

**Reglas**

- Solo cuentan las reservas confirmadas: un proveedor aparece para los demás cuando su reserva ya está apartada, no mientras el cliente apenas arma la fiesta. Si se cancela, deja de aparecer.
- Nunca se ven los precios de los otros proveedores ni lo que pagó el cliente.
- Del cliente, los demás ven lo mismo que ya ven en su propia reserva; nada extra.
- El cliente decide: en su evento hay un interruptor "Dejar que mis proveedores se coordinen entre ellos", **encendido por defecto** y que puede apagar cuando quiera.
- Entre proveedores solo hay chat interno; no se muestran teléfonos ni correos, para que la coordinación quede en ORGANICE (mismo criterio que RF-020 y RF-042).

### 4.5 Ingresos y pagos al proveedor

#### RF-073 — Dashboard financiero

*Vista de ingresos, comisiones y pagos pendientes.*

- Total facturado en el mes, año.
- Comisiones cobradas por ORGANICE.
- Ingreso neto (después de comisión).
- Próximos pagos a recibir.
- Gráficas comparativas mes a mes.

#### RF-074 — Configuración de cuenta bancaria

*Datos para recibir los depósitos de la pasarela de pagos.*

- CLABE interbancaria.
- Banco y titular.
- Validación con SAT (RFC vs titular).
- Verificación con depósito de prueba de $1 MXN.

#### RF-075 — Retiros y pagos automáticos

*El proveedor recibe su parte después del evento, sin que ORGANICE retenga el dinero.*

- La pasarela divide cada pago en el momento del cobro: la parte del proveedor y la comisión de ORGANICE quedan separadas. ORGANICE no custodia el dinero del proveedor.
- Pago diferido: la pasarela libera la parte del proveedor entre 24 y 48 horas después del evento.
- Depósito semanal (viernes) o quincenal, a elección del proveedor, configurado como calendario de pagos de su cuenta en la pasarela.
- Comprobante de depósito por email.
- Historial completo de pagos.

#### RF-076 — Sistema de reclamaciones

*Reportar problemas con pagos pendientes.*

- Formulario para reclamar pagos no recibidos.
- Notificación al equipo ORGANICE; las atiende Finanzas (RF-122).
- SLA de respuesta: 24 horas hábiles.

### 4.6 Analíticas del proveedor

#### RF-077 — Estadísticas básicas

*Métricas clave del negocio dentro de ORGANICE.*

- Visualizaciones de perfil (semana, mes, año).
- Tasa de conversión (visitas → reservas).
- Ingresos por mes.
- Categorías de eventos más solicitadas.
- Días/horas con más demanda.

#### RF-078 — Estadísticas avanzadas (Premium)

*Analytics profundos solo para proveedores Premium.*

- Comparativa con promedio de la categoría.
- Análisis de reseñas (sentiment analysis).
- Origen del tráfico (búsqueda, favoritos, referencias).
- Recomendaciones automáticas de mejora.

### 4.7 Planes y suscripciones del proveedor

#### RF-079 — Plan Gratuito

*El plan base con funcionalidades limitadas.*

- Comisión: 7% por reserva.
- Máximo 5 fotos.
- Perfil básico sin destacar.
- Sin analíticas avanzadas.
- Soporte por email.

#### RF-080 — Plan Premium

> **Pospuesto** (decisión del 02/12/2026): por ahora no hay plan Premium; todos pagan la comisión general y a los fundadores administración les fija una propia (RF-095). Este requisito, RF-086 y RF-092 se retoman después.

*Suscripción mensual con beneficios adicionales.*

- Precio: $399 MXN/mes (dinámico según modelo).
- Comisión reducida: 4% por reserva.
- Fotos ilimitadas.
- Badge de "Verificado Premium".
- Aparición destacada en búsquedas.
- Analíticas avanzadas.
- Soporte prioritario por WhatsApp.
- Facturación mensual automática.

#### RF-081 — Cambio de plan

*Upgrade o downgrade entre planes.*

- Cambio inmediato con prorateo del cobro.
- Al hacer downgrade, se aplica al siguiente ciclo.

---

## 5. Módulo de Administración (Backoffice)

Panel interno para el equipo de ORGANICE para operar y supervisar la plataforma. Cada requisito dice qué rol lo hace (**Rol:**); el permiso se revisa en la base de datos, no solo en la pantalla (RF-122). El dueño puede hacer todo lo de esta sección.

### 5.1 Gestión de usuarios

#### RF-082 — Listado y búsqueda de usuarios

*Ver, filtrar y buscar todos los usuarios de la plataforma.*

**Rol:** Soporte. Finanzas ve la lista con nombre, correo y RFC, sin teléfono.

- Tabla con filtros: rol (usuario/proveedor), estado (activo/suspendido), fecha de registro.
- Búsqueda por nombre, email, teléfono.
- Exportación en Excel/CSV.

#### RF-083 — Ver detalle de usuario

*Perfil completo de cualquier usuario para el admin.*

**Rol:** Soporte, sin montos: del historial de pagos ve solo el estado (pagado, pendiente, reembolsado). Los montos los ven Finanzas y el dueño. *Propuesta, por confirmar.*

- Datos personales.
- Historial de reservas.
- Historial de pagos.
- Reseñas escritas.
- Reportes recibidos.

#### RF-084 — Suspender / bloquear usuario

*Deshabilitar acceso de un usuario problemático.*

**Rol:** Soporte suspende por un tiempo; el bloqueo permanente es solo del dueño. *Propuesta, por confirmar.*

- Suspensión temporal (con fecha de fin).
- Bloqueo permanente.
- Motivo obligatorio.
- Notificación por email al usuario suspendido.
- Registro de auditoría.

### 5.2 Gestión de proveedores

#### RF-085 — Aprobación de proveedores nuevos

*Revisar y aprobar solicitudes de registro de proveedores.*

**Rol:** Soporte. Abre los documentos de identidad, fiscales y permisos. Finanzas solo ve la constancia de situación fiscal.

- Dos colas: **solicitudes de negocio** (documentos del nivel 1) y **permisos de servicios** (nivel 2, por servicio o lugar).
- Vista de documentos subidos (solo administración y el dueño los abren).
- Botones: aprobar, rechazar (con motivo), solicitar más info (correcciones), por solicitud y por cada documento.
- Aprobar un negocio crea la notificación "¡Tu negocio fue aprobado!" (RF-056); aprobar los permisos obligatorios de un servicio lo publica y lo avisa.
- **Servicio aprobado** (cambio del 16/12/2026): al iniciar sesión se entra al Inicio de ORGANICE, como siempre. Con un aviso sin ver, al pasar a modo proveedor (o al picar el aviso en la campana) se abre "Servicios" con "¡Tu servicio fue aprobado!" en una ventana chica con confeti; si le aprobaron varios, salen todos en una sola.
- La lista de permisos por revisar va agrupada por negocio (primero el que lleva más tiempo esperando) y, dentro, por servicio. Cada negocio se abre y se cierra, con buscador y filtro de obligatorios y opcionales; el documento se ve en medio, la decisión va a la derecha y, al decidir, se pasa al siguiente.
- **Solicitudes usa el mismo formato que Permisos** (15/12/2026): cada negocio se abre en la cola con sus documentos. Cada documento se marca "Está bien" o "Por corregir" y se pasa al siguiente; con todos marcados se aprueba, se piden correcciones o se rechaza. Con algo por corregir o sin documentos no se puede aprobar. Se puede rechazar sin terminar, con motivo.
- **Comprobación sin costo** (15/12/2026, decisión de Ricardo: no se paga un servicio de validación):
  - El proveedor escribe, al subir cada permiso, el folio, a nombre de quién está y cuándo vence (o que no vence). Si no lo hizo, lo captura el equipo al revisar. Estos datos no detienen la publicación, pero lo vencido no se puede enviar ni aprobar.
  - El sistema dice si está vigente, si el nombre coincide con el negocio o su dueño, si otro negocio usó el mismo folio y a dónde lleva el código QR. Solo se enlazan páginas oficiales (`gob.mx` e `ine.mx`).
  - Solicitudes y Permisos enseñan 15 negocios por página, con flechas ("1 a 15 de 100"); al decidir, se pasa sola a la página del siguiente. Los documentos solo se bajan al abrir cada negocio.
  - En los documentos del negocio, la INE se lee sola al abrirla, en la computadora de quien revisa: compara el nombre con el dueño, dice si sigue vigente y deja en cajas de texto, editables y con botón "Copiar", el nombre, el vencimiento (al corregirlos se vuelven a comparar) y los números que pide la página del INE (CIC e identificador del ciudadano; OCR y clave de elector en los modelos anteriores). Reconoce los modelos D a J y, del pasaporte, el nombre y el vencimiento. Es una sugerencia: si la foto es borrosa se escriben a mano. La consulta en la página del INE pide captcha y la hace la persona. También lee la CURP, para copiarla en la consulta oficial gratuita (https://www.gob.mx/curp/), que contesta con el nombre completo, y avisa si la CURP no cuadra con su dígito de control, con la clave de elector (nacimiento y sexo) o con las iniciales del nombre. Consultarla sola requiere contratar un servicio de paga: por decidir. Del comprobante de domicilio se escribe la fecha (menos de 3 meses). Nada de esto se guarda ni se manda, y no prueba que el documento sea auténtico.
  - Una marca se puede cambiar en cualquier momento, también la de un documento o negocio ya aprobado. Marcar no avisa a nadie: al proveedor le llega el aviso cuando el equipo pica "Pedir correcciones", y la pantalla lo dice. En Solicitudes, cada documento por corregir lleva su propia nota debajo de los botones ("¿Qué tiene que corregir?", obligatoria); se mandan juntas y el proveedor ve cada una en su documento. La decisión de la solicitud completa (Aprobar, Pedir correcciones o Rechazar) va fija debajo de la lista de documentos: no cambia de lugar al pasar de uno a otro y dice qué falta. En celular va al final del documento. Si el negocio ya estaba aprobado se confirma antes, porque mientras corrige sus servicios dejan de verse y no entra a su panel ni a sus reservas. El proveedor no puede volver a enviar hasta cambiar lo marcado por corregir.
  - La constancia fiscal se consulta sola en el SAT: se lee su QR y el servidor (función `constancia-sat`) abre esa página pública y regresa solo nombre, RFC y situación, que se comparan con el negocio. No se guarda nada. No es una API oficial: si el QR no se lee, se copian el idCIF y el RFC del documento y se consulta igual con "Verificar en el SAT"; si el SAT no contesta, se puede reintentar o abrir su página. Falta que un abogado confirme este uso y que el aviso de privacidad lo mencione.
  - **Video del rostro** (16/12/2026): en Solicitudes se ve el video y, con la identificación, el sistema dice "Parece la misma persona", "No es claro, compáralas tú" o "No se parecen", si hizo los movimientos que se le pidieron y si la cara fue la misma todo el tiempo. La comparación se hace en el navegador de quien revisa: las caras no se mandan a otra empresa ni se guarda el resultado. El video se baja y se empieza a comparar al abrir el negocio, en un proceso aparte (Mediabunny, face-api para encontrar la cara y SFace para compararla), para que esté listo al seleccionarlo y la página no se trabe; se suelta de la memoria al cambiar de negocio. Para comparar endereza las caras, les quita el color de la luz y lo lavado de la foto, y usa siete momentos del video. Junta los siete momentos, derechos y en espejo, en una sola comparación. Se midió con 87 retratos públicos de 30 personas, degradados como credencial: reconoce a la misma persona en 157 de 171 parejas (antes 131) y confunde a otra en 5 de 5,247. Falta medirla con identificaciones reales (detalle en `lectura/modelos/LEEME.md`). Es una ayuda y se puede equivocar; nunca aprueba ni rechaza sola.
  - Nada de esto prueba que un documento sea auténtico: decide una persona. Las licencias municipales y los dictámenes de Protección Civil se confirman con la dependencia.
- **Un negocio en Administración · Negocios** (16/12/2026): se abre ahí mismo, sin pasar a Solicitudes, con tres pestañas. *Servicios* (la primera si ya está aprobado): tarjetas con foto, precio, capacidad y estado; cada una abre el servicio con sus fotos, datos, qué incluye y permisos. *Documentos y permisos*: la revisión (la primera si falta aprobarlo). *Datos y notas*: dueño, contacto, salud del negocio y notas del equipo.
- Edición de la tabla de requisitos por categoría (RF-062).
- Cada decisión queda en la bitácora.
- Envío automático de email según decisión.


> **Programado (02/12/2026):** Administración · **Solicitudes** (por revisar y esperando correcciones), **Permisos** (por revisar) y **Negocios** (con su comisión). En cada negocio se ven sus datos, sus documentos (se abren en otra pestaña) y se marca cada uno "Bien" o "Por corregir"; la decisión es aprobar, pedir correcciones o rechazar, con una nota que ve el proveedor en su solicitud. Cada permiso se aprueba o se le pide corrección con nota; al aprobar los obligatorios, el servicio se publica solo. Cada decisión le avisa al proveedor y queda en la bitácora.
#### RF-086 — Verificación premium

*Proceso de verificación exhaustiva para el badge premium.*

**Rol:** Soporte (pospuesto junto con el plan Premium).

- Checklist de requisitos: documentos, visita física, referencias.
- Historial de reseñas.
- Aprobación del badge.

### 5.3 Gestión de reservas

#### RF-087 — Vista global de reservas

*Todas las reservas de la plataforma en un solo lugar.*

**Rol:** Soporte ve todas las reservas sin montos; Finanzas ve sus montos, comisiones y estado de pago.

- Filtros por: estado, fecha, categoría, proveedor, cliente.
- Estadísticas: reservas del día, semana, mes.
- Alertas de reservas en disputa.

#### RF-088 — Resolución de disputas

*Sistema para arbitrar problemas entre usuario y proveedor.*

**Rol:** Soporte arbitra y lee los chats de la disputa. Si la decisión lleva dinero, la pasa a Finanzas para el reembolso (RF-089). Finanzas no lee chats. *Propuesta, por confirmar.*

- Formulario para reportar disputa (ambas partes).
- Panel del admin con evidencias (chats, fotos, documentos).
- Decisión: reembolso total, parcial, o resolución a favor del proveedor.
- Registro completo de la disputa.

#### RF-089 — Reembolsos manuales

*Procesar reembolsos por casos especiales.*

**Rol:** Soporte lo solicita con monto y motivo; Finanzas lo ejecuta en la pasarela. El dueño puede hacer los dos pasos. *Propuesta, por confirmar.*

- Botón "Reembolso manual" en cada reserva.
- Monto configurable.
- Motivo obligatorio.
- Integración con Stripe/Conekta para procesar.

### 5.4 Gestión financiera

#### RF-090 — Dashboard financiero global

*Vista de ingresos totales, comisiones, pagos a proveedores.*

**Rol:** Finanzas.

- GMV total (Gross Merchandise Value).
- Comisiones cobradas.
- Costo pasarela.
- Utilidad neta.
- Gráficas de tendencia.

#### RF-091 — Reportes financieros

*Generación de reportes exportables.*

**Rol:** Finanzas. El contador externo no necesita cuenta: recibe estos reportes (RF-119). Si se le da acceso, es Finanzas en solo lectura (RF-122).

- Reporte mensual de ingresos.
- Reporte de pagos a proveedores.
- Reporte de reembolsos.
- Exportación en Excel y PDF.
- Envío automático mensual por email.

#### RF-092 — Facturación a proveedores premium

*Cobro automático mensual del Plan Premium.*

**Rol:** Finanzas (pospuesto junto con el plan Premium).

- Cargo recurrente a la tarjeta guardada del proveedor.
- Emisión de CFDI automática.
- Manejo de fallas de cobro (3 intentos + suspensión).

### 5.5 Moderación de contenido

#### RF-093 — Moderación de reseñas

*Revisar y aprobar reseñas reportadas.*

**Rol:** Soporte.

- Cola de reseñas reportadas, incluidas las calificaciones de proveedores a clientes (RF-120).
- Ver contexto: reserva, comunicación previa, historial del usuario.
- Acciones: mantener, editar, eliminar.

#### RF-094 — Moderación de contenido de proveedores

*Revisar fotos y descripciones de proveedores.*

**Rol:** Soporte.

- **Cola de fotos** (`/admin/fotos`, en el grupo Negocios del menú, 16/12/2026). También se abre desde el Inicio del dueño, la Bandeja de Soporte y la ficha del negocio. Aquí van las fotos que se agregan a un servicio ya publicado y las del negocio. Las de un **servicio nuevo** se revisan en Permisos, como un renglón "Fotos" junto a sus documentos, para decidir todo en un solo lugar (`admin_fotos` las marca con `primera`, migración `20261221000002`). Un servicio que no pide permisos se publica al momento, así que sus fotos van en Fotos. Va agrupada por negocio y servicio, la más antigua primero. Se aprueban o rechazan las marcadas (todas al inicio); rechazar pide motivo. Se avisa al proveedor y queda en la bitácora.
- Una foto aprobada no se puede cambiar por otra: hay que subir una nueva, que vuelve a revisión.
- Detección automática de contenido inapropiado (pendiente).
- Cola de revisión de descripciones (pendiente).
- Solicitud de cambio al proveedor.

### 5.6 Configuración de plataforma

#### RF-095 — Configuración general

*Ajustes globales del sistema.*

**Rol:** solo el dueño, incluida la comisión de fundadores. *Propuesta, por confirmar.*

- Comisión por defecto: 7 % al proveedor (no hay plan Premium por ahora).
- Tarifa de servicio al usuario (activable): 3%. Arranca en 0% durante la beta cerrada y se activa en el lanzamiento público. Se muestra como "Tarifa de servicio ORGANICE" en el resumen de pago.
- Comisión general (7 %) y **comisión propia por negocio** para proveedores fundadores: se pone a mano en Administración · Negocios (de 0 % a la general), con motivo, y queda en la bitácora.
- Precio del Plan Premium (pospuesto).
- Políticas de cancelación por defecto.
- Datos de contacto de soporte.

#### RF-096 — Gestión de categorías

*Añadir, editar o eliminar categorías y sub-categorías.*

**Rol:** Soporte.

- Estructura jerárquica.
- Iconos y colores por categoría.
- Reasignación de proveedores existentes.

#### RF-097 — Cupones y promociones

*Crear códigos de descuento para usuarios.*

**Rol:** Finanzas crea y desactiva cupones; Soporte y el dueño ven los activos.

- Descuento fijo o porcentual.
- Validez limitada (fechas, número de usos).
- Aplicable a categorías o proveedores específicos.
- Reporte de uso de cupones.

#### RF-098 — Gestión de banners y contenido de homepage

*Editar el contenido destacado en la página principal.*

**Rol:** Soporte.

- Banners promocionales.
- Proveedores destacados.
- Categorías promocionadas.
- Programación por fechas.

### 5.7 Reportes y analíticas

#### RF-099 — Analíticas generales

*Métricas clave del negocio.*

**Rol:** las métricas de uso las ve todo el equipo; las de dinero (ticket promedio, ingresos) solo Finanzas y el dueño.

- Usuarios registrados totales / activos.
- Proveedores totales / activos.
- Reservas por período.
- Ticket promedio.
- Tasa de conversión de visitantes a reservas.
- Churn rate de proveedores.

#### RF-100 — Integración con Google Analytics

*Tracking del comportamiento del usuario.*

**Rol:** el dueño la configura; todo el equipo ve los informes.

- Eventos personalizados.
- Embudos de conversión.
- Origen del tráfico.

### 5.8 Equipo interno

#### RF-122 — Roles y permisos internos

*Qué puede hacer cada persona del equipo de ORGANICE.*

- Tres roles: **Dueño**, **Soporte** y **Finanzas** (ver 1.3). Reemplazan al rol único de administrador.
- Cada rol es una lista de permisos (por ejemplo `ver_dinero`, `reembolsar`, `aprobar_negocios`, `leer_disputas`, `gestionar_equipo`). Las funciones de la base revisan el permiso y, sin él, responden error: esconder el botón no basta.
- Una persona puede tener más de un rol (por ejemplo Soporte y Finanzas) solo si un dueño se los da.
- Finanzas puede darse en **solo lectura**, por ejemplo para el contador: ve todo lo de dinero pero no ejecuta reembolsos, multas ni cupones.
- Nadie se da un rol a sí mismo. El rol de dueño no se da ni se quita desde la app: solo directo en la base, de acuerdo los dos dueños.
- Las cuentas del equipo no tienen modo cliente ni modo proveedor; para eso cada persona usa su cuenta personal.
- La sesión del equipo dura menos que la de los clientes: se cierra sola tras 1 hora sin uso (en cualquier pestaña del panel) y la pantalla de entrada dice por qué. Decisión de Ricardo del 05/12/2026.
- El panel vive en su propia dirección, `admin.organice.mx`, con su propio inicio de sesión (29/12/2026). Ahí no se abre nada de clientes ni de proveedores, y una cuenta que no es del equipo no entra. Si alguien del equipo inicia sesión en la app, se le manda a esa dirección. Falta el acceso previo de Cloudflare que solo deja pasar los correos del equipo.

**Qué hace cada rol** (*propuesta, por confirmar*):

| Acción | Dueño | Soporte | Finanzas |
|---|---|---|---|
| Crear, cambiar de rol y suspender cuentas del equipo | Sí | No | No |
| Aprobar negocios y permisos (RF-085) | Sí | Sí | No |
| Ver documentos del proveedor | Sí | Sí | Solo la constancia fiscal |
| Suspender usuarios por un tiempo (RF-084; Soporte, hasta 30 días) | Sí | Sí | No |
| Bloquear para siempre (RF-084) | Sí | No | No |
| Leer chats con disputa y resolverla (RF-088) | Sí | Sí | No |
| Solicitar un reembolso (RF-089) | Sí | Sí | No |
| Ejecutar un reembolso (RF-089) | Sí | No | Sí |
| Aplicar multas a proveedores (RF-121) | Sí | No | Sí |
| Ver montos, comisiones, pagos y facturas | Sí | No | Sí |
| Reclamaciones de pagos (RF-076) | Sí | No | Sí |
| Cupones (RF-097) | Sí | Ver | Sí |
| Moderar reseñas y contenido (RF-093, RF-094) | Sí | Sí | No |
| Categorías, banners y requisitos de permisos (RF-096, RF-098, RF-062) | Sí | Sí | No |
| Comisión general, de fundadores y tarifa de servicio (RF-095) | Sí | No | No |
| Teléfono y correo de clientes | Sí | Sí | Solo nombre, correo y RFC |
| Bitácora (RF-124) | Toda | No | Solo la de dinero |

#### RF-123 — Equipo

*Los dueños invitan y administran las cuentas del equipo.*

- Sección **Equipo** en el panel, solo para dueños: lista con nombre, correo, rol, estado y último acceso.
- **Invitar:** el dueño escribe un correo y elige el rol. La persona recibe un enlace que vence, pone su propia contraseña y activa la verificación en dos pasos antes de entrar. Nadie escribe contraseñas por otro.
- **Cambiar de rol** y **suspender** al instante; la sesión abierta de esa persona deja de servir.
- Quien sale del equipo se suspende, no se borra, para que la bitácora siga diciendo quién hizo qué.
- Reiniciar la verificación en dos pasos de alguien que perdió su dispositivo (RF-008).
- Cada acción queda en la bitácora.

#### RF-124 — Bitácora del equipo

*Los dueños ven qué hizo cada persona del equipo.*

- Lista de acciones del equipo (RF-112): quién, con qué rol, qué hizo, sobre qué y cuándo, con el antes y el después cuando aplica (por ejemplo, una comisión).
- Filtros por persona, rol, tipo de acción y fechas.
- Los dueños la ven completa; Finanzas solo las acciones de dinero.
- Nadie la edita ni la borra, ni los dueños.

---

## 6. Funcionalidades del Sistema (Backend)

Capacidades técnicas del sistema que no son visibles al usuario pero son críticas para el funcionamiento.

### 6.1 Notificaciones

#### RF-101 — Sistema de notificaciones por email

*Envío automatizado de emails para eventos importantes.*

- Integración con servicio SMTP (SendGrid, AWS SES, Mailgun).
- Templates responsivos personalizables.
- Colas de envío para manejar picos.
- Tracking de aperturas y clicks.

#### RF-102 — Notificaciones push

*Push notifications en app móvil y web.*

- Firebase Cloud Messaging (FCM) para móvil.
- Web Push Notifications para navegador.
- Preferencias de notificación por usuario.

#### RF-103 — Notificaciones por SMS

*Mensajes de texto para eventos críticos.*

- Integración con Twilio, Vonage o similar.
- Solo para eventos críticos (verificación, confirmación de reserva).
- Consideración de costos por mensaje.

#### RF-104 — Notificaciones por WhatsApp

*Envío automatizado por WhatsApp Business API.*

- Integración con WhatsApp Business API oficial.
- Templates aprobados por Meta.
- Usado para recordatorios y confirmaciones.

### 6.2 Integraciones de pago

#### RF-105 — Integración con Stripe

*Procesamiento de pagos con tarjeta.*

- Candidata a pasarela única de la primera versión. La elegida se decide comparando Stripe y Conekta en modo de prueba (pagos divididos, OXXO, SPEI, meses sin intereses y pago diferido); la otra se integra después con el mismo adaptador (ver ADR-004 de la Guía).
- Stripe Payment Intents API.
- Soporte 3D Secure (obligatorio en México).
- Webhooks para eventos de pago.
- Manejo de disputas y chargebacks.

#### RF-106 — Integración con Conekta

*Pasarela local mexicana con métodos alternativos.*

- Candidata a pasarela única de la primera versión (ver RF-105). Si no es la elegida, se integra después con el mismo adaptador.
- OXXO Pay.
- SPEI.
- Tarjetas.
- Meses sin intereses.
- Webhooks.

#### RF-107 — Sistema de reintentos de pago

*Manejo automático de pagos fallidos.*

- 3 reintentos automáticos con delay incremental.
- Notificación al usuario en cada fallo.
- Registro completo de intentos.

### 6.3 Seguridad

#### RF-108 — Encriptación de datos sensibles

*Protección de información privada.*

- HTTPS obligatorio en toda la plataforma (SSL/TLS).
- Cifrado en reposo de la base de datos (lo provee Supabase) y cifrado a nivel de campo para datos muy sensibles como RFC y CLABE.
- Hash de contraseñas delegado a Supabase Auth; no se implementa a mano.
- Tokens JWT emitidos y firmados por Supabase Auth.

#### RF-109 — Cumplimiento LFPDPPP (México)

*Requisitos legales de protección de datos personales.*

- Aviso de privacidad completo y aceptación explícita.
- Derecho ARCO (Acceso, Rectificación, Cancelación, Oposición).
- Registro de consentimientos.
- Portabilidad de datos.

#### RF-110 — Protección contra ataques

*Medidas contra amenazas comunes.*

- Protección CSRF en formularios.
- Protección XSS (escape de HTML).
- SQL Injection prevención (queries parametrizadas / ORM).
- Rate limiting en APIs.
- CAPTCHA en formularios sensibles (reCAPTCHA v3).

#### RF-111 — Backup automático

*Respaldos regulares para prevenir pérdida de datos.*

- Backup diario incremental de base de datos.
- Backup semanal completo.
- Retención: 30 días.
- Almacenamiento en ubicación separada del servidor principal (S3, Cloud Storage).
- Pruebas mensuales de restauración.

#### RF-112 — Auditoría y logs

*Registro de todas las acciones importantes.*

- Log de accesos y autenticaciones.
- Log de cambios en configuración.
- Log de operaciones financieras.
- Retención mínima: 12 meses.
- Búsqueda y filtrado de logs.
- Toda acción del equipo interno queda anotada con quién, qué rol tenía y cuándo. La leen los dueños (RF-124).

### 6.4 Performance y escalabilidad

#### RF-113 — Caché de datos frecuentes

*Almacenamiento en caché para respuestas rápidas.*

- Redis para caché en memoria.
- Caché de: catálogo de proveedores, categorías, resultados de búsqueda populares.
- Invalidación automática al actualizar datos.

#### RF-114 — CDN para archivos estáticos

*Distribución global de imágenes y archivos.*

- Cloudflare o AWS CloudFront.
- Optimización automática de imágenes.
- Compresión gzip/brotli.

#### RF-115 — Optimización de imágenes

*Reducción automática del tamaño de imágenes.*

- Compresión al subir sin perder calidad visible.
- Generación de múltiples tamaños (thumbnail, medium, large).
- Formato WebP para navegadores compatibles.
- Lazy loading.

#### RF-116 — Búsqueda con Elasticsearch

*Motor de búsqueda avanzado para grandes catálogos.*

- Búsqueda por texto completo con relevancia.
- Búsqueda con tolerancia a errores tipográficos.
- Filtros combinados sin degradar performance.
- Autocompletado.

### 6.5 APIs e integraciones

#### RF-117 — API REST pública documentada

*API para integraciones externas.*

- Documentación con Swagger/OpenAPI.
- Autenticación por API keys.
- Rate limiting.
- Versionado (v1, v2).

#### RF-118 — Webhooks para proveedores

*Notificaciones automáticas a sistemas externos.*

- El proveedor puede configurar URLs para recibir eventos.
- Eventos: nueva reserva, cancelación, pago recibido.
- Firma digital para verificar autenticidad.
- Reintentos automáticos ante fallos.

#### RF-119 — Integración con contabilidad (Contpaq, Aspel)

*Sincronización con sistemas contables mexicanos.*

- Exportación de reportes en formato compatible.
- Integración con Contpaq i Comercial.
- Sincronización de CFDIs.

---

## 7. Requerimientos No Funcionales

Características que definen CÓMO debe funcionar el sistema, no solo QUÉ debe hacer.

### 7.1 Performance

- Tiempo de carga inicial de página: menor a 3 segundos en conexión 4G.
- Tiempo de respuesta de búsquedas: menor a 1 segundo.
- Tiempo de respuesta de operaciones críticas (reserva): menor a 2 segundos.
- Uptime objetivo: 99.5% (permite ~3.6 horas de downtime al mes).

### 7.2 Escalabilidad

- Soportar mínimo 10,000 usuarios activos concurrentes.
- Manejar 1,000 reservas por día sin degradación.
- Base de datos preparada para 100,000+ proveedores potenciales.
- Arquitectura horizontal escalable (agregar servidores según demanda).

### 7.3 Compatibilidad

- Web: Chrome, Firefox, Safari, Edge (últimas 2 versiones).
- Móvil: iOS 14+ y Android 8+.
- Responsive design: adaptado a todas las pantallas desde 320px.
- Progressive Web App (PWA) para instalación desde navegador.

### 7.4 Accesibilidad

- Cumplimiento WCAG 2.1 nivel AA.
- Contraste de colores adecuado.
- Navegación por teclado.
- Textos alternativos en imágenes.
- Compatibilidad con lectores de pantalla.

### 7.5 Idioma y localización

- Español mexicano como idioma principal.
- Formato de fecha: DD/MM/YYYY.
- Moneda: MXN con separador de miles.
- Preparado para agregar más idiomas en el futuro (i18n).

### 7.6 Legales y cumplimiento

- Términos y condiciones claros y completos.
- Aviso de privacidad conforme LFPDPPP.
- Política de cookies con banner de consentimiento.
- Facturación electrónica CFDI 4.0.
- Cumplimiento de disposiciones fiscales del SAT.

---

## 8. Organización del Desarrollo por Módulos

El sistema se construirá de forma completa, cubriendo todos los módulos descritos en este documento. A continuación se agrupan las funcionalidades por módulo como referencia para organizar el trabajo, la asignación de tareas y las pruebas.

- **Módulo 1: Autenticación y Cuentas** (RF-001 a RF-012) — Registro, login, verificación, recuperación de contraseña, 2FA y gestión de perfil.
- **Módulo 2: Usuarios Finales** (RF-013 a RF-055) — Búsqueda, ficha de proveedor, Armador de Fiesta Completa, reservas y pagos, chat, reseñas, historial e invitaciones digitales.
- **Módulo 3: Proveedores** (RF-056 a RF-081, RF-120 y RF-121) — Registro, perfil de negocio, calendario, gestión de reservas, calificación de clientes, ingresos, analíticas y planes de suscripción.
- **Módulo 4: Administración (Backoffice)** (RF-082 a RF-100 y RF-122 a RF-124) — Gestión de usuarios, proveedores, reservas, finanzas, moderación de contenido, configuración, reportes y el equipo interno con sus roles.
- **Módulo 5: Backend y Sistema** (RF-101 a RF-119) — Notificaciones, pagos, seguridad, performance, escalabilidad e integraciones.

> 💡 **Sugerencia de trabajo:** aunque el sistema se construye completo, sigue siendo más manejable avanzar módulo por módulo en el orden aquí presentado, ya que cada uno depende parcialmente del anterior (por ejemplo, las reservas requieren autenticación funcionando primero). Usa los RF-XXX para trackear avance en tu herramienta de gestión de tareas.

---

## 9. Glosario de Términos

Definiciones de términos técnicos y de negocio usados en este documento.

- **MVP** — Minimum Viable Product. La versión mínima funcional del producto que ya aporta valor.
- **GMV** — Gross Merchandise Value. Volumen total transaccionado en la plataforma.
- **CFDI** — Comprobante Fiscal Digital por Internet. Factura electrónica mexicana.
- **PAC** — Proveedor Autorizado de Certificación. Empresa que certifica CFDIs ante el SAT.
- **LFPDPPP** — Ley Federal de Protección de Datos Personales en Posesión de Particulares.
- **SLA** — Service Level Agreement. Compromiso de nivel de servicio (tiempo de respuesta, uptime).
- **OAuth** — Estándar abierto para autorización delegada (login con Google, Facebook).
- **Webhook** — Notificación HTTP automática que un sistema envía a otro cuando ocurre un evento.
- **Rate limiting** — Limitación de la cantidad de peticiones por unidad de tiempo.
- **Equipo interno** — Las personas de ORGANICE que operan el panel, con rol de dueño, soporte o finanzas (RF-122).
- **Churn rate** — Tasa de abandono. % de proveedores/usuarios que dejan la plataforma en un período.

---

*— Fin del documento —*

**Total: 127 funcionalidades documentadas**
