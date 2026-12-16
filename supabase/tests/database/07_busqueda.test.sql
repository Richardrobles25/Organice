-- Bloque A1 · RF-013: solo aparecen proveedores disponibles para la fecha y con cupo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

-- Un salón propio de la prueba, para no depender de los datos de ejemplo.
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000001',
        'authenticated', 'authenticated', 'busqueda@ejemplo.test', now(), now());
insert into public.providers (id, owner_id, name, slug, colonia, status)
values ('93000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001',
        'Salón de prueba', 'salon-busqueda', 'Centro', 'aprobado');
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('96000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000001', 'Mañana', '09:00', '15:00'),
  ('96000000-0000-4000-8000-000000000002', '93000000-0000-4000-8000-000000000001', 'Noche', '18:00', '02:00');
insert into public.resources (id, provider_id, name)
values ('95000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000001', 'Salón');
insert into public.services (id, provider_id, category_id, name, capacity_max)
select '94000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000001', id, 'Renta', 150
  from public.categories where slug = 'salones';
insert into public.service_resources (service_id, resource_id)
values ('94000000-0000-4000-8000-000000000001', '95000000-0000-4000-8000-000000000001');
insert into public.prices (service_id, unit, amount) values
  ('94000000-0000-4000-8000-000000000001', 'fijo', 18000),
  ('94000000-0000-4000-8000-000000000001', 'fijo', 14000);

-- Una fecha lejana, y la función que dice si el salón sale.
create function pg_temp.sale(dia date, invitados int default 100, categoria text default 'salones')
returns boolean language sql as $$
  select exists (select 1 from public.search_providers(dia, invitados, categoria)
                  where slug = 'salon-busqueda')
$$;
create function pg_temp.ocupar(desde text, hasta text, tipo text default 'bloqueo', vence interval default null)
returns void language sql as $$
  insert into public.resource_slots (resource_id, during, kind, expires_at)
  values ('95000000-0000-4000-8000-000000000001',
          tstzrange(desde::timestamp at time zone 'America/Mazatlan',
                    hasta::timestamp at time zone 'America/Mazatlan'),
          tipo, now() + vence)
$$;

select ok(pg_temp.sale('2031-03-10'), 'libre: aparece');
select results_eq(
  $$ select price_from, price_unit, capacity_max from public.search_providers('2031-03-10', 100, 'salones')
      where slug = 'salon-busqueda' $$,
  $$ values (14000::numeric, 'fijo', 150) $$, 'muestra el precio más bajo y el cupo');
select ok(not pg_temp.sale('2031-03-10', 151), 'sin cupo suficiente: no aparece');
select ok(not pg_temp.sale('2031-03-10', 100, 'catering'), 'otra categoría: no aparece');
select ok(not pg_temp.sale('2020-03-10'), 'fecha pasada: no aparece');

select pg_temp.ocupar('2031-03-11 09:00', '2031-03-11 15:00');
select ok(pg_temp.sale('2031-03-11'), 'con un turno libre todavía aparece');
select pg_temp.ocupar('2031-03-11 19:00', '2031-03-11 23:00');
select ok(not pg_temp.sale('2031-03-11'), 'todos los turnos ocupados: no aparece');

-- El turno de noche termina a las 02:00: algo ocupado en la madrugada siguiente también lo tapa.
select pg_temp.ocupar('2031-03-12 09:00', '2031-03-12 15:00');
select pg_temp.ocupar('2031-03-13 01:00', '2031-03-13 03:00');
select ok(not pg_temp.sale('2031-03-12'), 'el turno que cruza la medianoche se revisa completo');

select pg_temp.ocupar('2031-03-14 00:00', '2031-03-14 23:59', 'apartado_temporal', interval '-1 minute');
select ok(pg_temp.sale('2031-03-14'), 'un apartado temporal vencido no bloquea');
select pg_temp.ocupar('2031-03-16 00:00', '2031-03-16 23:59', 'apartado_temporal', interval '15 minutes');
select ok(not pg_temp.sale('2031-03-16'), 'un apartado temporal vigente sí bloquea');

insert into public.availability (resource_id, from_date, to_date)
values ('95000000-0000-4000-8000-000000000001', '2031-04-01', '2031-04-30');
select ok(not pg_temp.sale('2031-04-15'), 'cierre temporal: no aparece');

select results_eq(
  $$ select day from public.search_nearby_dates('2031-03-11', 100, 'salones') $$,
  $$ values ('2031-03-09'::date), ('2031-03-10'), ('2031-03-11'), ('2031-03-12'), ('2031-03-13') $$,
  'fechas cercanas: de 2 días antes a 2 después');
select ok(
  (select free_count from public.search_nearby_dates('2031-03-11', 100, 'salones') where day = '2031-03-10')
  > (select free_count from public.search_nearby_dates('2031-03-11', 100, 'salones') where day = '2031-03-11'),
  'fechas cercanas: el día ocupado cuenta uno menos');

update public.providers set status = 'pendiente' where slug = 'salon-busqueda';
select ok(not pg_temp.sale('2031-03-10'), 'sin aprobar: no aparece');

select ok(
  has_function_privilege('anon', 'public.search_providers(date,integer,text)', 'execute')
  and not has_function_privilege('anon', 'private.free_offers(date,integer,text)', 'execute'),
  'se puede buscar sin cuenta; la función interna no se expone');

select * from finish();
rollback;
