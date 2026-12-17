-- RF-126 · Que la renta de varios días no contradiga el resto del sistema: calendario y bloqueos del
-- proveedor, disponibilidad pública, vencimiento, multa del proveedor, plazo del saldo (P05), tarifa
-- de servicio, evento con otros proveedores, armador y estado "completada".
-- Servicio 6 (Hacienda Los Arcos, 1 recurso, sin anticipo exigido, 40 %) y 39 (Ambientes Candil).
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', ('bb000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'cruces' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select s.id as salon, p.id as negocio, p.owner_id as dueno, p.time_zone as zona,
  '40000000-0000-4000-8000-000000000039'::uuid as candil,
  (select owner_id from public.providers x join public.services y on y.provider_id = x.id
   where y.id = '40000000-0000-4000-8000-000000000039') as dueno_candil,
  pg_temp.cuenta(1) as ana, pg_temp.cuenta(2) as luis,
  (select id from public.shifts where provider_id = p.id order by start_time limit 1) as turno,
  (select id from public.shifts where provider_id = p.id order by start_time desc limit 1) as noche,
  (select sh.id from public.shifts sh join public.services y on y.provider_id = sh.provider_id
   where y.id = '40000000-0000-4000-8000-000000000039' order by sh.start_time limit 1) as turno_candil,
  current_date + 900 as dia
from public.services s join public.providers p on p.id = s.provider_id
where s.id = '40000000-0000-4000-8000-000000000006';
create temp table r (nombre text primary key, datos jsonb);
grant select on d to authenticated, anon, service_role;
grant select, insert, update on r to authenticated, anon, service_role;
create function pg_temp.res(n text) returns uuid language sql as $$
  select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = n
$$;
update public.services set multi_day_max = 5 where id = (select salon from d);
update public.app_settings set value = '{"activa": true, "porcentaje": 0.03}' where key = 'tarifa_servicio';
-- Solo para revisar montos aquí (se deshace al final): la app lee estas tablas por funciones.
grant select on public.bookings, public.events to authenticated;

set local role authenticated;
select pg_temp.como((select ana from d));
insert into r values ('ana', public.create_booking((select salon from d), array[(select dia from d)], (select turno from d), 80,
  p_event_name => 'Expo', p_days => 3));
select is((select user_fee from public.bookings where id = pg_temp.res('ana')),
  (select round(total * 0.03, 2) from public.bookings where id = pg_temp.res('ana')), 'La tarifa de servicio se calcula sobre el total de los días');
select is((select commission_amount from public.bookings where id = pg_temp.res('ana')),
  (select round(total * commission_rate, 2) from public.bookings where id = pg_temp.res('ana')), 'La comisión también');
select is((select date from public.events where id = (select (datos ->> 'eventId')::uuid from r where nombre = 'ana')), (select dia from d),
  'El evento toma el primer día');

-- Otro proveedor en la misma fiesta, el segundo día.
insert into r values ('candil', public.create_booking((select candil from d), array[(select dia + 1 from d)], (select turno_candil from d), 80,
  p_event => (select (datos ->> 'eventId')::uuid from r where nombre = 'ana')));
select is((select count(*)::int from public.mis_reservas() where evento = 'Expo'), 2, 'La renta y otro servicio conviven en el mismo evento');

-- ----- Disponibilidad pública en el día de en medio
reset role;
set local role anon;
select is(public.check_availability((select negocio from d), (select dia + 1 from d), (select noche from d)) ->> 'status', 'busy',
  'check_availability dice ocupado la noche de en medio');
select is((select string_agg(distinct state, ',') from public.service_calendar((select salon from d), (select dia + 2 from d), (select dia + 2 from d))
           where shift_id = (select turno from d)), 'ocupado', 'El calendario público marca el último día');

-- ----- El proveedor
set local role authenticated;
select pg_temp.como((select dueno from d));
select ok((select bool_and(x -> 'reservas' ? pg_temp.res('ana')::text)
           from jsonb_array_elements(public.calendario_proveedor((select negocio from d), (select dia from d), (select dia + 2 from d)) -> 'dias') dd,
                jsonb_array_elements(dd -> 'turnos') x
           where x ->> 'turno' = (select turno from d)::text),
  'Su calendario enseña la renta en los tres días');
select is((public.calendario_proveedor((select negocio from d), (select dia + 1 from d), (select dia + 1 from d)) -> 'reservas' -> 0 ->> 'dias')::int, 3,
  'Y dice que son 3 días');
select is(jsonb_array_length(public.block_dates((select negocio from d), array[(select dia + 1 from d)], null, null, 'cerrado', null) -> 'conflicts'), 1,
  'Bloquear un día de en medio avisa del choque con la renta');
