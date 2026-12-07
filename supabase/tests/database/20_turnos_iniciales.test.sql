-- RF-067: al aprobarse un negocio recibe turnos de arranque y por eso aparece en la búsqueda.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '9f200000-0000-4000-8000-000000000001',
        'authenticated', 'authenticated', 'turnos1@ejemplo.test', '{"full_name": "Prueba"}', now(), now());
select set_config('request.jwt.claims',
  json_build_object('sub', '9f200000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.guardar_negocio('Salón Turnos', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550188', null);
reset role;

create temp table negocio as select id from public.providers where name = 'Salón Turnos';
create function pg_temp.turnos() returns text language sql as $$
  select string_agg(name || ' ' || start_time || '-' || end_time, ', ' order by start_time)
  from public.shifts where provider_id = (select id from negocio)
$$;

select is(pg_temp.turnos(), null, 'sin aprobar no tiene turnos');

update public.providers set status = 'aprobado' where id = (select id from negocio);
select is(pg_temp.turnos(), 'Matutino 10:00:00-15:00:00, Vespertino 18:00:00-01:00:00',
  'al aprobarse recibe los dos turnos');

-- Con un servicio y su recurso ya sale en la búsqueda.
with s as (
  insert into public.services (provider_id, category_id, name, active)
  select n.id, c.id, 'Renta del salón', true from negocio n, public.categories c where c.slug = 'salones'
  returning id, provider_id
), r as (
  insert into public.resources (provider_id, name) select provider_id, 'Salón' from s returning id
)
insert into public.service_resources (service_id, resource_id) select s.id, r.id from s, r;
select ok(exists(select 1 from public.search_providers(current_date + 30, null, 'salones')
                  where name = 'Salón Turnos'), 'aparece en la búsqueda');

-- Si el proveedor ya tiene los suyos, volver a aprobarlo no los repite ni los cambia.
delete from public.shifts where provider_id = (select id from negocio) and name = 'Matutino';
update public.providers set status = 'suspendido' where id = (select id from negocio);
update public.providers set status = 'aprobado' where id = (select id from negocio);
select is(pg_temp.turnos(), 'Vespertino 18:00:00-01:00:00', 'respeta los turnos que ya había');

select ok(not has_function_privilege('authenticated', 'private.crear_turnos_iniciales(uuid)', 'execute'),
  'nadie de la app puede llamar la función');

select * from finish();
rollback;
