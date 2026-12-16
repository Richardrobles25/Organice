-- Bloque B3 · Pruebas de ataque: combinaciones que intentan romper las funciones del proveedor.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('b3a00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'b3ataque' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select
  '40000000-0000-4000-8000-000000000024'::uuid as servicio,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000024' order by sh.start_time limit 1) as turno,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000024' order by sh.start_time desc limit 1) as turno2,
  (select p.owner_id from public.providers p join public.services s on s.provider_id = p.id
   where s.id = '40000000-0000-4000-8000-000000000024') as dueno,
  pg_temp.cuenta(1) as cliente,
  -- Un servicio con precio por persona (cambiar invitados cambia el total).
  '40000000-0000-4000-8000-000000000009'::uuid as servicio9,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000009' order by sh.start_time limit 1) as turno9,
  (select p.owner_id from public.providers p join public.services s on s.provider_id = p.id
   where s.id = '40000000-0000-4000-8000-000000000009') as dueno9;
create temp table r (nombre text, datos jsonb);
grant select on d to authenticated, service_role;
grant select, insert on r to authenticated, service_role;
create function pg_temp.reserva(n text) returns uuid language sql as $$
  select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = n
$$;
-- Lecturas internas sin pasar por los permisos (solo para revisar el resultado).
create function pg_temp.b(n text) returns public.bookings language sql security definer as $$
  select * from public.bookings where id = pg_temp.reserva(n)
$$;
set local role authenticated;
select pg_temp.como((select cliente from d));
insert into r select 'a', public.create_booking((select servicio from d), array[current_date + 600], (select turno from d), 40,
  'Llámame al 311 555 1234', null, null, 'oxxo');
insert into r select 'b', public.create_booking((select servicio from d), array[current_date + 601], (select turno from d), 40, null, null, null, 'oxxo');
insert into r select 'c', public.create_booking((select servicio9 from d), array[current_date + 602], (select turno9 from d), 40, null, null, null, 'oxxo');

-- ---------- Anti-fuga en las notas
select pg_temp.como((select dueno from d));
select ok((public.reserva_proveedor(pg_temp.reserva('a')) ->> 'notas') not like '%555%',
  'Sin anticipo, el proveedor no ve el teléfono que el cliente escribió en sus notas');
-- Llega el anticipo de las tres.
reset role; set local role service_role;
select public.confirm_booking(array[pg_temp.reserva('a'), pg_temp.reserva('b'), pg_temp.reserva('c')], 'pago_anticipo');
reset role; set local role authenticated;
select pg_temp.como((select dueno from d));
select lives_ok($$ select public.modificar_reserva(pg_temp.reserva('a'), null, 'Mi WhatsApp es 311 999 8877') $$,
  'El proveedor guarda notas');
reset role;
select ok((pg_temp.b('a')).notes not like '%999%', 'Las notas del proveedor pasan por el filtro de contacto');
set local role authenticated;

-- ---------- Responder su propio cambio por otra puerta
select pg_temp.como((select dueno from d));
select lives_ok($$ select public.modificar_reserva(pg_temp.reserva('b'), 45, null) $$, 'Propone invitados');
select throws_ok($$ select public.answer_reschedule(
    (select id from public.booking_changes where booking_id = pg_temp.reserva('b') and status = 'solicitado'), true) $$,
  'ORNFD', null, 'El proveedor no puede aprobar su propia propuesta con answer_reschedule');
reset role;
select isnt((pg_temp.b('b')).during, null, 'La reserva conserva su fecha');
select ok(exists (select 1 from public.resource_slots where booking_id = pg_temp.reserva('b')),
  'Y su horario sigue ocupado');
set local role authenticated;

-- ---------- Un solo cambio pendiente, aunque lleguen dos a la vez
reset role;
select throws_ok($$ insert into public.booking_changes (booking_id, requested_by, before, after)
  values (pg_temp.reserva('b'), (select dueno from d), '{}', '{"invitados": 50}') $$,
  '23505', null, 'La base no permite dos cambios esperando respuesta en la misma reserva');
set local role authenticated;
select pg_temp.como((select cliente from d));
select throws_ok($$ select public.reschedule_booking(pg_temp.reserva('b'), current_date + 650, (select turno from d), null) $$,
  'ORNAL', null, 'El cliente no pide otra fecha mientras hay una propuesta del proveedor');

-- ---------- Aceptar después de que empezó el evento
reset role;
update public.bookings set during = tstzrange(now() - interval '1 hour', now() + interval '5 hours') where id = pg_temp.reserva('b');
set local role authenticated;
select pg_temp.como((select cliente from d));
select throws_ok($$ select public.responder_cambio(
    (select id from public.booking_changes where booking_id = pg_temp.reserva('b') and status = 'solicitado'), true) $$,
  'ORNAL', null, 'No se acepta un cambio cuando el evento ya empezó');
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.cancel_booking(pg_temp.reserva('b'), 'Ya no') $$, 'ORNAL', null,
  'El proveedor no cancela un evento que ya empezó');
select pg_temp.como((select cliente from d));
select throws_ok($$ select public.cancel_booking(pg_temp.reserva('b'), 'Ya no') $$, 'ORNAL', null,
  'Ni el cliente');

-- ---------- Bajar el total por debajo de lo pagado
reset role;
update public.bookings set status = 'pagada' where id = pg_temp.reserva('c');
set local role authenticated;
select pg_temp.como((select dueno9 from d));
select throws_ok($$ select public.modificar_reserva(pg_temp.reserva('c'), 1, null) $$, 'ORNAL', null,
  'No propone un total menor a lo que el cliente ya pagó');
