-- Bloque A1 · RF-015: buscar negocios por nombre o palabra clave.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000031',
        'authenticated', 'authenticated', 'texto@ejemplo.test', now(), now());
insert into public.providers (id, owner_id, name, slug, colonia, status, description) values
  ('93000000-0000-4000-8000-000000000311', '91000000-0000-4000-8000-000000000031',
   'Salón Zyxjacarandas', 'texto-uno', 'Qwertylandia', 'aprobado', 'Un lugar con jardín'),
  ('93000000-0000-4000-8000-000000000312', '91000000-0000-4000-8000-000000000031',
   'Hacienda Real Zyxjaca', 'texto-dos', 'Centro', 'aprobado', null),
  ('93000000-0000-4000-8000-000000000313', '91000000-0000-4000-8000-000000000031',
   'Zyxjaca Pendiente', 'texto-tres', 'Centro', 'pendiente', null),
  ('93000000-0000-4000-8000-000000000314', '91000000-0000-4000-8000-000000000031',
   'Zyxjaca Sin Servicios', 'texto-cuatro', 'Centro', 'aprobado', null);
insert into public.shifts (provider_id, name, start_time, end_time)
values ('93000000-0000-4000-8000-000000000311', 'Mañana', '09:00', '15:00');
insert into public.resources (id, provider_id, name)
values ('95000000-0000-4000-8000-000000000311', '93000000-0000-4000-8000-000000000311', 'Salón');
insert into public.services (id, provider_id, category_id, name, capacity_max, included_items, active)
select v.id::uuid, v.proveedor::uuid, c.id, v.nombre, 250, v.incluye, v.activo
  from public.categories c,
       (values
         ('94000000-0000-4000-8000-000000000311', '93000000-0000-4000-8000-000000000311', 'Renta', array['Alberca zyxtemplada'], true),
         ('94000000-0000-4000-8000-000000000312', '93000000-0000-4000-8000-000000000312', 'Renta', '{}'::text[], true),
         ('94000000-0000-4000-8000-000000000313', '93000000-0000-4000-8000-000000000312', 'Zyxoculto', '{}'::text[], false),
         ('94000000-0000-4000-8000-000000000314', '93000000-0000-4000-8000-000000000313', 'Renta', '{}'::text[], true)
       ) as v(id, proveedor, nombre, incluye, activo)
 where c.slug = 'salones';
insert into public.service_resources (service_id, resource_id)
values ('94000000-0000-4000-8000-000000000311', '95000000-0000-4000-8000-000000000311');
insert into public.prices (service_id, unit, amount) values
  ('94000000-0000-4000-8000-000000000311', 'fijo', 18000),
  ('94000000-0000-4000-8000-000000000311', 'fijo', 15000);
insert into public.media (provider_id, service_id, type, url, moderation_status, is_main) values
  ('93000000-0000-4000-8000-000000000311', '94000000-0000-4000-8000-000000000311', 'foto', 'https://ejemplo.test/pendiente.jpg', 'pendiente', true),
  ('93000000-0000-4000-8000-000000000311', '94000000-0000-4000-8000-000000000311', 'foto', 'https://ejemplo.test/aprobada.jpg', 'aprobado', false);

select results_eq(
  $$ select slug, total from public.search_text('zyxjaca') $$,
  $$ values ('texto-dos', 2), ('texto-uno', 2) $$,
  'encuentra por parte del nombre; no salen pendientes ni sin servicios');
select results_eq(
  $$ select slug from public.search_text('  SALON zyxjacarándas ') $$,
  $$ values ('texto-uno') $$, 'no distingue mayúsculas, acentos ni espacios de sobra');
select results_eq(
  $$ select category_slug, capacity_max, price_from, price_unit, photo, is_free
       from public.search_text('zyxjacarandas') $$,
  $$ values ('salones', 250, 15000::numeric, 'fijo', 'https://ejemplo.test/aprobada.jpg', null::boolean) $$,
  'trae categoría, cupo, precio más bajo y solo la foto aprobada; sin fecha no dice si está libre');
select results_eq(
  $$ select slug from public.search_text('qwertylandia') $$,
  $$ values ('texto-uno') $$, 'encuentra por colonia');
select results_eq(
  $$ select slug from public.search_text('zyxtemplada') $$,
  $$ values ('texto-uno') $$, 'encuentra por lo que incluye un servicio');
select results_eq(
  $$ select slug from public.search_text('hacienda real zyx') $$,
  $$ values ('texto-dos') $$, 'frase completa');
select is_empty($$ select 1 from public.search_text('zyxoculto') $$,
  'un servicio sin publicar no cuenta');
select is_empty($$ select 1 from public.search_text('z') $$, 'con una sola letra no busca');
select is_empty($$ select 1 from public.search_text('%%') $$, 'los comodines se toman como letras');
select results_eq(
  $$ select slug, is_free from public.search_text('zyxjaca', '2031-03-10') $$,
  $$ values ('texto-dos', false), ('texto-uno', true) $$,
  'con fecha dice quién tiene algo libre ese día');
select results_eq(
  $$ select count(*)::int, max(total) from public.search_text('zyxjaca', null, 1) $$,
  $$ values (1, 2) $$, 'respeta el límite pero dice el total');
select ok(
  has_function_privilege('anon', 'public.search_text(text,date,integer)', 'execute')
  and not has_function_privilege('anon', 'private.sin_acentos(text)', 'execute'),
  'se puede buscar sin cuenta; la función interna no se expone');

select * from finish();
rollback;
