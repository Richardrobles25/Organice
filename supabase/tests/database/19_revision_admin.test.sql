-- Bloque B1 · RF-085: administración revisa negocios y permisos.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9b000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'revision' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba'), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated', 'aal', 'aal2',
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;

create temp table c as select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as admin;
-- Cuenta del equipo con rol de dueño (1.11); las sesiones de prueba entran con dos pasos.
update public.user_roles set role = 'dueno' where profile_id = (select admin from c);
insert into public.staff_members (profile_id) select admin from c;
create temp table n (id uuid);
create temp table s (id uuid);
grant select on c, n, s to authenticated;
grant insert on n, s to authenticated;

-- El dueño registra su negocio, sube sus 3 documentos y envía la solicitud.
-- Sin el video del rostro, que tiene sus propias pruebas (41).
update public.app_settings set value = jsonb_set(value, '{video_rostro}', 'false') where key = 'interruptores';
set local role authenticated;
select pg_temp.como((select dueno from c));
insert into n select public.guardar_negocio('Salón Revisión', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550105', null);
select public.guardar_documento(t, 'proveedores/' || (select id from n) || '/documentos/' || t || '.pdf', t || '.pdf', 100)
from unnest(array['identificacion', 'comprobante_domicilio', 'constancia_fiscal']) t;
select public.enviar_solicitud();

select throws_ok($$ select * from public.admin_solicitudes() $$, '42501', null, 'el dueño no ve las solicitudes');
select throws_ok(format($$ select public.admin_revisar_negocio(%L, 'aprobado', null) $$, (select id from n)),
  '42501', null, 'ni puede aprobarse solo');

-- Administración pide corregir la identificación.
select pg_temp.como((select admin from c));
select is((select count(*) from public.admin_solicitudes() where id = (select id from n)), 1::bigint,
  'la solicitud aparece para revisar');
select is((select jsonb_array_length(public.admin_negocio((select id from n)) -> 'documentos')), 3,
  'el detalle trae sus 3 documentos');
select throws_ok(format($$ select public.admin_revisar_negocio(%L, 'falta_info', '') $$, (select id from n)),
  '22023', null, 'pedir correcciones pide una nota');
select lives_ok(format($$ select public.admin_revisar_negocio(%L, 'falta_info',
  'La INE se ve borrosa, súbela de nuevo.', jsonb_build_object(
    (select d.id::text from public.provider_documents d where d.provider_id = %L and d.type = 'identificacion'), 'rechazado')) $$,
  (select id from n), (select id from n)), 'pide corregir la identificación');

select pg_temp.como((select dueno from c));
select is((select status from public.mi_negocio()), 'falta_info', 'el dueño ve que faltan cambios');
select is((select review_note from public.mi_negocio()), 'La INE se ve borrosa, súbela de nuevo.', 'y la nota');
select is((select count(*) from public.mis_documentos() where status = 'rechazado'), 1::bigint,
  'solo la identificación queda por corregir');
select is((select count(*) from public.notifications where type = 'negocio_correcciones'), 1::bigint,
  'le llega un aviso');

-- Corrige, reenvía y administración aprueba.
select public.guardar_documento('identificacion',
  'proveedores/' || (select id from n) || '/documentos/ine-2.pdf', 'ine-2.pdf', 120);
select public.enviar_solicitud();
select pg_temp.como((select admin from c));
select lives_ok(format($$ select public.admin_revisar_negocio(%L, 'aprobado', null) $$, (select id from n)),
  'aprueba el negocio');
select pg_temp.como((select dueno from c));
select is((select status from public.mi_negocio()), 'aprobado', 'el negocio queda aprobado');
select is((select review_note from public.mi_negocio()), null, 'sin nota');

-- Permisos de un salón: pide corrección y luego aprueba; con los obligatorios aprobados se publica.
insert into s select public.guardar_servicio(null, '{"nombre": "Renta del salón", "categoria": "salones",
  "lugar": "Hidalgo 1, Centro, Tepic", "tarifas": [{"monto": 15000}]}'::jsonb);
select public.guardar_permiso((select id from s), r.id,
  'proveedores/' || (select id from n) || '/documentos/permisos/' || r.code || '.pdf', r.code || '.pdf', 100)
from public.permit_requirements r
where r.category_id = (select id from public.categories where slug = 'salones') and r.required
  and r.question_key is null;
select public.guardar_servicio((select id from s), '{"nombre": "Renta del salón", "categoria": "salones",
  "tarifas": [{"monto": 15000}], "publicar": true}'::jsonb);

select pg_temp.como((select admin from c));
select ok((select count(*) from public.admin_permisos() where negocio = (select id from n)) >= 2,
  'los permisos aparecen para revisar');
select throws_ok(format($$ select public.admin_revisar_permiso(%L, 'correcciones', 'no') $$,
  (select id from public.admin_permisos() where negocio = (select id from n) limit 1)),
  '22023', null, 'una corrección pide una nota de verdad');
select public.admin_revisar_permiso(id, 'aprobado', null)
from public.admin_permisos() where negocio = (select id from n);

reset role;
select is((select active from public.services where id = (select id from s)), true,
  'con los permisos obligatorios aprobados, el servicio se publica solo');
select is((select count(*) from public.audit_logs
           where action in ('revisar_negocio', 'revisar_permiso')
             and (entity_id = (select id from n)
                  or entity_id in (select id from public.provider_permits where provider_id = (select id from n)))),
  4::bigint, 'cada decisión queda en la bitácora');
select is((select count(*) from public.notifications n2 join c on n2.user_id = c.dueno
           where n2.type in ('negocio_aprobado', 'permiso_aprobado')), 3::bigint,
  'el dueño recibe el aviso del negocio y de cada permiso');

select is((select count(*) from public.notifications n2 join c on n2.user_id = c.dueno
           where n2.type = 'servicio_aprobado' and n2.data ->> 'servicio_id' = (select id::text from s)),
  1::bigint, 'y un solo aviso de que su servicio se publicó');

-- Si se vuelve a aprobar un permiso de un servicio ya publicado, no se repite el aviso.
update public.provider_permits set status = 'en_revision' where provider_id = (select id from n);
update public.provider_permits set status = 'aprobado' where provider_id = (select id from n);
select is((select count(*) from public.notifications n2 join c on n2.user_id = c.dueno
           where n2.type = 'servicio_aprobado'), 1::bigint, 'el aviso del servicio no se repite');

select * from finish();
rollback;
