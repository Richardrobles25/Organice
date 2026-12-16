-- Bloque A1 · RF-016 y RF-017: la búsqueda trae lo necesario para filtrar y ordenar.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000030',
        'authenticated', 'authenticated', 'filtros@ejemplo.test', now(), now());
insert into public.providers (id, owner_id, name, slug, colonia, status, lat, lng)
values ('93000000-0000-4000-8000-000000000030', '91000000-0000-4000-8000-000000000030',
        'Salón de filtros', 'salon-filtros', 'Centro', 'aprobado', 21.5, -104.9);
insert into public.shifts (provider_id, name, start_time, end_time)
values ('93000000-0000-4000-8000-000000000030', 'Mañana', '09:00', '15:00');
insert into public.resources (id, provider_id, name)
values ('95000000-0000-4000-8000-000000000030', '93000000-0000-4000-8000-000000000030', 'Salón');
insert into public.services (id, provider_id, category_id, name, capacity_max, included_items, active)
select v.id::uuid, '93000000-0000-4000-8000-000000000030', c.id, v.nombre, 150, v.incluye, v.activo
  from public.categories c,
       (values ('94000000-0000-4000-8000-000000000031', 'Renta', array['Sonido', 'Alberca'], true),
               ('94000000-0000-4000-8000-000000000032', 'Renta con cocina', array['Cocina', 'Alberca'], true),
               ('94000000-0000-4000-8000-000000000033', 'Oculto', array['Secreto'], false)
       ) as v(id, nombre, incluye, activo)
 where c.slug = 'salones';
insert into public.service_resources (service_id, resource_id)
select id, '95000000-0000-4000-8000-000000000030' from public.services
 where provider_id = '93000000-0000-4000-8000-000000000030';

select results_eq(
  $$ select included_items from public.search_providers('2031-03-10', 100, 'salones')
      where slug = 'salon-filtros' $$,
  $$ values (array['Alberca', 'Cocina', 'Sonido']) $$,
  'junta sin repetir lo que incluyen los servicios publicados; los ocultos no cuentan');
select results_eq(
  $$ select lat, lng, bookings_count from public.search_providers('2031-03-10', 100, 'salones')
      where slug = 'salon-filtros' $$,
  $$ values (21.5::double precision, -104.9::double precision, 0) $$,
  'trae la ubicación y cero reservas');

-- Dos reservas: solo la confirmada cuenta.
insert into public.events (id, user_id, name)
values ('97000000-0000-4000-8000-000000000030', '91000000-0000-4000-8000-000000000030', 'Fiesta');
insert into public.bookings (event_id, user_id, provider_id, service_id, resource_id, during, status, total,
  deposit_amount, commission_rate, commission_amount, cancelled_at, cancelled_by)
values
  ('97000000-0000-4000-8000-000000000030', '91000000-0000-4000-8000-000000000030', '93000000-0000-4000-8000-000000000030',
   '94000000-0000-4000-8000-000000000031', '95000000-0000-4000-8000-000000000030',
   tstzrange('2031-05-01 15:00+00', '2031-05-01 21:00+00'), 'confirmada', 1000, 300, 0.1, 100, null, null),
  ('97000000-0000-4000-8000-000000000030', '91000000-0000-4000-8000-000000000030', '93000000-0000-4000-8000-000000000030',
   '94000000-0000-4000-8000-000000000031', '95000000-0000-4000-8000-000000000030',
   tstzrange('2031-05-02 15:00+00', '2031-05-02 21:00+00'), 'cancelada', 1000, 300, 0.1, 100, now(), 'usuario');
select results_eq(
  $$ select bookings_count from public.search_providers('2031-03-10', 100, 'salones')
      where slug = 'salon-filtros' $$,
  $$ values (1) $$, 'cuenta las reservas confirmadas, no las canceladas');

select ok(has_function_privilege('anon', 'public.search_providers(date,integer,text)', 'execute'),
  'se sigue pudiendo buscar sin cuenta');

select * from finish();
rollback;
