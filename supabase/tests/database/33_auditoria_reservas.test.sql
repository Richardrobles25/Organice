-- Auditoría del bloque A2 (motor de reservas) contra CLAUDE.md §2, docs/contratos.md y RF-031, 032,
-- 037, 038, 046, 047 y 068: intentos de saltarse permisos, datos inválidos, dinero, expiración,
-- cancelación, cambios de fecha, zona horaria y contacto oculto.
-- Servicios de los datos de prueba: 6 Hacienda Los Arcos (1 recurso, cupo 190, sin anticipo exigido,
-- 40 %), 24 Banda La Cumbre (2 recursos, exige anticipo, 20 %), 13 Banquetes Del Valle (por persona,
-- exige anticipo, 50 %), 39 Ambientes Candil (sin anticipo exigido).
begin;
create extension if not exists pgtap with schema extensions;
select plan(66);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('af000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'auditoria' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.turno(servicio uuid, n int default 1) returns uuid language sql as $$
  select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
  where s.id = servicio order by sh.start_time offset n - 1 limit 1
$$;
create temp table d as select
  '40000000-0000-4000-8000-000000000006'::uuid as hacienda,
  '40000000-0000-4000-8000-000000000024'::uuid as banda,
  '40000000-0000-4000-8000-000000000013'::uuid as banquete,
  '40000000-0000-4000-8000-000000000039'::uuid as candil,
  pg_temp.cuenta(1) as ana, pg_temp.cuenta(2) as luis, pg_temp.cuenta(3) as eva, pg_temp.cuenta(4) as staff,
  current_date + 1000 as dia;
update d set staff = staff;
insert into public.user_roles (profile_id, role) values ((select staff from d), 'soporte');
insert into public.staff_members (profile_id) values ((select staff from d));
create temp table r (nombre text primary key, datos jsonb);
create temp table dueno as select
  (select p.owner_id from public.providers p join public.services s on s.provider_id = p.id where s.id = (select hacienda from d)) as hacienda,
  (select p.owner_id from public.providers p join public.services s on s.provider_id = p.id where s.id = (select banda from d)) as banda;
grant select on d, dueno to authenticated, anon, service_role;
grant select, insert, update on r to authenticated, anon, service_role;
create function pg_temp.res(n text) returns uuid language sql as $$
  select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = n
$$;

-- =========================================================== Permisos: nadie se salta el motor
set local role anon;
select throws_ok($$ select public.create_booking((select hacienda from d), array[(select dia from d)], pg_temp.turno((select hacienda from d)), 50) $$,
  '42501', null, 'Sin sesión no se puede llamar a create_booking');
select lives_ok($$ select public.check_availability((select provider_id from public.services where id = (select hacienda from d)), (select dia from d)) $$,
  'Sin sesión sí se consulta la disponibilidad');

set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ insert into public.bookings (event_id, user_id, provider_id, service_id, resource_id, during, status, total, deposit_amount, commission_rate, commission_amount)
  select e.id, (select ana from d), s.provider_id, s.id, sr.resource_id, tstzrange(now() + interval '900 days', now() + interval '901 days'), 'pagada', 1, 0, 0, 0
  from public.services s join public.service_resources sr on sr.service_id = s.id, public.events e where s.id = (select hacienda from d) limit 1 $$,
  '42501', null, 'Nadie escribe una reserva directo en la tabla');
select throws_ok($$ insert into public.resource_slots (resource_id, during, kind)
  select sr.resource_id, tstzrange(now() + interval '900 days', now() + interval '901 days'), 'bloqueo' from public.service_resources sr limit 1 $$,
  '42501', null, 'Nadie ocupa un horario directo en la tabla');
select throws_ok($$ select public.confirm_booking(array[gen_random_uuid()], 'falso') $$, '42501', null,
  'Un cliente no puede marcar un anticipo como pagado');

-- =========================================================== Datos inválidos
select throws_ok($$ select public.create_booking((select hacienda from d), array[current_date - 1], pg_temp.turno((select hacienda from d)), 50) $$,
  'ORINV', 'No se puede apartar una fecha que ya pasó', 'No aparta fechas pasadas');
