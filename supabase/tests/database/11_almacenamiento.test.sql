-- Carga de archivos: cubetas y quién puede subir y leer en cada carpeta.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9b000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'archivos' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba'), now(), now())
  returning id
$$;

create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated', 'aal', 'aal2',
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;

create temp table c as select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as otro, pg_temp.cuenta(3) as admin;
-- Cuenta del equipo con rol de dueño (1.11); las sesiones de prueba entran con dos pasos.
update public.user_roles set role = 'dueno' where profile_id = (select admin from c);
insert into public.staff_members (profile_id) select admin from c;
create temp table n (id uuid);
grant select on c, n to authenticated, anon;
grant insert on n to authenticated;

select is((select public from storage.buckets where id = 'publico'), true, 'la cubeta publico se ve sin sesión');
select is((select public from storage.buckets where id = 'privado'), false, 'la cubeta privado no');
select is((select file_size_limit from storage.buckets where id = 'privado'), 10485760::bigint, 'máximo 10 MB por archivo');

set local role authenticated;
select pg_temp.como((select dueno from c));
insert into n select public.guardar_negocio('Salón Archivos', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550100', null);

-- publico: fotos del negocio solo en la carpeta propia
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('publico', 'proveedores/%s/foto.webp') $$, (select id from n)),
  'el dueño sube fotos a la carpeta de su negocio');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('publico', 'usuarios/%s/avatar.webp') $$, (select dueno from c)),
  'cada cuenta sube su foto de perfil a su carpeta');

select pg_temp.como((select otro from c));
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('publico', 'proveedores/%s/intruso.webp') $$, (select id from n)),
  '42501', null, 'otra cuenta no sube a la carpeta de un negocio ajeno');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('publico', 'usuarios/%s/avatar.webp') $$, (select dueno from c)),
  '42501', null, 'ni a la foto de perfil de otra cuenta');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('publico', 'proveedores/no-es-un-id/foto.webp') $$,
  '42501', null, 'una carpeta con un id inválido se rechaza sin romper la consulta');

-- privado: documentos solo del dueño, y solo en documentos/
select pg_temp.como((select dueno from c));
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('privado', 'proveedores/%s/documentos/ine.pdf') $$, (select id from n)),
  'el dueño sube sus documentos');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('privado', 'proveedores/%s/otra-cosa.pdf') $$, (select id from n)),
  '42501', null, 'en privado solo se sube a documentos/');

select pg_temp.como((select otro from c));
select is((select count(*) from storage.objects where bucket_id = 'privado'), 0::bigint,
  'otra cuenta no ve los documentos');

select pg_temp.como((select admin from c));
select is((select count(*) from storage.objects where bucket_id = 'privado' and name like '%/documentos/ine.pdf'), 1::bigint,
  'administración sí los ve (para aprobar)');

set local role anon;
select is((select count(*) from storage.objects where bucket_id = 'publico' and name like 'proveedores/%/foto.webp'), 1::bigint,
  'las fotos públicas se ven sin sesión');

reset role;
select * from finish();
rollback;