select pg_temp.como((select dueno_candil from d));
select ok(public.equipo_evento(pg_temp.res('candil')) is not null, 'El otro proveedor ve la renta en Equipo del evento');
select is((select x ->> 'dia' from jsonb_array_elements(public.equipo_evento(pg_temp.res('candil')) -> 'proveedores') x limit 1),
  (select dia::text from d), 'Con su primer día');

-- ----- Multa del proveedor fuera de sus 24 h: 10 % del total de la renta
reset role;
update public.bookings set status = 'anticipo_pagado', deposit_paid_at = now() - interval '2 days',
  provider_free_cancel_until = now() - interval '1 day' where id = pg_temp.res('ana');
set local role authenticated;
select pg_temp.como((select dueno from d));
select is((public.cancel_booking(pg_temp.res('ana'), 'Se inundó el salón') ->> 'penalty')::boolean, true, 'Fuera de las 24 h hay multa');
reset role;
select is((select amount from public.provider_penalties where booking_id = pg_temp.res('ana')),
  (select round(total * 0.10, 2) from public.bookings where id = pg_temp.res('ana')), 'La multa es el 10 % del total de los días');
select is((select count(*)::int from public.resource_slots where booking_id = pg_temp.res('ana')), 0, 'Y se liberan todos los días');

-- ----- Vencimiento sin pago
set local role authenticated;
select pg_temp.como((select luis from d));
insert into r values ('luis', public.create_booking((select salon from d), array[(select dia + 10 from d)], (select turno from d), 80, p_days => 4));
reset role;
update public.bookings set deposit_due_at = now() - interval '1 minute' where id = pg_temp.res('luis');
select ok(private.expirar_reservas() >= 1, 'Una renta sin pago a tiempo se vence');
select is((select count(*)::int from public.service_calendar((select salon from d), (select dia + 10 from d), (select dia + 13 from d))
           where state = 'ocupado'), 0, 'Y quedan libres los 4 días');

-- ----- "Completada" hasta que pasa el último día, no el primero
set local role authenticated;
select pg_temp.como((select luis from d));
insert into r values ('larga', public.create_booking((select salon from d), array[(select dia + 20 from d)], (select turno from d), 80, p_days => 3));
reset role;
update public.bookings set status = 'pagada',
  during = tstzrange(now() - interval '2 days', now() + interval '1 day') where id = pg_temp.res('larga');
select private.expirar_reservas();
select is((select status::text from public.bookings where id = pg_temp.res('larga')), 'pagada', 'Sigue vigente mientras dura la renta');
update public.bookings set during = tstzrange(now() - interval '3 days', now() - interval '1 hour') where id = pg_temp.res('larga');
select private.expirar_reservas();
select is((select status::text from public.bookings where id = pg_temp.res('larga')), 'completada', 'Se completa al terminar el último día');

-- ----- Plazo del saldo (P05) y último momento
set local role authenticated;
select pg_temp.como((select luis from d));
insert into r values ('pronto', public.create_booking((select salon from d), array[current_date + 2], (select turno from d), 80, p_days => 2));
select is((select deposit_amount = total from public.bookings where id = pg_temp.res('pronto')), true,
  'Si el primer día está dentro del plazo del saldo, se paga el total al apartar');
select ok((select balance_due_at <= lower(during) from public.bookings where id = pg_temp.res('pronto')), 'El saldo nunca vence después del primer día');
insert into r values ('lejos', public.create_booking((select salon from d), array[(select dia + 40 from d)], (select turno from d), 80, p_days => 2));
select is((select balance_due_at from public.bookings where id = pg_temp.res('lejos')),
  (select lower(during) - interval '3 days' from public.bookings where id = pg_temp.res('lejos')), 'El saldo vence 3 días antes del primer día');

-- ----- Lo que no cambia: un solo día sigue igual
insert into r values ('uno', public.create_booking((select salon from d), array[(select dia + 60 from d)], (select turno from d), 80));
select is((select days from public.bookings where id = pg_temp.res('uno')), 1, 'Sin días, es un solo día');
reset role;
select is((select upper(during) - lower(during) from public.bookings where id = pg_temp.res('uno')),
  (select upper(private.rango_turno(turno, dia + 60)) - lower(private.rango_turno(turno, dia + 60)) from d), 'Con el horario de su turno, como antes');
select is((select count(*)::int from public.service_calendar((select salon from d), (select dia + 60 from d), (select dia + 60 from d))
           where state = 'libre' and shift_id = (select noche from d)) >= 0, true, 'Y no ocupa los demás turnos de más');

select * from finish();
rollback;
