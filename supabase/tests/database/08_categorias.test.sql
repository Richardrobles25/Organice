-- Bloque A1 · RF-014: resumen de categorías.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

-- Una categoría propia de la prueba para controlar el precio y el contador sin depender del seed.
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000002',
        'authenticated', 'authenticated', 'categorias@ejemplo.test', now(), now());
insert into public.providers (id, owner_id, name, slug, status) values
  ('93000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000002',
   'Pastelería de prueba', 'pasteleria-categorias', 'aprobado'),
  ('93000000-0000-4000-8000-000000000003', '91000000-0000-4000-8000-000000000002',
   'Pastelería pendiente', 'pasteleria-pendiente', 'pendiente');
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('96000000-0000-4000-8000-000000000003', '93000000-0000-4000-8000-000000000002', 'Día', '09:00', '20:00'),
  ('96000000-0000-4000-8000-000000000004', '93000000-0000-4000-8000-000000000003', 'Día', '09:00', '20:00');
insert into public.resources (id, provider_id, name) values
  ('95000000-0000-4000-8000-000000000003', '93000000-0000-4000-8000-000000000002', 'Cocina'),
  ('95000000-0000-4000-8000-000000000004', '93000000-0000-4000-8000-000000000003', 'Cocina');
insert into public.services (id, provider_id, category_id, name)
select '94000000-0000-4000-8000-000000000003'::uuid, '93000000-0000-4000-8000-000000000002'::uuid, id, 'Pastel' from public.categories where slug = 'pasteleria'
union all
select '94000000-0000-4000-8000-000000000004'::uuid, '93000000-0000-4000-8000-000000000003'::uuid, id, 'Pastel barato' from public.categories where slug = 'pasteleria';
insert into public.service_resources (service_id, resource_id) values
  ('94000000-0000-4000-8000-000000000003', '95000000-0000-4000-8000-000000000003'),
  ('94000000-0000-4000-8000-000000000004', '95000000-0000-4000-8000-000000000004');
-- El de la pastelería sin aprobar es más barato: no debe contar para "desde".
insert into public.prices (service_id, unit, amount) values
  ('94000000-0000-4000-8000-000000000003', 'persona', 1),
  ('94000000-0000-4000-8000-000000000004', 'persona', 0.5);
-- Un precio más bajo que el de todo el seed, solo con el proveedor aprobado.
update public.prices set amount = 0.75 where service_id = '94000000-0000-4000-8000-000000000003';

select results_eq($$ select slug from public.category_overview() $$,
  $$ values ('salones'), ('catering'), ('espectaculos'), ('mobiliario'), ('decoracion'), ('fotografia'), ('pasteleria') $$,
  'las 7 categorías, en el orden de la especificación');
select ok((select bool_and(free_count is null) from public.category_overview()),
  'sin fecha el contador viene vacío');
select results_eq(
  $$ select price_from, price_unit from public.category_overview() where slug = 'pasteleria' $$,
  $$ values (0.75::numeric, 'persona') $$, 'el precio "desde" usa solo proveedores aprobados');
select ok((select free_count from public.category_overview('2031-05-10') where slug = 'pasteleria') >= 1,
  'con fecha cuenta al proveedor libre');


insert into public.resource_slots (resource_id, during, kind)
values ('95000000-0000-4000-8000-000000000003',
        tstzrange('2031-05-11 08:00'::timestamp at time zone 'America/Mazatlan',
                  '2031-05-11 21:00'::timestamp at time zone 'America/Mazatlan'), 'bloqueo');
select is(
  (select free_count from public.category_overview('2031-05-10') where slug = 'pasteleria')
  - (select free_count from public.category_overview('2031-05-11') where slug = 'pasteleria'), 1,
  'un día ocupado cuenta uno menos');
select ok((select free_count from public.category_overview('2020-01-01') where slug = 'pasteleria') = 0,
  'una fecha pasada no tiene nada libre');
select ok(has_function_privilege('anon', 'public.category_overview(date)', 'execute'),
  'se puede ver sin cuenta');
select is((select count(*)::int from public.category_overview() where slug not in
  ('salones','catering','espectaculos','mobiliario','decoracion','fotografia','pasteleria')), 0,
  'no aparece nada fuera de las 7 categorías');
select * from finish();
rollback;
