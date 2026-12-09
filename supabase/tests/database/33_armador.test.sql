-- Bloque A4 · RF-027, RF-029 y RF-030: armador de fiesta.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000331',
   'authenticated', 'authenticated', 'ana-armador@ejemplo.test', '{"full_name": "Ana"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000332',
   'authenticated', 'authenticated', 'beto-armador@ejemplo.test', '{"full_name": "Beto"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000333',
   'authenticated', 'authenticated', 'caro-armador@ejemplo.test', '{"full_name": "Caro"}', now(), now());
insert into public.providers (id, owner_id, name, slug, colonia, status, requires_deposit_to_book) values
  ('93000000-0000-4000-8000-000000000331', '91000000-0000-4000-8000-000000000332', 'Salón Armador', 'arm-salon', 'Centro', 'aprobado', false),
  ('93000000-0000-4000-8000-000000000332', '91000000-0000-4000-8000-000000000332', 'Banquetes Armador', 'arm-banquete', 'Centro', 'aprobado', false);
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('96000000-0000-4000-8000-000000000331', '93000000-0000-4000-8000-000000000331', 'Mañana', '09:00', '15:00'),
  ('96000000-0000-4000-8000-000000000332', '93000000-0000-4000-8000-000000000331', 'Noche', '18:00', '02:00'),
  ('96000000-0000-4000-8000-000000000333', '93000000-0000-4000-8000-000000000331', 'Día completo', '09:00', '23:59'),
  ('96000000-0000-4000-8000-000000000334', '93000000-0000-4000-8000-000000000332', 'Noche', '18:00', '02:00');
insert into public.resources (id, provider_id, name) values
  ('95000000-0000-4000-8000-000000000331', '93000000-0000-4000-8000-000000000331', 'Salón'),
  ('95000000-0000-4000-8000-000000000332', '93000000-0000-4000-8000-000000000332', 'Equipo');
insert into public.services (id, provider_id, category_id, name, capacity_max)
select v.id::uuid, v.proveedor::uuid, c.id, v.nombre, 200
  from public.categories c,
       (values ('94000000-0000-4000-8000-000000000331', '93000000-0000-4000-8000-000000000331', 'Renta', 'salones'),
               ('94000000-0000-4000-8000-000000000332', '93000000-0000-4000-8000-000000000332', 'Taquiza', 'catering')) as v(id, proveedor, nombre, cat)
 where c.slug = v.cat;
insert into public.service_resources (service_id, resource_id) values
  ('94000000-0000-4000-8000-000000000331', '95000000-0000-4000-8000-000000000331'),
  ('94000000-0000-4000-8000-000000000332', '95000000-0000-4000-8000-000000000332');
insert into public.prices (service_id, unit, amount) values
  ('94000000-0000-4000-8000-000000000331', 'fijo', 18000),
  ('94000000-0000-4000-8000-000000000332', 'persona', 200);