select throws_ok($$ select public.create_booking((select hacienda from d), array[(select dia from d)], pg_temp.turno((select hacienda from d)), 0) $$,
  'ORINV', 'Faltan fechas o invitados', 'Pide al menos un invitado');
select throws_ok($$ select public.create_booking((select hacienda from d), array[]::date[], pg_temp.turno((select hacienda from d)), 50) $$,
  'ORINV', 'Faltan fechas o invitados', 'Pide al menos una fecha');
select throws_ok($$ select public.create_booking((select hacienda from d), array[(select dia from d)], pg_temp.turno((select hacienda from d)), 191) $$,
  'ORINV', 'Este servicio recibe hasta 190 invitados', 'Respeta el cupo del servicio');
select throws_ok($$ select public.create_booking((select hacienda from d), array[(select dia from d)], pg_temp.turno((select banda from d)), 50) $$,
  'ORINV', 'Turno desconocido', 'No acepta un turno de otro negocio');
select throws_ok($$ select public.create_booking((select banda from d), array[(select dia from d)], pg_temp.turno((select banda from d)), 50, null, null, null, 'bitcoin') $$,
  'ORINV', 'Forma de pago desconocida', 'Solo tarjeta, OXXO o SPEI');
select throws_ok($$ select public.create_booking(gen_random_uuid(), array[(select dia from d)], pg_temp.turno((select hacienda from d)), 50) $$,
  'ORNFD', 'Servicio no encontrado', 'Un servicio que no existe');
select throws_ok($$ select public.create_booking((select id from public.services s where s.provider_id in (select id from public.providers where status <> 'aprobado') limit 1),
  array[(select dia from d)], gen_random_uuid(), 50) $$,
  'ORNFD', 'Servicio no encontrado', 'No se aparta con un negocio que no está aprobado');

-- Quien es del equipo no aparta (cuentas solo para trabajar) y el dueño no aparta en su negocio.
select pg_temp.como((select staff from d));
select throws_ok($$ select public.create_booking((select hacienda from d), array[(select dia from d)], pg_temp.turno((select hacienda from d)), 50) $$,
  '42501', null, 'Una cuenta del equipo no puede apartar');
select pg_temp.como((select hacienda from dueno));
select throws_ok($$ select public.create_booking((select hacienda from d), array[(select dia from d)], pg_temp.turno((select hacienda from d)), 50) $$,
  'ORFBD', 'No puedes apartar en tu propio negocio', 'El proveedor no aparta en su propio negocio');

-- =========================================================== Dinero
select pg_temp.como((select ana from d));
insert into r values ('hacienda', public.create_booking((select hacienda from d), array[(select dia from d)], pg_temp.turno((select hacienda from d)), 120, null, null, null, null, 'Boda de Ana'));
select is((select (datos -> 'bookings' -> 0 ->> 'total')::numeric from r where nombre = 'hacienda'), 18200::numeric,
  'Precio fijo: el total es la tarifa del día');
select is((select (datos -> 'bookings' -> 0 ->> 'depositAmount')::numeric from r where nombre = 'hacienda'), 7280::numeric,
  'Anticipo del negocio: 40 % de $18,200');
reset role;
select is((select commission_rate from public.bookings where id = pg_temp.res('hacienda')), 0.07::numeric(5,4),
  'Se guarda la comisión general del 7 %');
select is((select commission_amount from public.bookings where id = pg_temp.res('hacienda')), 1274::numeric,
  'Comisión: 7 % del total');
select is((select user_fee from public.bookings where id = pg_temp.res('hacienda')), 0::numeric,
  'Con la tarifa de servicio apagada (beta) el cliente no paga 3 %');
set local role authenticated;
select pg_temp.como((select ana from d));
insert into r values ('banquete', public.create_booking((select banquete from d), array[(select dia from d)], pg_temp.turno((select banquete from d)), 100, null,
  (select (datos ->> 'eventId')::uuid from r where nombre = 'hacienda'), null, 'spei'));
select is((select (datos -> 'bookings' -> 0 ->> 'total')::numeric from r where nombre = 'banquete'), 27550::numeric,
  'Precio por persona: $275.50 por 100 invitados');
