-- Regla P05 · El proveedor fija hasta cuántos días antes del evento se paga el saldo (1 a 30, 3 por
-- defecto). El plazo se congela en la reserva al apartar y se recalcula al cambiarla de fecha.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('ad000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'saldo' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select
  '40000000-0000-4000-8000-000000000039'::uuid as servicio,
  (select p.owner_id from public.providers p join public.services s on s.provider_id = p.id
   where s.id = '40000000-0000-4000-8000-000000000039') as dueno,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000039' order by sh.start_time limit 1) as turno,
  pg_temp.cuenta(1) as cliente, pg_temp.cuenta(2) as otro;
create temp table r (datos jsonb);
grant select on d to authenticated;
grant select, insert on r to authenticated;
set local role authenticated;

select pg_temp.como((select otro from d));
select throws_ok($$ select public.fijar_plazo_saldo((select servicio from d), 10) $$, '42501',
  'Ese servicio no es de tu negocio', 'Solo el dueño fija el plazo de su servicio');

select pg_temp.como((select dueno from d));
select throws_ok($$ select public.fijar_plazo_saldo((select servicio from d), 40) $$, '22023',
  'El saldo debe vencer entre 1 y 30 días antes del evento', 'El plazo va de 1 a 30 días');
select lives_ok($$ select public.fijar_plazo_saldo((select servicio from d), 10) $$,
  'El proveedor fija 10 días');

select pg_temp.como((select cliente from d));
insert into r select public.create_booking((select servicio from d), array[current_date + 700],
  (select turno from d), 30);
select is((select inicio - saldo_vence from public.mis_reservas() limit 1), interval '10 days',
  'La reserva vence su saldo 10 días antes del evento');
select is((select saldo_dias from public.mis_reservas() limit 1), 10, 'Y guarda cuántos días fijó el proveedor');

-- Si el proveedor cambia el plazo después, no afecta a quien ya apartó.
select pg_temp.como((select dueno from d));
select public.fijar_plazo_saldo((select servicio from d), 5);
select pg_temp.como((select cliente from d));
select is((select saldo_dias from public.mis_reservas() limit 1), 10, 'Un cambio posterior no afecta la reserva');

-- Al cambiar la fecha, el saldo vence con el mismo plazo respecto a la nueva fecha.
reset role;
update public.bookings set during = private.rango_turno((select turno from d), current_date + 720)
where user_id = (select cliente from d);
select is((select lower(during) - balance_due_at from public.bookings where user_id = (select cliente from d)),
  interval '10 days', 'Al reprogramar se recalcula con los mismos días');

select * from finish();
rollback;
