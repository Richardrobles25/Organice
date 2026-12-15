-- Bloque B3 · Equipo del evento (RF-125, etapa 1): quién ve a quién, qué nunca se enseña y el
-- interruptor del cliente.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;

-- Tres negocios distintos (uno de salones) con su primer servicio, y un cuarto que no va a la fiesta.
create temp table neg as
with uno as (
  select distinct on (p.id) p.id as provider_id, p.owner_id, p.name, s.id as service_id, c.slug
  from public.providers p
  join public.services s on s.provider_id = p.id
  join public.categories c on c.id = s.category_id
  where p.status = 'aprobado'
  order by p.id, s.id
), duenos as (select distinct on (owner_id) * from uno order by owner_id, provider_id)
select *, row_number() over (order by (slug = 'salones') desc, provider_id) as orden from duenos;
delete from neg where slug = 'salones' and orden > 1;
create temp table n as select row_number() over (order by orden) as num, provider_id, owner_id, name, service_id, slug from neg;

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', correo, now(), now(), now()
from (values ('b3250000-0000-4000-8000-000000000001', 'equipo1@ejemplo.test'),
             ('b3250000-0000-4000-8000-000000000002', 'equipo2@ejemplo.test')) v (id, correo);
insert into public.events (id, user_id, type, name, date, guest_count, status)
values ('b3250000-0000-4000-8000-0000000000e1', 'b3250000-0000-4000-8000-000000000001', 'boda', 'Boda de prueba', current_date + 900, 180, 'activo'),
       ('b3250000-0000-4000-8000-0000000000e2', 'b3250000-0000-4000-8000-000000000002', 'boda', 'Otra boda', current_date + 901, 90, 'activo');

-- Reservas directas (sin pasar por el motor): aquí solo importa quién ve a quién.
create function pg_temp.aparta(p_id text, p_num int, p_evento text, p_estado public.booking_status) returns void
language plpgsql as $$
declare
  x n%rowtype;
  rec uuid;
  ev public.events;
begin
  select * into x from n where num = p_num;
  select * into ev from public.events where id = p_evento::uuid;
  select id into rec from public.resources where provider_id = x.provider_id limit 1;
  insert into public.bookings (id, event_id, user_id, provider_id, service_id, resource_id, during, guest_count,
                               notes, status, total, deposit_amount, commission_rate, commission_amount)
  values (p_id::uuid, ev.id, ev.user_id, x.provider_id, x.service_id, rec,
          tstzrange((ev.date + time '18:00') at time zone ev.time_zone, (ev.date + time '23:00') at time zone ev.time_zone),
          ev.guest_count, 'Llámame al 3111234567', p_estado, 77777, 11111, 0.07, 5444);
end;
$$;
select pg_temp.aparta('b3250000-0000-4000-8000-0000000000a1', 1, 'b3250000-0000-4000-8000-0000000000e1', 'anticipo_pagado');
select pg_temp.aparta('b3250000-0000-4000-8000-0000000000a2', 2, 'b3250000-0000-4000-8000-0000000000e1', 'confirmada');
select pg_temp.aparta('b3250000-0000-4000-8000-0000000000a3', 3, 'b3250000-0000-4000-8000-0000000000e1', 'esperando_pago');
select pg_temp.aparta('b3250000-0000-4000-8000-0000000000b1', 2, 'b3250000-0000-4000-8000-0000000000e2', 'pagada');

grant select on n to authenticated;
create function pg_temp.eq(p_id text) returns jsonb language sql as $$ select public.equipo_evento(p_id::uuid) $$;
create function pg_temp.dueno(p_num int) returns uuid language sql as $$ select owner_id from n where num = p_num $$;

select is((select slug from n where num = 1), 'salones', 'El primer negocio de la prueba es un salón');
set local role authenticated;

-- ---------- Quién ve a quién
select pg_temp.como(pg_temp.dueno(2));
select is(jsonb_array_length(pg_temp.eq('b3250000-0000-4000-8000-0000000000a2') -> 'proveedores'), 1,
  'Ve al otro proveedor apartado, no a sí mismo ni al que espera el pago');
select is(pg_temp.eq('b3250000-0000-4000-8000-0000000000a2') -> 'proveedores' -> 0 ->> 'negocio', (select name from n where num = 1),
  'Con el nombre de su negocio');
select is(pg_temp.eq('b3250000-0000-4000-8000-0000000000a2') -> 'lugar' ->> 'nombre', (select name from n where num = 1),
  'Sabe en qué salón es la fiesta');
