-- Bloque A2 · RF-068 · La doble reserva es imposible a nivel de base de datos.
-- Dos personas apartando a la vez: la segunda transacción espera a la primera y, al confirmarse
-- esta, su inserción en `resource_slots` choca con la restricción de exclusión. Aquí se simula
-- ocupando el horario por fuera del motor (como lo haría otra persona un instante antes) para
-- comprobar que create_booking no confía en una revisión previa sino en esa restricción.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('ac000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'doble' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select
  '40000000-0000-4000-8000-000000000024'::uuid as servicio,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000024' order by sh.start_time limit 1) as turno,
  current_date + 600 as dia,
  pg_temp.cuenta(1) as ana, pg_temp.cuenta(2) as luis;
create temp table recursos as
  select sr.resource_id as id, row_number() over (order by r.created_at) as n
  from public.service_resources sr join public.resources r on r.id = sr.resource_id
  where sr.service_id = (select servicio from d);
grant select on d, recursos to authenticated;

select is((select count(*)::int from recursos), 2, 'El servicio de prueba tiene 2 recursos');

-- La base no deja dos horarios encimados en el mismo recurso, la escriba quien la escriba.
insert into public.resource_slots (resource_id, during, kind)
values ((select id from recursos where n = 1), private.rango_turno((select turno from d), (select dia from d)), 'bloqueo');
select throws_ok($$ insert into public.resource_slots (resource_id, during, kind)
  values ((select id from recursos where n = 1), private.rango_turno((select turno from d), (select dia from d)), 'bloqueo') $$,
  '23P01', null, 'Dos horarios encimados en el mismo recurso chocan en la base');

-- El recurso 1 ya está tomado: el motor choca, lo detecta y usa el recurso 2.
set local role authenticated;
select pg_temp.como((select ana from d));
select lives_ok($$ select public.create_booking((select servicio from d), array[(select dia from d)],
  (select turno from d), 40, null, null, null, 'tarjeta') $$, 'Si un recurso se ocupó, aparta en el otro');
select is((select r.n::int from public.bookings b join recursos r on r.id = b.resource_id
           where b.user_id = (select ana from d)), 2, 'La reserva quedó en el recurso que seguía libre');

-- Ya no queda ninguno: la segunda persona recibe "la fecha se ocupó" y no queda nada a medias.
select pg_temp.como((select luis from d));
select throws_ok($$ select public.create_booking((select servicio from d), array[(select dia from d)],
  (select turno from d), 40, null, null, null, 'tarjeta') $$, 'ORTKN', null, 'Sin recursos libres, no hay doble reserva');
reset role;
select is((select count(*)::int from public.bookings where user_id = (select luis from d)), 0,
  'No quedó ninguna reserva a medias');
select is((select count(*)::int from public.resource_slots rs join recursos r on r.id = rs.resource_id
           where rs.during && private.rango_turno((select turno from d), (select dia from d))), 2,
  'Cada recurso tiene un solo horario ocupado ese turno');

select * from finish();
rollback;
