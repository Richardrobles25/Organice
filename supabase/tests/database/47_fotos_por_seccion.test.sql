-- Bloque B1 · RF-060 · Fotos por sección: hasta 20 por servicio y de menos de 1 MB.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '9f000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'fotos1@ejemplo.test', '{"full_name": "Prueba"}', now(), now());
create temp table s (id uuid, negocio uuid);
grant select, insert, update on s to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "9f000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select public.guardar_negocio('Salón Fotos', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550102', null);
insert into s select public.guardar_servicio(null, '{"nombre": "Salón", "categoria": "salones",
  "tipo": "principal", "publicar": false, "tarifas": []}'::jsonb);
update s set negocio = (select provider_id from public.services where services.id = s.id);

create function pg_temp.foto(seccion text) returns void language sql as $$
  insert into public.media (provider_id, service_id, type, url, section)
  select negocio, id, 'foto', 'https://ejemplo.test/f.webp', seccion from s
$$;

select lives_ok($$ select pg_temp.foto('Pista de baile') $$, 'el dueño pone una foto en una sección');
select throws_ok($$ select pg_temp.foto('Llama 311 555 0199') $$, '23514', null, 'sin teléfonos');
select throws_ok($$ select pg_temp.foto('misalon.com') $$, '23514', null, 'sin enlaces');
select throws_ok($$ select pg_temp.foto('portada') $$, '23514', null, 'portada es del negocio');
select lives_ok($$ select pg_temp.foto(null) from generate_series(1, 19) $$, 'caben 20');
select throws_ok($$ select pg_temp.foto(null) $$, '23514', 'Cada servicio puede tener hasta 20 fotos',
  'la 21 no entra');
select lives_ok($$ update public.media set section = 'Cocina' where service_id = (select id from s) $$,
  'con 20 fotos se pueden cambiar de sección');

reset role;
select is((select file_size_limit from storage.buckets where id = 'publico'), 1048576::bigint,
  'máximo 1 MB por foto');
select * from finish();
rollback;