select is((pg_temp.eq('b3250000-0000-4000-8000-0000000000a2') ->> 'invitados')::int, 180, 'Y cuántos invitados son');
select is(pg_temp.eq('b3250000-0000-4000-8000-0000000000b1'), null, 'Si es el único proveedor de la fiesta, no hay equipo');

select pg_temp.como(pg_temp.dueno(1));
select is((pg_temp.eq('b3250000-0000-4000-8000-0000000000a1') -> 'lugar' ->> 'esMio')::boolean, true,
  'El salón sabe que la fiesta es en su lugar');

-- ---------- Qué nunca se enseña
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.eq('b3250000-0000-4000-8000-0000000000a1') -> 'proveedores' -> 0) k),
  array['categoria', 'dia', 'fin', 'id', 'inicio', 'negocio', 'servicio', 'turno'],
  'De los demás solo salen negocio, categoría, servicio, turno y horario');
select ok(pg_temp.eq('b3250000-0000-4000-8000-0000000000a1')::text !~ '77777|11111|5444|3111234567|ejemplo\.test',
  'Nunca precios, anticipo, comisión, notas ni correos');

-- ---------- Quién no entra
select throws_ok($$ select pg_temp.eq('b3250000-0000-4000-8000-0000000000a2') $$, 'ORNFD', null,
  'Con la reserva de otro proveedor de la misma fiesta no se entra');
select pg_temp.como(pg_temp.dueno(4));
select throws_ok($$ select pg_temp.eq('b3250000-0000-4000-8000-0000000000a1') $$, 'ORNFD', null,
  'Un proveedor ajeno a la fiesta no ve nada');
select pg_temp.como(pg_temp.dueno(3));
select is(pg_temp.eq('b3250000-0000-4000-8000-0000000000a3'), null, 'Quien espera el pago todavía no ve al equipo');
select pg_temp.como('b3250000-0000-4000-8000-000000000001');
select throws_ok($$ select pg_temp.eq('b3250000-0000-4000-8000-0000000000a1') $$, 'ORNFD', null,
  'El cliente no usa la vista del proveedor');
reset role; set local role anon;
select throws_ok($$ select public.equipo_evento('b3250000-0000-4000-8000-0000000000a1') $$, '42501', null, 'Sin sesión no se puede llamar');
reset role; set local role authenticated;

-- ---------- El interruptor del cliente
select pg_temp.como('b3250000-0000-4000-8000-000000000002');
update public.events set providers_coordinate = false where id = 'b3250000-0000-4000-8000-0000000000e1';
select pg_temp.como(pg_temp.dueno(1));
update public.events set providers_coordinate = false where id = 'b3250000-0000-4000-8000-0000000000e1';
select isnt(pg_temp.eq('b3250000-0000-4000-8000-0000000000a1'), null, 'Ni otro cliente ni un proveedor pueden apagarlo');
select pg_temp.como('b3250000-0000-4000-8000-000000000001');
select is((select providers_coordinate from public.events where id = 'b3250000-0000-4000-8000-0000000000e1'), true, 'Está encendido por defecto');
update public.events set providers_coordinate = false where id = 'b3250000-0000-4000-8000-0000000000e1';
select pg_temp.como(pg_temp.dueno(1));
select is(pg_temp.eq('b3250000-0000-4000-8000-0000000000a1'), null, 'Si el cliente lo apaga, deja de verse');
select pg_temp.como('b3250000-0000-4000-8000-000000000001');
update public.events set providers_coordinate = true where id = 'b3250000-0000-4000-8000-0000000000e1';
select pg_temp.como(pg_temp.dueno(1));
select isnt(pg_temp.eq('b3250000-0000-4000-8000-0000000000a1'), null, 'Al encenderlo, vuelve');

-- ---------- Cancelar saca del equipo
reset role;
update public.bookings set status = 'cancelada', cancelled_at = now(), cancelled_by = 'usuario' where id = 'b3250000-0000-4000-8000-0000000000a2';
set local role authenticated;
select is(pg_temp.eq('b3250000-0000-4000-8000-0000000000a1'), null, 'Al cancelar, deja de aparecer para los demás');
select pg_temp.como(pg_temp.dueno(2));
select is(pg_temp.eq('b3250000-0000-4000-8000-0000000000a2'), null, 'Y quien canceló deja de ver al equipo');

select * from finish();
rollback;
