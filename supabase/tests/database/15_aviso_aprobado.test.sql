-- Bloque B1 · RF-056 y RF-085: al aprobarse un negocio, su dueño recibe el aviso.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '9f000000-0000-4000-8000-000000000001',
        'authenticated', 'authenticated', 'aviso1@ejemplo.test', '{"full_name": "Prueba"}', now(), now());
select set_config('request.jwt.claims',
  json_build_object('sub', '9f000000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.guardar_negocio('Salón Aviso', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550199', null);
reset role;

select is((select count(*) from public.notifications
            where user_id = '9f000000-0000-4000-8000-000000000001'), 0::bigint, 'sin aprobar no hay aviso');
update public.providers set status = 'aprobado' where name = 'Salón Aviso';
select is((select type from public.notifications
            where user_id = '9f000000-0000-4000-8000-000000000001'), 'negocio_aprobado',
  'al aprobarse llega el aviso');
update public.providers set status = 'aprobado', name = 'Salón Aviso 2' where name = 'Salón Aviso';
select is((select count(*) from public.notifications
            where user_id = '9f000000-0000-4000-8000-000000000001'), 1::bigint,
  'no se repite si ya estaba aprobado');

select * from finish();
rollback;
