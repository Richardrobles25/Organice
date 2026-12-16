-- Regla P05 · Reservas de último momento: si al apartar ya pasó el plazo del saldo, se paga el total
-- al apartar y, al recibirlo, la reserva queda pagada.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('ae000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'pronto' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
-- Servicio 24 (exige anticipo); el turno más tarde del día, para que mañana todavía no haya empezado.
create temp table d as select
  '40000000-0000-4000-8000-000000000024'::uuid as servicio,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000024' order by sh.start_time desc limit 1) as turno,
  pg_temp.cuenta(1) as cliente, pg_temp.cuenta(2) as otro;
create temp table r (nombre text, datos jsonb);
grant select on d to authenticated, service_role;
grant select, insert on r to authenticated, service_role;
set local role authenticated;

-- Evento mañana: el plazo de 3 días ya pasó.
select pg_temp.como((select cliente from d));
insert into r select 'pronto', public.create_booking((select servicio from d), array[current_date + 1],
  (select turno from d), 40, null, null, null, 'oxxo');
select is((select (datos -> 'bookings' -> 0 ->> 'depositAmount')::numeric from r where nombre = 'pronto'),
          (select (datos -> 'bookings' -> 0 ->> 'total')::numeric from r where nombre = 'pronto'),
  'Si el plazo del saldo ya pasó, al apartar se paga el total');
select is((select (datos ->> 'depositTotal')::numeric from r where nombre = 'pronto'),
          (select (datos ->> 'total')::numeric from r where nombre = 'pronto'),
  'El resumen de lo que se paga al apartar también es el total');
select is((select saldo_vence = anticipo_vence from public.mis_reservas() limit 1), true,
  'El saldo vence junto con el anticipo');
select ok((select anticipo_vence <= inicio from public.mis_reservas() limit 1),
  'El plazo para pagar nunca pasa del inicio del evento');

-- Evento lejano: todo sigue igual (anticipo y saldo aparte).
select pg_temp.como((select otro from d));
insert into r select 'lejos', public.create_booking((select servicio from d), array[current_date + 800],
  (select turno from d), 40, null, null, null, 'tarjeta');
select ok((select (datos -> 'bookings' -> 0 ->> 'depositAmount')::numeric < (datos -> 'bookings' -> 0 ->> 'total')::numeric
           from r where nombre = 'lejos'), 'Con tiempo, se aparta solo con el anticipo');

-- Al recibir el pago del total, la reserva queda pagada.
reset role;
set local role service_role;
select is((public.confirm_booking(array[(select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'pronto')], 'pago_total') -> 0 ->> 'status'),
  'pagada', 'Pagado el total, la reserva queda pagada');
select is((public.confirm_booking(array[(select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = 'lejos')], 'pago_anticipo') -> 0 ->> 'status'),
  'anticipo_pagado', 'Pagado solo el anticipo, queda con anticipo pagado');

select * from finish();
rollback;
