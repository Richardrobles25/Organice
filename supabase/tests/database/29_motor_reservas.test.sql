-- Bloque A2 · Motor de reservas: apartar, todo o nada, expirar, confirmar, cancelar y reprogramar.
-- Usa servicios de los datos de prueba: el 24 (Banda La Cumbre) exige anticipo y tiene 2 recursos;
-- el 39 (Ambientes Candil) deja apartar sin pagar.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('ab000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'reserva' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table c as select pg_temp.cuenta(1) as ana, pg_temp.cuenta(2) as luis, pg_temp.cuenta(3) as eva;
create temp table d as select
  '40000000-0000-4000-8000-000000000024'::uuid as banda,
  '40000000-0000-4000-8000-000000000039'::uuid as candil,
  (select owner_id from public.providers p join public.services s on s.provider_id = p.id
   where s.id = '40000000-0000-4000-8000-000000000024') as dueno_banda,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000024' order by sh.start_time limit 1) as turno_banda,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000039' order by sh.start_time limit 1) as turno_candil,
  current_date + 500 as dia1, current_date + 501 as dia2, current_date + 502 as dia3;
create temp table r (nombre text primary key, datos jsonb);
grant select on c, d to authenticated, service_role;
grant select, insert, update on r to authenticated, service_role;
set local role authenticated;

-- ----- Apartar
select pg_temp.como(null);
select throws_ok($$ select public.create_booking((select banda from d), array[(select dia1 from d)],
  (select turno_banda from d), 50) $$, 'ORFBD', 'Inicia sesión para apartar', 'Sin sesión no se aparta');

select pg_temp.como((select ana from c));
select throws_ok($$ select public.create_booking((select banda from d), array[(select dia1 from d)],
  (select turno_banda from d), 50) $$, 'ORINV', 'Este proveedor exige anticipo: elige cómo pagar',
  'Si exige anticipo, pide la forma de pago');
select throws_ok($$ select public.create_booking((select banda from d), array[(select dia1 from d), (select dia1 from d)],
  (select turno_banda from d), 50, null, null, null, 'tarjeta') $$, 'ORINV', 'Hay fechas repetidas',
  'No acepta fechas repetidas');
insert into r values ('ana', public.create_booking((select banda from d), array[(select dia1 from d), (select dia2 from d)],
  (select turno_banda from d), 50, 'Llegamos a las 5', null, null, 'tarjeta', 'Boda de Ana'));
select is(jsonb_array_length((select datos -> 'bookings' from r where nombre = 'ana')), 2,
  'Varios días: una reserva por día');
select is((select count(distinct x ->> 'eventId')::int from r, jsonb_array_elements(datos -> 'bookings') x where nombre = 'ana'), 1,
  'Las dos reservas quedan en el mismo evento nuevo');
select is((select datos -> 'bookings' -> 0 ->> 'status' from r where nombre = 'ana'), 'esperando_pago',
  'Si exige anticipo, nace esperando el pago');
select ok((select (x ->> 'depositAmount')::numeric >= greatest(500, (x ->> 'total')::numeric * 0.2)
           from r, jsonb_array_elements(datos -> 'bookings') x where nombre = 'ana' limit 1),
  'El anticipo es de al menos 20 % y al menos $500');
select ok((select (datos -> 'bookings' -> 0 ->> 'depositDueAt')::timestamptz <= now() + interval '15 minutes'
           from r where nombre = 'ana'), 'Con tarjeta tiene 15 minutos para pagar');
select ok((select folio like 'R-%' from public.mis_reservas() limit 1), 'Cada reserva tiene su folio');

-- El servicio tiene 2 recursos: Luis aparta el mismo turno en el otro; Eva ya no puede.
select pg_temp.como((select luis from c));
select lives_ok($$ insert into r values ('luis', public.create_booking((select banda from d), array[(select dia1 from d)],
  (select turno_banda from d), 50, null, null, null, 'oxxo')) $$, 'Mientras quede un recurso libre se puede apartar');
select ok((select (datos -> 'bookings' -> 0 ->> 'depositDueAt')::timestamptz > now() + interval '23 hours' from r where nombre = 'luis'),
  'Con OXXO tiene 24 horas para pagar');
select pg_temp.como((select eva from c));
select throws_ok($$ select public.create_booking((select banda from d), array[(select dia3 from d), (select dia1 from d)],
  (select turno_banda from d), 50, null, null, null, 'tarjeta') $$, 'ORTKN', null,
  'Si un día está ocupado, avisa que la fecha se ocupó');