select is((select (datos ->> 'eventId') from r where nombre = 'banquete'), (select (datos ->> 'eventId') from r where nombre = 'hacienda'),
  'La segunda reserva entra al mismo evento');
select is((select count(*)::int from public.event_items where event_id = (select (datos ->> 'eventId')::uuid from r where nombre = 'hacienda')), 2,
  'Cada reserva queda como servicio del evento');
select is((select reservado from public.mis_eventos() where nombre = 'Boda de Ana'), 45750::numeric,
  'El evento suma lo reservado');

-- Tarifa de servicio activa (lanzamiento): 3 % al cliente.
reset role;
update public.app_settings set value = '{"activa": true, "porcentaje": 0.03}' where key = 'tarifa_servicio';
set local role authenticated;
select pg_temp.como((select luis from d));
insert into r values ('tarifa', public.create_booking((select candil from d), array[(select dia from d)], pg_temp.turno((select candil from d)), 30));
reset role;
select is((select user_fee from public.bookings where id = pg_temp.res('tarifa')), 84::numeric,
  'Con la tarifa de servicio activa, el cliente paga 3 %');
update public.app_settings set value = '{"activa": false, "porcentaje": 0.03}' where key = 'tarifa_servicio';

-- Comisión de fundador: la que fijó administración.
update public.providers set commission_rate = 0.02 where id = (select provider_id from public.services where id = (select candil from d));
set local role authenticated;
select pg_temp.como((select luis from d));
insert into r values ('fundador', public.create_booking((select candil from d), array[(select dia from d) + 1], pg_temp.turno((select candil from d)), 30));
reset role;
select is((select commission_rate from public.bookings where id = pg_temp.res('fundador')), 0.02::numeric(5,4),
  'Un fundador paga la comisión que le fijaron');
update public.providers set commission_rate = null where id = (select provider_id from public.services where id = (select candil from d));

-- =========================================================== Zona horaria, folio y evento
select is((select (lower(during) at time zone 'America/Mazatlan')::time from public.bookings where id = pg_temp.res('hacienda')),
  (select start_time from public.shifts where id = pg_temp.turno((select hacienda from d))),
  'El horario se guarda en la hora del negocio');
select is((select time_zone from public.events where id = (select (datos ->> 'eventId')::uuid from r where nombre = 'hacienda')), 'America/Mazatlan',
  'El evento nuevo toma la zona del lugar');
select ok((select folio ~ '^R-\d+$' from public.bookings where id = pg_temp.res('hacienda')), 'El folio tiene el formato R-número');
select is((select count(distinct folio)::int from public.bookings), (select count(*)::int from public.bookings), 'Ningún folio se repite');

-- =========================================================== Doble reserva y todo o nada
set local role authenticated;
select pg_temp.como((select luis from d));
select throws_ok($$ select public.create_booking((select hacienda from d), array[(select dia from d)], pg_temp.turno((select hacienda from d)), 50) $$,
  'ORTKN', null, 'Un turno ya apartado (1 solo recurso) no se aparta dos veces');
select throws_ok($$ select public.create_booking((select hacienda from d), array[(select dia from d) + 5, (select dia from d)], pg_temp.turno((select hacienda from d)), 50) $$,
  'ORTKN', null, 'Varios días con uno ocupado: falla todo');
select is((select count(*)::int from public.bookings where user_id = (select luis from d) and service_id = (select hacienda from d)), 0,
  'Y no queda ningún día apartado a medias');
select is((public.check_availability((select provider_id from public.services where id = (select hacienda from d)), (select dia from d), pg_temp.turno((select hacienda from d))) -> 'services' -> 0 -> 'shifts' -> 0 ->> 'available')::boolean,
  false, 'La disponibilidad ya dice ocupado');
insert into r values ('dosdias', public.create_booking((select hacienda from d), array[(select dia from d) + 10, (select dia from d) + 11], pg_temp.turno((select hacienda from d)), 50));
select is(jsonb_array_length((select datos -> 'bookings' from r where nombre = 'dosdias')), 2, 'Dos días libres: dos reservas');
select is((select (datos ->> 'total')::numeric from r where nombre = 'dosdias'), 36400::numeric, 'Y el total suma los dos días');