select lives_ok($$ select public.modificar_reserva(pg_temp.reserva('c'), 60, null) $$, 'Sí propone subir los invitados');
select pg_temp.como((select cliente from d));
select lives_ok($$ select public.responder_cambio(
    (select id from public.booking_changes where booking_id = pg_temp.reserva('c') and status = 'solicitado'), true) $$,
  'El cliente acepta');
reset role;
select is((pg_temp.b('c')).guest_count, 60, 'Cambian los invitados');
select is((pg_temp.b('c')).commission_amount, round((pg_temp.b('c')).total * (pg_temp.b('c')).commission_rate, 2),
  'La comisión se recalcula sobre el total nuevo');
select ok((pg_temp.b('c')).status = 'anticipo_pagado' or (pg_temp.b('c')).total = (select (datos -> 'bookings' -> 0 ->> 'total')::numeric from r where nombre = 'c'),
  'Si el total sube y estaba pagada, vuelve a deber el saldo');
set local role authenticated;
select pg_temp.como((select cliente from d));
select throws_ok($$ select public.responder_cambio(
    (select id from public.booking_changes where booking_id = pg_temp.reserva('c') order by created_at desc limit 1), false) $$,
  'ORNAL', null, 'Un cambio ya respondido no se responde otra vez');

-- ---------- Bajar invitados antes del anticipo: el anticipo se ajusta y no truena
select pg_temp.como((select cliente from d));
insert into r select 'e', public.create_booking((select servicio9 from d), array[current_date + 603], (select turno9 from d), 200, null, null, null, 'oxxo');
reset role;
update public.bookings set status = 'confirmada' where id = pg_temp.reserva('e');
set local role authenticated;
select pg_temp.como((select dueno9 from d));
select public.modificar_reserva(pg_temp.reserva('e'), 1, null);
select pg_temp.como((select cliente from d));
select lives_ok($$ select public.responder_cambio(
    (select id from public.booking_changes where booking_id = pg_temp.reserva('e') and status = 'solicitado'), true) $$,
  'Aceptar menos invitados sin anticipo pagado no truena');
reset role;
select ok((pg_temp.b('e')).deposit_amount <= (pg_temp.b('e')).total, 'El anticipo nunca queda mayor al total');
set local role authenticated;

-- ---------- Calificar con trampas
reset role;
update public.bookings set status = 'completada', during = tstzrange(now() - interval '2 days', now() - interval '1 day')
where id = pg_temp.reserva('a');
set local role authenticated;
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 5, null, null, null, null) $$, 'ORINV', null,
  'Las tres categorías son obligatorias');
select throws_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), null, 5, 5, 5, null) $$, 'ORINV', null,
  'La calificación general también');
select throws_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 0, 5, 5, 5, null) $$, 'ORINV', null,
  'Cero estrellas no');
select throws_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 5, 5, 5, 5, repeat('x', 301)) $$, 'ORINV', null,
  'Más de 300 caracteres no');
select lives_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 5, 5, 5, 5,
  repeat('a', 278) || ' 3115551234 3115551235') $$,
  'Un comentario de 300 con teléfonos no truena al ocultarlos');
reset role;
select ok(char_length((select comment from public.client_reviews where booking_id = pg_temp.reserva('a'))) <= 300,
  'Y queda dentro de los 300 caracteres');
set local role authenticated;
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 4, 4, 4, 4, null) $$, 'ORNAL', null,
  'Una segunda calificación da un error claro');
select pg_temp.como((select cliente from d));
select throws_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 1, 1, 1, 1, null) $$, 'ORNFD', null,
  'El cliente no se califica a sí mismo');

-- ---------- Responder reseñas con trampas
insert into public.reviews (booking_id, rating, punctuality, quality, service, value, comment)
values (pg_temp.reserva('a'), 2, 2, 2, 2, 2, 'No me gustó el servicio que dieron.');
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.responder_resena((select id from public.reviews where booking_id = pg_temp.reserva('a')), '   ') $$,
  'ORINV', null, 'Una respuesta vacía no');
select throws_ok($$ select public.responder_resena((select id from public.reviews where booking_id = pg_temp.reserva('a')), repeat('x', 501)) $$,
  'ORINV', null, 'Más de 500 caracteres no');
select is((public.responder_resena((select id from public.reviews where booking_id = pg_temp.reserva('a')),
  'Lo sentimos, escríbenos a ventas@salon.com') ->> 'respuesta') like '%@%', false,
  'La respuesta pública no deja pasar correos');
select pg_temp.como((select cliente from d));
select throws_ok($$ select public.responder_resena((select id from public.reviews where booking_id = pg_temp.reserva('a')), 'Hola') $$,
  'ORNFD', null, 'El cliente no responde como proveedor');

-- ---------- Un cambio pendiente se cierra si la reserva expira
reset role;
insert into public.booking_changes (booking_id, requested_by, before, after)
values (pg_temp.reserva('e'), (select dueno9 from d), '{"invitados": 1}', '{"invitados": 2, "total": 1}');
update public.bookings set status = 'expirada' where id = pg_temp.reserva('e');
select is((select count(*)::int from public.booking_changes where booking_id = pg_temp.reserva('e') and status = 'solicitado'), 0,
  'Al expirar la reserva, su cambio pendiente se cierra');

-- ---------- Sin sesión
reset role; set local role anon;
select throws_ok($$ select * from public.reservas_proveedor() $$, '42501', null, 'Sin sesión no se ve nada');

select * from finish();
rollback;