select is((select count(*)::int from public.mis_reservas()), 0, 'Todo o nada: no se apartó ningún día');
select is(public.check_availability((select provider_id from public.services where id = (select banda from d)),
  (select dia1 from d), (select turno_banda from d)) ->> 'status', 'busy', 'El turno ya sale ocupado');

-- Sin anticipo exigido: confirmada al instante, con 24 h para pagar y la ventana del proveedor.
insert into r values ('eva', public.create_booking((select candil from d), array[(select dia1 from d)],
  (select turno_candil from d), 30));
select is((select datos -> 'bookings' -> 0 ->> 'status' from r where nombre = 'eva'), 'confirmada',
  'Si deja apartar sin pagar, queda confirmada al instante');
select ok((select datos -> 'bookings' -> 0 ->> 'providerFreeCancelUntil' from r where nombre = 'eva') is not null,
  'Y empieza la ventana de 24 h del proveedor');
select ok(not exists (select 1 from public.mis_reservas() m where to_jsonb(m) ?| array['telefono', 'correo']),
  'Mis reservas no trae el contacto del proveedor');

-- ----- Confirmar (solo el servidor)
select throws_ok($$ select public.confirm_booking(array[(select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'eva')], 'pago_1') $$,
  '42501', null, 'La app no puede confirmar un pago');
reset role;
set local role service_role;
select is((public.confirm_booking(array[(select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'eva')], 'pago_1') -> 0 ->> 'status'),
  'anticipo_pagado', 'El servidor confirma el anticipo');
reset role;
set local role authenticated;

-- ----- Expirar: la reserva de Luis no se pagó a tiempo
reset role;
update public.bookings set deposit_due_at = now() - interval '1 minute'
where id = (select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'luis');
select is(private.expirar_reservas() >= 1, true, 'Las reservas sin pago a tiempo se vencen');
select is((select status::text from public.bookings where id = (select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'luis')),
  'expirada', 'Y quedan como expiradas');
select is((select count(*)::int from public.resource_slots where booking_id = (select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'luis')),
  0, 'Su horario se libera');
set local role authenticated;

-- ----- Cancelar
select pg_temp.como((select luis from c));
select throws_ok($$ select public.cancel_booking((select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'eva')) $$,
  'ORFBD', 'No puedes cancelar esta reserva', 'Nadie cancela una reserva ajena');
select pg_temp.como((select eva from c));
select is((public.cancel_booking((select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'eva'), 'Cambiamos de lugar') ->> 'refundAmount')::numeric,
  (select (datos -> 'bookings' -> 0 ->> 'depositAmount')::numeric from r where nombre = 'eva'),
  'Dentro de los 7 días se devuelve el anticipo completo');
select is((select status::text from public.mis_reservas() limit 1), 'cancelada', 'La reserva queda cancelada');

select pg_temp.como((select dueno_banda from d));
select throws_ok($$ select public.cancel_booking((select (datos -> 'bookings' -> 1 ->> 'id')::uuid from r where nombre = 'ana')) $$,
  'ORINV', 'Escribe el motivo de la cancelación', 'El proveedor debe dar un motivo');

-- ----- Reprogramar
reset role;
update public.bookings set status = 'anticipo_pagado', deposit_paid_at = now(), deposit_due_at = null,
  provider_free_cancel_until = now() + interval '24 hours'
where id = (select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'ana');
set local role authenticated;
select pg_temp.como((select ana from c));
insert into r values ('cambio', public.reschedule_booking((select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'ana'),
  (select dia3 from d), (select turno_banda from d), 'Viaje familiar'));
select is((select datos ->> 'status' from r where nombre = 'cambio'), 'solicitado', 'Pedir otra fecha deja la solicitud');
select throws_ok($$ select public.reschedule_booking((select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'ana'),
  (select dia3 from d) + 1, (select turno_banda from d)) $$, 'ORNAL', null, 'Solo una solicitud a la vez');
select is((select status::text from public.mis_reservas() where id = (select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'ana')),
  'anticipo_pagado', 'Mientras tanto la reserva no cambia de estado');
select pg_temp.como((select dueno_banda from d));
select is((public.answer_reschedule((select (datos ->> 'id')::uuid from r where nombre = 'cambio'), true) ->> 'date')::date,
  (select dia3 from d), 'Si el proveedor acepta, la reserva pasa a la nueva fecha');
select pg_temp.como((select ana from c));
select ok((select not (to_jsonb(m) ?| array['telefono', 'correo']) from public.mis_reservas() m
           where id = (select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'ana')),
  'Con el anticipo pagado tampoco');

select * from finish();
rollback;