-- No se aparta en el evento de otra persona.
select throws_ok($$ select public.create_booking((select candil from d), array[(select dia from d) + 20], pg_temp.turno((select candil from d)), 30, null,
  (select (datos ->> 'eventId')::uuid from r where nombre = 'hacienda')) $$, 'ORNFD', 'Evento no encontrado', 'Nadie mete reservas en el evento de otra persona');

-- =========================================================== Privacidad de las reservas
select is((select count(*)::int from public.mis_reservas() where id = pg_temp.res('hacienda')), 0, 'Nadie ve las reservas de otra persona en Mis reservas');
select is((select count(*)::int from public.bookings where id = pg_temp.res('hacienda')), 0, 'Ni leyendo la tabla directo');
select pg_temp.como((select ana from d));
select ok((select not (to_jsonb(m) ? 'telefono') from public.mis_reservas() m where id = pg_temp.res('hacienda')), 'No se ve el teléfono del proveedor');
select ok((select not (to_jsonb(m) ? 'correo') from public.mis_reservas() m where id = pg_temp.res('hacienda')), 'Ni su correo');
select pg_temp.como((select hacienda from dueno));
select is((select phone from public.booking_client(pg_temp.res('hacienda'))), null, 'El proveedor tampoco ve el teléfono del cliente sin anticipo');
select pg_temp.como((select banda from dueno));
select is((select count(*)::int from public.booking_client(pg_temp.res('hacienda'))), 0, 'Otro proveedor no ve los datos de ese cliente');

-- =========================================================== Confirmar, expirar y volver a apartar
reset role;
set local role service_role;
select is((public.confirm_booking(array[pg_temp.res('hacienda')], 'pago_1') -> 0 ->> 'status'), 'anticipo_pagado', 'El servidor confirma el anticipo');
select throws_ok($$ select public.confirm_booking(array[pg_temp.res('hacienda')], 'pago_2') $$, 'ORNAL', null, 'Un anticipo no se confirma dos veces');
select throws_ok($$ select public.confirm_booking(array[pg_temp.res('banquete')], '') $$, 'ORINV', 'Falta la referencia del pago', 'Sin referencia del pago no se confirma');
reset role;
select ok((select provider_free_cancel_until > now() + interval '23 hours' from public.bookings where id = pg_temp.res('hacienda')),
  'Al llegar el pago empiezan las 24 h del proveedor');
set local role authenticated;
select pg_temp.como((select ana from d));
select ok((select not (to_jsonb(m) ?| array['telefono', 'correo']) from public.mis_reservas() m where id = pg_temp.res('hacienda')),
  'Con el anticipo pagado tampoco se ve el contacto');

reset role;
update public.bookings set deposit_due_at = now() - interval '1 minute' where id = pg_temp.res('banquete');
select private.expirar_reservas();
select is((select status::text from public.bookings where id = pg_temp.res('banquete')), 'expirada', 'El banquete sin pago a tiempo expira');
set local role service_role;
select throws_ok($$ select public.confirm_booking(array[pg_temp.res('banquete')], 'tarde') $$, 'ORNAL', null, 'Un pago que llega tarde no revive una reserva expirada');
set local role authenticated;
select pg_temp.como((select eva from d));
select lives_ok($$ insert into r values ('reaparta', public.create_booking((select banquete from d), array[(select dia from d)], pg_temp.turno((select banquete from d)), 80, null, null, null, 'tarjeta')) $$,
  'Al expirar, otra persona puede apartar ese horario');

-- =========================================================== Cambiar de fecha
select pg_temp.como((select ana from d));
select throws_ok($$ select public.reschedule_booking(pg_temp.res('hacienda'), (select dia from d) + 10, pg_temp.turno((select hacienda from d))) $$,
  'ORTKN', null, 'No se pide una fecha que ya está ocupada');
select throws_ok($$ select public.reschedule_booking(pg_temp.res('hacienda'), current_date - 3, pg_temp.turno((select hacienda from d))) $$,
  'ORINV', 'Elige una fecha que no haya pasado', 'Ni una fecha pasada');
