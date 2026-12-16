-- Bloque B1 · RF-056 y RF-057: documentos del registro de proveedor y envío de la solicitud.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9d000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'documentos' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba'), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;

create temp table c as select pg_temp.cuenta(1) as salon, pg_temp.cuenta(2) as pasteleria, pg_temp.cuenta(3) as empresa;
grant select on c to authenticated;

set local role authenticated;

-- Pastelería por su cuenta: los 3 documentos del negocio.
select pg_temp.como((select pasteleria from c));
select public.guardar_negocio('Pastelería Docs', array['pasteleria'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550102', null);
select is((select count(*) from public.mis_documentos()), 4::bigint,
  'a una pastelería se le piden 3 documentos y el video del rostro');

-- Empresa (persona moral): además acta constitutiva y poder del representante.
select pg_temp.como((select empresa from c));
select public.guardar_negocio('Banquetes SA', array['catering'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550103', null, true, 'moral');
select is((select array_agg(tipo) from public.mis_documentos()),
  array['identificacion', 'video_rostro', 'comprobante_domicilio', 'constancia_fiscal', 'acta_constitutiva', 'poder_representante'],
  'a una empresa se le piden 5 documentos y el video del rostro');
select throws_ok($$ select public.guardar_negocio('X', array['catering'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550103', null, true, 'otra') $$, '22023', null, 'el tipo de persona solo es física o moral');

-- Salón por su cuenta: los mismos 3 (la licencia va con cada servicio, no en el registro).
select pg_temp.como((select salon from c));
select public.guardar_negocio('Salón Docs', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550101', null);
select is((select array_agg(tipo) from public.mis_documentos()),
  array['identificacion', 'video_rostro', 'comprobante_domicilio', 'constancia_fiscal'],
  'a un salón por su cuenta se le piden 3 y el video, en orden (sin licencia)');

create temp table n as select id from public.providers where name = 'Salón Docs';
reset role;
grant select on n to authenticated;
set local role authenticated;
select pg_temp.como((select salon from c));

select throws_ok($$ select public.guardar_documento('identificacion', 'proveedores/otro/documentos/a.pdf', 'a.pdf', 10) $$,
  '42501', null, 'no acepta archivos fuera de la carpeta de su negocio');
select throws_ok(format($$ select public.guardar_documento('acta', 'proveedores/%s/documentos/a.pdf', 'a.pdf', 10) $$,
  (select id from n)), '22023', null, 'no acepta tipos que no se piden');

select is(public.guardar_documento('identificacion',
  'proveedores/' || (select id from n) || '/documentos/ine-1.pdf', 'ine.pdf', 1200), null,
  'guarda el primer archivo de un tipo');
select is(public.guardar_documento('identificacion',
  'proveedores/' || (select id from n) || '/documentos/ine-2.pdf', 'ine-nueva.pdf', 1300),
  'proveedores/' || (select id from n) || '/documentos/ine-1.pdf',
  'reemplazar devuelve la ruta del archivo anterior');
select is((select nombre from public.mis_documentos() where tipo = 'identificacion'), 'ine-nueva.pdf',
  'queda solo el nuevo');

select throws_ok($$ select public.enviar_solicitud() $$, '22023', 'Faltan 3 documentos',
  'no se envía con documentos pendientes');

select public.guardar_documento(t, 'proveedores/' || (select id from n) || '/documentos/' || t || '.pdf', t || '.pdf', 100)
  from unnest(array['comprobante_domicilio', 'constancia_fiscal']) t;
-- El video del rostro tiene sus propias pruebas (41): aquí se apaga con su interruptor.
reset role;
update public.app_settings set value = jsonb_set(value, '{video_rostro}', 'false') where key = 'interruptores';
set local role authenticated;
select isnt(public.enviar_solicitud(), null, 'con todo, se envía la solicitud');

select isnt((select submitted_at from public.providers where id = (select id from n)), null,
  'queda la hora de envío');
select throws_ok($$ select public.quitar_documento('constancia_fiscal') $$, '42501', 'Tu solicitud ya se envió',
  'enviada, ya no se cambian los documentos');

-- Otra cuenta no ve los documentos del salón.
select pg_temp.como((select pasteleria from c));
select is((select count(*) from public.provider_documents where provider_id = (select id from n)), 0::bigint,
  'otra cuenta no ve sus documentos');
select is((select count(*) from public.mis_documentos() where ruta is not null), 0::bigint,
  'y en los suyos no aparece nada del salón');

-- Cancelar la solicitud (RF-056): la pastelería, con un documento, se arrepiente.
select public.guardar_documento('identificacion',
  'proveedores/' || (select id from public.providers where name = 'Pastelería Docs') || '/documentos/ine.pdf',
  'ine.pdf', 100);
select is(cardinality(public.cancelar_solicitud()), 1, 'cancelar devuelve las rutas de sus documentos');
select is((select count(*) from public.mis_documentos()), 0::bigint, 'ya no tiene negocio');
reset role;
select is((select count(*) from public.user_roles
            where profile_id = (select pasteleria from c) and role = 'proveedor'), 0::bigint,
  'y pierde el rol de proveedor');
set local role authenticated;
select pg_temp.como((select pasteleria from c));
select throws_ok($$ select public.cancelar_solicitud() $$, '22023', 'No tienes una solicitud de proveedor',
  'sin negocio no hay nada que cancelar');

reset role;
select * from finish();
rollback;