create function pg_temp.soy(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table mio (evento uuid);
grant all on mio to authenticated;

-- Ana empieza a armar su fiesta: borrador para la noche, 100 invitados.
select pg_temp.soy('91000000-0000-4000-8000-000000000331');
set local role authenticated;
with nuevo as (
  insert into public.events (user_id, type, name, date, guest_count, budget, day_part, wizard_step)
  values ('91000000-0000-4000-8000-000000000331', 'xv', 'XV años', current_date + 60, 100, 30000, 'noche', 1)
  returning id)
insert into mio select id from nuevo;

select results_eq(
  $$ select provider_name, shift_name, total, deposit
       from public.armador_opciones((select evento from mio), 'salones')
      where provider_slug like 'arm-%' $$,
  $$ values ('Salón Armador', 'Noche', 18000::numeric, 5400::numeric) $$,
  'ofrece el salón libre con el turno de la noche (el más corto que la cubre)');
select results_eq(
  $$ select unit, unit_amount, total from public.armador_opciones((select evento from mio), 'catering')
      where provider_slug like 'arm-%' $$,
  $$ values ('persona', 200::numeric, 20000::numeric) $$,
  'el precio por persona se multiplica por los invitados');

update public.events set day_part = 'tarde' where id = (select evento from mio);
select results_eq(
  $$ select shift_name from public.armador_opciones((select evento from mio), 'salones')
      where provider_slug like 'arm-%' $$,
  $$ values ('Día completo') $$, 'en la tarde solo sirve el turno de día completo');
select is_empty(
  $$ select 1 from public.armador_opciones((select evento from mio), 'catering')
      where provider_slug like 'arm-%' $$,
  'quien no tiene turno a esa hora no aparece');
update public.events set day_part = 'noche' where id = (select evento from mio);

-- Elige el salón y el banquete.
insert into public.event_items (event_id, service_id, shift_id, estimated_price) values
  ((select evento from mio), '94000000-0000-4000-8000-000000000331', '96000000-0000-4000-8000-000000000332', 18000),
  ((select evento from mio), '94000000-0000-4000-8000-000000000332', '96000000-0000-4000-8000-000000000334', 20000);
select throws_ok(
  $$ insert into public.event_items (event_id, service_id, shift_id)
     values ((select evento from mio), '94000000-0000-4000-8000-000000000331', '96000000-0000-4000-8000-000000000332') $$,
  '23505', null, 'el mismo servicio no se elige dos veces');
select results_eq(
  $$ select category_slug, total, deposit, available, booking_id is null
       from public.armador_resumen((select evento from mio)) order by total $$,
  $$ values ('salones', 18000::numeric, 5400::numeric, true, true),
            ('catering', 20000::numeric, 6000::numeric, true, true) $$,
  'el resumen trae lo elegido con su precio, anticipo y si sigue libre');

-- Otra persona no ve ni toca el evento de Ana.
select pg_temp.soy('91000000-0000-4000-8000-000000000333');
select throws_ok(
  $$ select * from public.armador_resumen((select evento from mio)) $$,
  'ORNFD', null, 'el resumen es solo de quien arma el evento');
select throws_ok(
  $$ select public.armador_apartar((select evento from mio)) $$,
  'ORNFD', null, 'nadie más puede apartar el evento');

-- Caro aparta el salón esa noche: a Ana le avisa que ya no está libre y no aparta nada.
select lives_ok(
  $$ select public.create_booking('94000000-0000-4000-8000-000000000331', array[current_date + 60],
       '96000000-0000-4000-8000-000000000332', 80, null, null, null, null, 'Fiesta de Caro') $$,
  'otra persona aparta el salón');
select pg_temp.soy('91000000-0000-4000-8000-000000000331');
select results_eq(
  $$ select category_slug, available from public.armador_resumen((select evento from mio)) order by total $$,
  $$ values ('salones', false), ('catering', true) $$,
  'avisa cuál servicio guardado ya no está libre');
select throws_ok(
  $$ select public.armador_apartar((select evento from mio)) $$,
  'ORTKN', null, 'si uno ya no está libre no se aparta ninguno');
select is((select count(*)::int from public.bookings where event_id = (select evento from mio)), 0,
  'no quedó ninguna reserva a medias');

-- Quita el salón y aparta lo demás.
delete from public.event_items
 where event_id = (select evento from mio) and service_id = '94000000-0000-4000-8000-000000000331';
select is(
  (select (public.armador_apartar((select evento from mio)) ->> 'total')::numeric), 20000::numeric,
  'aparta todo lo elegido y devuelve el total');
select results_eq(
  $$ select booking_id is not null, booking_status, total
       from public.armador_resumen((select evento from mio)) $$,
  $$ values (true, 'confirmada', 20000::numeric) $$,
  'lo apartado queda una sola vez en el evento, ya con su reserva');
select is((select status from public.events where id = (select evento from mio)), 'activo',
  'el evento deja de ser borrador');

select * from finish();
rollback;
