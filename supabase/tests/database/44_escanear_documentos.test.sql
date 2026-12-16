-- Bloque B1 · RF-056 y RF-062 · Escanear con código QR: quién pide el código, qué deja hacer y que el
-- archivo queda registrado igual que uno subido a mano.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('b4200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'escaner' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table c as select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as otro;
create temp table t (n int, v jsonb);
create temp table neg (id uuid);
create temp table ser (id uuid, requisito uuid);
grant select on c to authenticated, anon;
grant select, insert on t, neg, ser to authenticated, anon, service_role;
create function pg_temp.tok(k int) returns text language sql as $$ select v ->> 'token' from t where n = k $$;

-- ============================================================ Pedir el código
set local role authenticated;
select pg_temp.como((select dueno from c));
select throws_ok($$ select public.escaneo_iniciar('identificacion') $$, '42501', null, 'sin negocio no hay código');
insert into neg select public.guardar_negocio('Salón Escáner', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550142', null);
select throws_ok($$ select public.escaneo_iniciar('acta_constitutiva') $$, '22023', null,
  'no se escanea un documento que no se le pide');
select throws_ok($$ select public.escaneo_iniciar('video_rostro') $$, '22023', null,
  'el video del rostro no entra por aquí');
insert into t select 1, public.escaneo_iniciar('identificacion');
insert into t select 2, public.escaneo_iniciar('identificacion');
select ok(length(pg_temp.tok(2)) >= 32, 'el código no se puede adivinar');
select throws_ok($$ select * from public.document_scans $$, '42501', null, 'nadie lee los escaneos directo');
select is((public.escaneo_estado(pg_temp.tok(2)) ->> 'abierto')::boolean, false, 'el teléfono todavía no lo abre');
select is((public.escaneo_estado(pg_temp.tok(1)) ->> 'vencido')::boolean, true, 'al pedir otro, el anterior se vence');
select pg_temp.como((select otro from c));
select is(public.escaneo_estado(pg_temp.tok(2)), null, 'otra cuenta no ve cómo va');
reset role;
select is((select count(*) from public.document_scans where token_hash in (select v ->> 'token' from t)), 0::bigint,
  'el código no se guarda tal cual');

-- ============================================================ El teléfono, sin sesión
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(format($$ select public.escaneo_abrir(%L) $$, pg_temp.tok(1)), 'P0002', null, 'el código viejo no sirve');
select throws_ok($$ select public.escaneo_abrir('inventado') $$, 'P0002', null, 'uno inventado tampoco');
select is((select array_agg(k order by k) from jsonb_object_keys(public.escaneo_abrir(pg_temp.tok(2))) k),
  array['negocio', 'permiso', 'tipo', 'vence'], 'solo ve qué documento es y de qué negocio');
select throws_ok(format($$ select public.escaneo_ruta(%L, 'jpg') $$, pg_temp.tok(2)), '42501', null,
  'la ruta solo la pide el servidor');
select throws_ok(format($$ select public.escaneo_terminar(%L, 90000) $$, pg_temp.tok(2)), '42501', null,
  'y solo el servidor lo da por terminado');
select throws_ok($$ select public.escaneo_iniciar('identificacion') $$, '42501', null, 'sin sesión no se piden códigos');

-- ============================================================ El servidor
set local role service_role;
select throws_ok(format($$ select public.escaneo_ruta(%L, 'html') $$, pg_temp.tok(2)), '22023', null,
  'solo acepta fotos y PDF');
select throws_ok(format($$ select public.escaneo_terminar(%L, 90000) $$, pg_temp.tok(2)), '22023', null,
  'sin archivo no se registra nada');
select ok((public.escaneo_ruta(pg_temp.tok(2), 'jpg') ->> 'ruta')
  like 'proveedores/' || (select id from neg) || '/documentos/%.jpg', 'va en la carpeta del negocio');
insert into t select 3, public.escaneo_ruta(pg_temp.tok(2), 'webp');
select isnt((select v ->> 'anterior' from t where n = 3), null, 'un segundo intento usa otra ruta y dice cuál borrar');
select is(public.escaneo_terminar(pg_temp.tok(2), 90000), null, 'se registra; no había otro');
select throws_ok(format($$ select public.escaneo_ruta(%L, 'jpg') $$, pg_temp.tok(2)), 'P0002', null,
  'el código ya usado no sirve otra vez');
set local role authenticated;
select pg_temp.como((select dueno from c));
select is((select ruta from public.mis_documentos() where tipo = 'identificacion'),
  (select v ->> 'ruta' from t where n = 3), 'queda en sus documentos');
select is((public.escaneo_estado(pg_temp.tok(2)) ->> 'terminado')::boolean, true, 'la computadora ve que terminó');

-- ============================================================ Con la solicitud ya enviada
insert into t select 4, public.escaneo_iniciar('constancia_fiscal');
reset role;
update public.providers set submitted_at = now() where id = (select id from neg);
set local role anon;
select throws_ok(format($$ select public.escaneo_abrir(%L) $$, pg_temp.tok(4)), 'P0002', null,
  'enviada la solicitud, el código deja de servir');

-- ============================================================ Permisos de un servicio
reset role;
insert into ser
  select gen_random_uuid(), r.id from public.permit_requirements r join public.categories k on k.id = r.category_id
  where k.slug = 'salones' and r.code = 'licencia_funcionamiento';
insert into public.services (id, provider_id, category_id, name, place)
  select ser.id, neg.id, r.category_id, 'Salón', 'Calle 1' from ser, neg, public.permit_requirements r
  where r.id = ser.requisito;
set local role authenticated;
select pg_temp.como((select otro from c));
select throws_ok(format($$ select public.escaneo_iniciar(null, %L, %L) $$, (select id from ser),
  (select requisito from ser)), '42501', null, 'otra cuenta no escanea permisos de ese servicio');
select pg_temp.como((select dueno from c));
select throws_ok(format($$ select public.escaneo_iniciar(null, %L, %L) $$, (select id from ser),
  gen_random_uuid()), '22023', null, 'ni un permiso que no se pide');
insert into t select 5, public.escaneo_iniciar(null, (select id from ser), (select requisito from ser));
set local role service_role;
select ok((public.escaneo_ruta(pg_temp.tok(5), 'pdf') ->> 'ruta') like '%/documentos/permisos/%.pdf',
  'el permiso va en su carpeta');
select lives_ok(format($$ select public.escaneo_terminar(%L, 90000) $$, pg_temp.tok(5)), 'se registra');
reset role;
select is((select status from public.provider_permits where provider_id = (select id from neg)), 'en_revision',
  'y queda en revisión');
update public.document_scans set expires_at = now() - interval '1 second', completed_at = null;
set local role anon;
select throws_ok(format($$ select public.escaneo_abrir(%L) $$, pg_temp.tok(5)), 'P0002', null, 'a los 20 minutos se vence');

select * from finish();
rollback;