select throws_ok($$ select public.reschedule_booking(pg_temp.res('hacienda'), (select dia from d), pg_temp.turno((select hacienda from d))) $$,
  'ORINV', 'Esa es la fecha que ya tienes', 'Ni la misma fecha');
select pg_temp.como((select luis from d));
select throws_ok($$ select public.reschedule_booking(pg_temp.res('hacienda'), (select dia from d) + 30, pg_temp.turno((select hacienda from d))) $$,
  'ORNFD', 'Reserva no encontrada', 'Nadie cambia la fecha de una reserva ajena');
select pg_temp.como((select ana from d));
insert into r values ('cambio', public.reschedule_booking(pg_temp.res('hacienda'), (select dia from d) + 30, pg_temp.turno((select hacienda from d)), 'Lluvia'));
select pg_temp.como((select ana from d));
select throws_ok($$ select public.answer_reschedule((select (datos ->> 'id')::uuid from r where nombre = 'cambio'), true) $$,
  'ORFBD', 'Solo el proveedor contesta el cambio', 'El cliente no se contesta su propio cambio');
-- Mientras el proveedor contesta, otra persona aparta la fecha nueva: aceptar ya no puede.
select pg_temp.como((select eva from d));
insert into r values ('ganó', public.create_booking((select hacienda from d), array[(select dia from d) + 30], pg_temp.turno((select hacienda from d)), 50));
select pg_temp.como((select hacienda from dueno));
select throws_ok($$ select public.answer_reschedule((select (datos ->> 'id')::uuid from r where nombre = 'cambio'), true) $$,
  'ORTKN', 'La nueva fecha ya se ocupó', 'Si la fecha nueva se ocupó, el cambio no se puede aceptar');
reset role;
select is((select count(*)::int from public.resource_slots where booking_id = pg_temp.res('hacienda')), 1,
  'Y la reserva conserva su horario original');
set local role authenticated;
select pg_temp.como((select hacienda from dueno));
select lives_ok($$ select public.answer_reschedule((select (datos ->> 'id')::uuid from r where nombre = 'cambio'), false) $$, 'El proveedor la rechaza');
select is((select status::text from public.bookings where id = pg_temp.res('hacienda')), 'anticipo_pagado', 'Rechazado el cambio, la reserva sigue igual');

-- =========================================================== Cancelar
select pg_temp.como((select hacienda from dueno));
select is((public.cancel_booking(pg_temp.res('ganó'), 'Se nos cruzó otro evento') ->> 'penalty')::boolean, false,
  'El proveedor cancela dentro de sus 24 h sin multa');
select pg_temp.como((select ana from d));
reset role;
update public.bookings set deposit_paid_at = now() - interval '8 days' where id = pg_temp.res('hacienda');
set local role authenticated;
select pg_temp.como((select ana from d));
select is(public.cancel_booking(pg_temp.res('hacienda'), 'Cambio de planes') ->> 'refundAmount', null,
  'Después de 7 días el reembolso depende de la política del proveedor (por definir)');
select throws_ok($$ select public.cancel_booking(pg_temp.res('hacienda')) $$, 'ORNAL', 'La reserva ya no se puede cancelar', 'No se cancela dos veces');
reset role;
select is((select count(*)::int from public.resource_slots where booking_id = pg_temp.res('hacienda')), 0, 'Cancelada, su horario queda libre');
select ok((select count(*) >= 1 from public.notifications where user_id = (select hacienda from dueno) and type = 'reserva_cancelada'),
  'Al proveedor le llega el aviso de la cancelación');

-- Interruptor de reservas apagado: nadie aparta.
update public.app_settings set value = jsonb_set(value, '{reservas}', 'false') where key = 'interruptores';
set local role authenticated;
select pg_temp.como((select luis from d));
select throws_ok($$ select public.create_booking((select candil from d), array[(select dia from d) + 40], pg_temp.turno((select candil from d)), 30) $$,
  'P0001', 'Por ahora no se pueden apartar servicios. Vuelve a intentarlo más tarde.', 'Con las reservas apagadas no se aparta');

select * from finish();
rollback;
