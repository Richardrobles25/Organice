-- Bloque B1 · Auditoría del alta y catálogo del proveedor: lo que el proveedor no puede hacer
-- escribiendo directo en las tablas (RF-056, RF-057, RF-062, RF-085).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select
  s.id as servicio, s.provider_id as negocio, p.owner_id as dueno,
  (select r.requisito from private.requisitos_aplicables(s.id) r where r.obligatorio limit 1) as requisito,
  (select r.lugar from private.requisitos_aplicables(s.id) r where r.obligatorio limit 1) as lugar
from public.services s join public.providers p on p.id = s.provider_id
where s.id = '40000000-0000-4000-8000-000000000001';
grant select on d to authenticated;

-- Un permiso del proveedor sin aprobar, para intentar aprobarlo él mismo.
insert into public.provider_permits (provider_id, requirement_id, place, file_path, status)
select negocio, requisito, lugar, 'privado/prueba.pdf', 'en_revision' from d
on conflict (provider_id, requirement_id, place) do update set status = 'en_revision', file_path = 'privado/prueba.pdf';
-- El servicio queda sin publicar.
update public.services set active = false where id = (select servicio from d);

set local role authenticated;
select pg_temp.como((select dueno from d));

select throws_ok($$ update public.services set active = true where id = (select servicio from d) $$,
  '42501', null, 'El proveedor no publica su servicio escribiendo directo en la tabla');
select throws_ok($$ update public.services set name = 'Otro nombre' where id = (select servicio from d) $$,
  '42501', null, 'Tampoco edita el servicio directo (solo con guardar_servicio)');
select throws_ok($$ insert into public.services (provider_id, name, active) select negocio, 'Pirata', true from d $$,
  '42501', null, 'No crea servicios publicados directo en la tabla');
select throws_ok($$ delete from public.services where id = (select servicio from d) $$,
  '42501', null, 'No borra servicios directo en la tabla');

-- Permisos: solo administración los revisa.
update public.provider_permits set status = 'aprobado', reviewed_at = now()
 where provider_id = (select negocio from d);
reset role;
select is((select count(*)::int from public.provider_permits where provider_id = (select negocio from d) and status = 'aprobado'
           and file_path = 'privado/prueba.pdf'), 0, 'El proveedor no aprueba sus propios permisos');
set local role authenticated;
select pg_temp.como((select dueno from d));

-- El negocio: el estado, la comisión y la verificación no se tocan directo.
select throws_ok($$ update public.providers set status = 'aprobado' where id = (select negocio from d) $$,
  '42501', null, 'El proveedor no cambia el estado de su negocio');
select throws_ok($$ update public.providers set verified_at = now() where id = (select negocio from d) $$,
  '42501', null, 'Ni se marca como verificado');
select throws_ok($$ update public.providers set is_founder = true where id = (select negocio from d) $$,
  '42501', null, 'Ni se pone como fundador');

-- Fotos: la moderación es de administración.
select throws_ok($$ update public.media set moderation_status = 'aprobado' where provider_id = (select negocio from d) $$,
  '42501', null, 'El proveedor no aprueba la moderación de sus fotos');
select lives_ok($$ insert into public.media (provider_id, service_id, type, url, section, position)
                   select negocio, servicio, 'foto', 'publico/x.jpg', 'galeria', 99 from d $$,
  'Sí sube fotos a su propio servicio');

-- Documentos: un proveedor no ve los de otro.
select pg_temp.como('20000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.provider_documents where provider_id = (select negocio from d)), 0,
  'Otro proveedor no ve los documentos de este negocio');
select throws_ok($$ insert into public.media (provider_id, type, url, section, position)
                   select negocio, 'foto', 'publico/y.jpg', 'galeria', 1 from d $$,
  '42501', null, 'Ni sube fotos al negocio de otro');

-- La base rechaza publicar sin permisos, aunque lo intente una función con todos los permisos.
reset role;
select throws_ok($$ update public.services set active = true where id = (select servicio from d) $$,
  'ORNAL', null, 'La base no deja publicar un servicio con permisos pendientes');
-- Aprobados por administración, ya se puede.
insert into public.provider_permits (provider_id, requirement_id, place, file_path, status)
select (select negocio from d), r.requisito, r.lugar, 'privado/ok.pdf', 'aprobado'
  from private.requisitos_aplicables((select servicio from d)) r where r.obligatorio
on conflict (provider_id, requirement_id, place) do update set status = 'aprobado';
select lives_ok($$ update public.services set active = true where id = (select servicio from d) $$,
  'Con los permisos aprobados el servicio sí se publica');

select * from finish();
rollback;
