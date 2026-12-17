-- RF-013, RF-015 y RF-094 · La búsqueda enseña servicios con su nombre, y el equipo revisa las fotos.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('a4000000-0000-4000-8000-00000000000' || n)::uuid,
       'authenticated', 'authenticated', 'fotos48_' || n || '@ejemplo.test', now(), now()
  from generate_series(1, 3) n;
-- 1: proveedor · 2: soporte · 3: finanzas
delete from public.user_roles where profile_id in ('a4000000-0000-4000-8000-000000000002', 'a4000000-0000-4000-8000-000000000003');
insert into public.user_roles (profile_id, role) values
  ('a4000000-0000-4000-8000-000000000002', 'soporte'), ('a4000000-0000-4000-8000-000000000003', 'finanzas');
insert into public.staff_members (profile_id) values
  ('a4000000-0000-4000-8000-000000000002'), ('a4000000-0000-4000-8000-000000000003');

insert into public.providers (id, owner_id, name, slug, colonia, status) values
  ('a3000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000001', 'Eventos Zyxmarca', 'zyx-marca', 'Centro', 'aprobado');
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('a6000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'Mañana', '09:00', '15:00');
insert into public.resources (id, provider_id, name) values
  ('a5000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'Uno'),
  ('a5000000-0000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000001', 'Dos');
insert into public.services (id, provider_id, category_id, name, capacity_max, active)
select v.id::uuid, 'a3000000-0000-4000-8000-000000000001', c.id, v.nombre, v.cupo, v.activo
  from public.categories c, (values
    ('a2000000-0000-4000-8000-000000000001', 'Salón Zyxnicolás', 200, true),
    ('a2000000-0000-4000-8000-000000000002', 'Terraza Zyxalta', 80, true),
    ('a2000000-0000-4000-8000-000000000003', 'Zyxborrador', 80, false)) v(id, nombre, cupo, activo)
 where c.slug = 'salones';
insert into public.service_resources (service_id, resource_id) values
  ('a2000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001'),
  ('a2000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000002');
insert into public.prices (service_id, unit, amount) values
  ('a2000000-0000-4000-8000-000000000001', 'fijo', 5000), ('a2000000-0000-4000-8000-000000000001', 'fijo', 7000),
  ('a2000000-0000-4000-8000-000000000002', 'fijo', 3000);
insert into public.media (id, provider_id, service_id, type, url, is_main, position) values
  ('a1000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'foto',
   'https://x.test/publico/proveedores/a3000000-0000-4000-8000-000000000001/servicios/s/uno.webp', true, 0),
  ('a1000000-0000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'foto', 'https://x.test/dos.webp', false, 1),
  ('a1000000-0000-4000-8000-000000000003', 'a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002', 'foto', 'https://x.test/tres.webp', true, 0),
  ('a1000000-0000-4000-8000-000000000004', 'a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000003', 'foto', 'https://x.test/borrador.webp', true, 0);

create function pg_temp.como(quien text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

-- ----- Búsqueda
set local role anon;
select results_eq(
  $$ select name, business, capacity_max, price_from, photo from public.search_services('2031-03-10', 50, 'salones') where slug = 'zyx-marca' order by name $$,
  $$ values ('Salón Zyxnicolás', 'Eventos Zyxmarca', 200, 5000::numeric, null::text), ('Terraza Zyxalta', 'Eventos Zyxmarca', 80, 3000, null) $$,
  'cada servicio sale con su nombre, cupo y precio; sin foto mientras no se apruebe');
select results_eq(
  $$ select name from public.search_services('2031-03-10', 150, 'salones') where slug = 'zyx-marca' $$,
  $$ values ('Salón Zyxnicolás') $$, 'el que no tiene cupo no sale, aunque otro del negocio sí');
reset role;
insert into public.resource_slots (resource_id, during, kind) values ('a5000000-0000-4000-8000-000000000001',
  tstzrange('2031-03-10 09:00'::timestamp at time zone 'America/Mazatlan', '2031-03-10 15:00'::timestamp at time zone 'America/Mazatlan'), 'bloqueo');
set local role anon;
select results_eq(
  $$ select name from public.search_services('2031-03-10', null, 'salones') where slug = 'zyx-marca' $$,
  $$ values ('Terraza Zyxalta') $$, 'el ocupado no sale');
select is(
  (select free_count from public.search_nearby_dates('2031-03-10', 10, 'salones') where day = '2031-03-11')
  - (select free_count from public.search_nearby_dates('2031-03-10', 10, 'salones') where day = '2031-03-10'), 1,
  'las fechas cercanas cuentan servicios');
select is((select free_count from public.category_overview('2031-03-10') where slug = 'salones'),
  (select count(*)::int from public.search_services('2031-03-10', null, 'salones')), 'el contador de la categoría coincide');
select results_eq($$ select name, is_free, total from public.search_services_text('zyxnicolas', '2031-03-10') $$,
  $$ values ('Salón Zyxnicolás', false, 1) $$, 'encuentra por el nombre del servicio, sin acentos');
select results_eq($$ select name from public.search_services_text('zyxmarca') order by 1 $$,
  $$ values ('Salón Zyxnicolás'), ('Terraza Zyxalta') $$, 'el nombre del negocio encuentra sus servicios');
select is_empty($$ select 1 from public.search_services_text('zyxborrador') $$, 'un borrador no sale');
select is_empty($$ select 1 from public.search_services_text('%%') $$, 'los comodines se toman como letras');

-- ----- Revisión de fotos
select throws_ok($$ select * from public.admin_fotos() $$, '42501', null, 'sin cuenta no hay cola');
set local role authenticated;
select pg_temp.como('a4000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.admin_revisar_fotos(array['a1000000-0000-4000-8000-000000000001']::uuid[], 'aprobado') $$,
  '42501', null, 'el proveedor no se aprueba solo');
select throws_ok($$ update public.media set url = 'https://x.test/otra.webp' where id = 'a1000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'una foto no se cambia por otra');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('publico', 'proveedores/a3000000-0000-4000-8000-000000000001/servicios/s/uno.webp') $$,
  '42501', null, 'ni se encima su archivo');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('publico', 'proveedores/a3000000-0000-4000-8000-000000000001/servicios/s/nueva.webp') $$,
  'una foto nueva sí se sube');
select pg_temp.como('a4000000-0000-4000-8000-000000000003');
select throws_ok($$ select * from public.admin_fotos() $$, '42501', null, 'Finanzas no revisa fotos');
select pg_temp.como('a4000000-0000-4000-8000-000000000002');
select results_eq($$ select nombre_servicio, count(*)::int from public.admin_fotos() where nombre_negocio = 'Eventos Zyxmarca' group by 1 order by 1 $$,
  $$ values ('Salón Zyxnicolás', 2), ('Terraza Zyxalta', 1) $$, 'Soporte ve las de servicios publicados, no las de borradores');
reset role;
update public.services set publish_requested = true where id = 'a2000000-0000-4000-8000-000000000003';
set local role authenticated;
select results_eq($$ select distinct nombre_servicio, primera from public.admin_fotos() where nombre_negocio = 'Eventos Zyxmarca' order by 1 $$,
  $$ values ('Salón Zyxnicolás', false), ('Terraza Zyxalta', false), ('Zyxborrador', true) $$, 'las de un servicio que pide publicarse salen como primera vez');
reset role;
update public.services set publish_requested = false where id = 'a2000000-0000-4000-8000-000000000003';
set local role authenticated;
select throws_ok($$ select public.admin_revisar_fotos(array['a1000000-0000-4000-8000-000000000002']::uuid[], 'rechazado', '') $$,
  '22023', 'Escribe por qué no se aprueba', 'rechazar pide un motivo');
select throws_ok($$ select public.admin_revisar_fotos(array['a1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000003']::uuid[], 'aprobado') $$,
  '22023', null, 'un servicio a la vez');
select throws_ok($$ select public.admin_revisar_fotos('{}'::uuid[], 'aprobado') $$, 'P0002', null, 'sin fotos no hace nada');
select lives_ok($$ select public.admin_revisar_fotos(array['a1000000-0000-4000-8000-000000000001']::uuid[], 'aprobado') $$, 'aprueba');
select lives_ok($$ select public.admin_revisar_fotos(array['a1000000-0000-4000-8000-000000000002']::uuid[], 'rechazado', 'Trae un teléfono') $$, 'rechaza');
select pg_temp.como('a4000000-0000-4000-8000-000000000001');
select results_eq($$ select type, data ->> 'nota' from public.notifications where user_id = 'a4000000-0000-4000-8000-000000000001' and type like 'fotos%' order by type $$,
  $$ values ('fotos_aprobadas', null::text), ('fotos_rechazadas', 'Trae un teléfono') $$, 'al proveedor le llega el aviso');
set local role anon;
select is((select photo from public.search_services('2031-03-12', null, 'salones') where name = 'Salón Zyxnicolás'),
  'https://x.test/publico/proveedores/a3000000-0000-4000-8000-000000000001/servicios/s/uno.webp', 'la aprobada ya sale en la búsqueda');
reset role;
select is((select count(*)::int from public.audit_logs where action = 'revisar_fotos' and entity_id = 'a2000000-0000-4000-8000-000000000001'), 2, 'queda en la bitácora');
select * from finish();
rollback;
