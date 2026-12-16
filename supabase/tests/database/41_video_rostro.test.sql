-- Bloque B1 · RF-057 y RF-085 · Video del rostro: permiso, código de un solo uso, quién lo ve y
-- cuándo se borra.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('b4100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'rostro' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated',
    'aal', 'aal2', 'amr', json_build_array(json_build_object('method', 'totp',
    'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;
create temp table c as select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as otro,
  pg_temp.cuenta(3) as soporte, pg_temp.cuenta(4) as finanzas;
delete from public.user_roles where profile_id in (select soporte from c union select finanzas from c);
insert into public.user_roles (profile_id, role)
  select soporte, 'soporte' from c union all select finanzas, 'finanzas' from c;
insert into public.staff_members (profile_id) select soporte from c union all select finanzas from c;
create temp table t (n int, v jsonb);
create temp table neg (id uuid);
grant select on c to authenticated, anon;
grant select, insert on t, neg to authenticated, anon, service_role;

-- ============================================================ Pedir el código
set local role authenticated;
select pg_temp.como((select dueno from c));
select throws_ok($$ select public.rostro_iniciar('1.0') $$, '42501', null, 'sin negocio no hay código');
insert into neg select public.guardar_negocio('Salón Rostro', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550141', null);
select throws_ok($$ select public.rostro_iniciar(' ') $$, '22023', null, 'sin su permiso no hay código');
insert into t select 1, public.rostro_iniciar('1.0');
insert into t select 2, public.rostro_iniciar('1.0');
select is(jsonb_array_length((select v -> 'movimientos' from t where n = 2)), 3, 'pide 3 movimientos');
select is((select count(distinct x) from t, jsonb_array_elements_text(v -> 'movimientos') x where n = 2),
  3::bigint, 'y no se repiten');
select ok(length((select v ->> 'token' from t where n = 2)) >= 32, 'el código no se puede adivinar');
select throws_ok($$ select * from public.face_checks $$, '42501', null, 'nadie lee los intentos directo');
select is((public.rostro_estado() ->> 'abierto')::boolean, false, 'el teléfono todavía no lo abre');
reset role;
select is((select count(*) from public.consents where profile_id = (select dueno from c)
           and document = 'video_rostro'), 2::bigint, 'cada permiso queda registrado con su versión');
select is((select count(*) from public.face_checks where token_hash in (select v ->> 'token' from t)),
  0::bigint, 'el código no se guarda tal cual');

-- ============================================================ El teléfono, sin sesión
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(format($$ select public.rostro_abrir(%L) $$, (select v ->> 'token' from t where n = 1)),
  'P0002', null, 'al pedir otro código, el anterior deja de servir');
select throws_ok($$ select public.rostro_abrir('inventado') $$, 'P0002', null, 'uno inventado no sirve');
select is(public.rostro_abrir((select v ->> 'token' from t where n = 2)) ->> 'negocio', 'Salón Rostro',
  'abre el código y ve de qué negocio es');
select is((select array_agg(k order by k) from jsonb_object_keys(
  public.rostro_abrir((select v ->> 'token' from t where n = 2))) k),
  array['movimientos', 'negocio', 'vence'], 'y nada más');
select throws_ok(format($$ select public.rostro_ruta(%L, 'mp4') $$, (select v ->> 'token' from t where n = 2)),
  '42501', null, 'la ruta del video solo la pide el servidor');
select throws_ok(format($$ select public.rostro_terminar(%L, 90000) $$, (select v ->> 'token' from t where n = 2)),
  '42501', null, 'y solo el servidor lo da por terminado');
select throws_ok($$ select public.rostro_por_borrar() $$, '42501', null, 'ni se puede pedir la lista por borrar');

-- ============================================================ El servidor
set local role service_role;
select throws_ok(format($$ select public.rostro_ruta(%L, 'html') $$, (select v ->> 'token' from t where n = 2)),
  '22023', null, 'solo acepta formatos de video');
select ok(public.rostro_ruta((select v ->> 'token' from t where n = 2), 'mp4')
  like (select id from neg) || '/%.mp4', 'el video va en la carpeta del negocio');
select throws_ok(format($$ select public.rostro_terminar(%L, 100) $$, (select v ->> 'token' from t where n = 2)),
  '22023', null, 'un archivo vacío no cuenta');
select lives_ok(format($$ select public.rostro_terminar(%L, 600000) $$, (select v ->> 'token' from t where n = 2)),
  'registra el video');
select throws_ok(format($$ select public.rostro_ruta(%L, 'mp4') $$, (select v ->> 'token' from t where n = 2)),
  'P0002', null, 'el código ya usado no sirve otra vez');

set local role authenticated;
select pg_temp.como((select dueno from c));
select isnt((select ruta from public.mis_documentos() where tipo = 'video_rostro'), null,
  'queda en sus documentos');
select is((public.rostro_estado() ->> 'terminado')::boolean, true, 'la computadora ve que terminó');
select throws_ok(format($$ select public.guardar_documento('video_rostro', 'proveedores/%s/documentos/x.mp4', 'x.mp4', 10) $$,
  (select id from neg)), '42501', null, 'no se puede poner otro archivo en lugar del video');

-- ============================================================ Quién lo ve
reset role;
insert into storage.objects (bucket_id, name)
  select 'identidad', file_path from public.provider_documents where type = 'video_rostro'
    and provider_id = (select id from neg);
create temp table doc as select id from public.provider_documents where type = 'video_rostro'
  and provider_id = (select id from neg);
grant select on doc to authenticated;
set local role authenticated;
select is((select count(*) from storage.objects where bucket_id = 'identidad'), 0::bigint,
  'ni el proveedor puede bajar el video');
select throws_ok(format($$ select public.admin_video_rostro(%L) $$, (select id from doc)), '42501', null,
  'ni ver su revisión');
select pg_temp.como((select finanzas from c));
select is((select count(*) from storage.objects where bucket_id = 'identidad'), 0::bigint, 'Finanzas no lo ve');
select pg_temp.como((select soporte from c));
select is((select count(*) from storage.objects where bucket_id = 'identidad'), 1::bigint,
  'quien aprueba negocios sí');
select is(jsonb_array_length(public.admin_video_rostro((select id from doc)) -> 'movimientos'), 3,
  'con los movimientos que se pidieron');

-- ============================================================ Cuándo se borra
set local role service_role;
select is((select count(*) from public.rostro_por_borrar()), 0::bigint, 'mientras se revisa, se queda');
reset role;
update public.providers set submitted_at = now(), status = 'pendiente' where id = (select id from neg);
set local role authenticated;
select pg_temp.como((select soporte from c));
select public.admin_revisar_negocio((select id from neg), 'aprobado', null);
set local role service_role;
select is((select count(*) from public.rostro_por_borrar()), 1::bigint, 'al aprobar, toca borrarlo');
select public.rostro_borrado(array(select id from public.rostro_por_borrar()));
select is((select count(*) from public.rostro_por_borrar()), 0::bigint, 'y borrado ya no vuelve a salir');
set local role authenticated;
select is((public.admin_video_rostro((select id from doc)) ->> 'borrado')::boolean, true,
  'el equipo ve que ya se borró');

-- Una solicitud parada 30 días: se quita el documento para pedirlo de nuevo.
reset role;
update public.providers set status = 'falta_info', verified_at = null where id = (select id from neg);
alter table public.provider_documents disable trigger user;
update public.provider_documents set updated_at = now() - interval '31 days' where id = (select id from doc);
alter table public.provider_documents enable trigger user;
select count(*) from public.rostro_por_borrar();
select is((select count(*) from public.provider_documents where id = (select id from doc)), 0::bigint,
  'a los 30 días parada, el video se vuelve a pedir');

select * from finish();
rollback;
