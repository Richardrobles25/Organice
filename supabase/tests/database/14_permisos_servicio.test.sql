-- Bloque B1 · RF-057, RF-062 y RF-085: permisos por categoría y regla de publicación.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9e000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'permisos' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba'), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;

create temp table c as select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as otro;
create temp table s (nombre text, id uuid);
grant select on c, s to authenticated, anon;
grant insert on s to authenticated;

-- La lista inicial se puede leer sin sesión.
set local role anon;
select ok((select count(*) from public.permit_requirements) >= 20, 'la lista de requisitos es pública');
select is((select count(*) from public.preguntas_categoria('espectaculos')), 2::bigint,
  'espectáculos tiene dos preguntas (pirotecnia y juegos)');

set local role authenticated;
select pg_temp.como((select dueno from c));
select public.guardar_negocio('Salón Permisos', array['salones', 'mobiliario'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550111', null);

-- Un salón: borrador con su lugar.
insert into s select 'noche', public.guardar_servicio(null, '{"nombre": "Salón · turno noche",
  "categoria": "salones", "lugar": "Av. Insurgentes 120", "publicar": false,
  "tarifas": [{"unidad": "fijo", "monto": 18000}]}'::jsonb);
select is((select count(*) from public.requisitos_servicio((select id from s where nombre = 'noche'))), 3::bigint,
  'un salón sin alcohol pide 3 documentos (2 obligatorios y 1 opcional)');

select throws_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Salón · turno noche",
  "categoria": "salones", "publicar": true, "tarifas": [{"unidad": "fijo", "monto": 18000}]}'::jsonb) $$,
  (select id from s where nombre = 'noche')), '22023', 'Sube los 2 permisos obligatorios para publicar',
  'no se publica sin subir los permisos obligatorios');

-- Con alcohol, se agrega la licencia de alcoholes.
select public.guardar_servicio((select id from s where nombre = 'noche'), '{"nombre": "Salón · turno noche",
  "categoria": "salones", "respuestas": {"alcohol": true}, "publicar": false,
  "tarifas": [{"unidad": "fijo", "monto": 18000}]}'::jsonb);
select is((select count(*) from public.requisitos_servicio((select id from s where nombre = 'noche')) where obligatorio),
  3::bigint, 'con alcohol son 3 obligatorios');
select public.guardar_servicio((select id from s where nombre = 'noche'), '{"nombre": "Salón · turno noche",
  "categoria": "salones", "respuestas": {"alcohol": false}, "publicar": false,
  "tarifas": [{"unidad": "fijo", "monto": 18000}]}'::jsonb);

-- Subir los obligatorios.
create temp table rq as select id, codigo from public.requisitos_servicio((select id from s where nombre = 'noche'));
select throws_ok(format($$ select public.guardar_permiso(%L, %L, 'otra/carpeta/x.pdf', 'x.pdf', 10) $$,
  (select id from s where nombre = 'noche'), (select id from rq where codigo = 'licencia_funcionamiento')),
  '42501', null, 'el permiso va en la carpeta del negocio');
select public.guardar_permiso((select id from s where nombre = 'noche'), r.id,
  'proveedores/' || (select provider_id from public.services where id = (select id from s where nombre = 'noche'))
    || '/documentos/permisos/' || r.codigo || '.pdf', r.codigo || '.pdf', 100)
  from rq r where r.codigo in ('licencia_funcionamiento', 'proteccion_civil');

select lives_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Salón · turno noche",
  "categoria": "salones", "publicar": true, "tarifas": [{"unidad": "fijo", "monto": 18000}]}'::jsonb) $$,
  (select id from s where nombre = 'noche')), 'con los permisos subidos sí se puede pedir publicar');
select is((select estado from public.mi_catalogo() where id = (select id from s where nombre = 'noche')),
  'en_revision', 'queda en revisión mientras no se aprueben');
select is((select active from public.services where id = (select id from s where nombre = 'noche')), false,
  'todavía no se publica');

-- Otra cuenta no puede subir permisos a ese servicio.
select pg_temp.como((select otro from c));
select throws_ok(format($$ select public.guardar_permiso(%L, %L, 'x', 'x', 1) $$,
  (select id from s where nombre = 'noche'), (select id from rq where codigo = 'proteccion_civil')),
  '42501', null, 'otra cuenta no puede subir permisos');
select is((select count(*) from public.provider_permits), 0::bigint, 'ni ver los permisos ajenos');

-- Administración aprueba: el servicio se publica solo.
reset role;
update public.provider_permits set status = 'aprobado';
select is((select active from public.services where id = (select id from s where nombre = 'noche')), true,
  'al aprobarse los obligatorios se publica');
select is((select publish_requested from public.services where id = (select id from s where nombre = 'noche')), false,
  'y deja de estar en revisión');

-- Otro servicio en el mismo lugar reutiliza los permisos aprobados.
set local role authenticated;
select pg_temp.como((select dueno from c));
insert into s select 'dia', public.guardar_servicio(null, '{"nombre": "Salón · turno día",
  "categoria": "salones", "lugar": "Av. Insurgentes 120", "publicar": true,
  "tarifas": [{"unidad": "fijo", "monto": 14000}]}'::jsonb);
select is((select estado from public.mi_catalogo() where id = (select id from s where nombre = 'dia')),
  'publicado', 'el mismo lugar usa los permisos ya aprobados y se publica al momento');

-- Mobiliario no pide permisos: se publica al guardar.
insert into s select 'sillas', public.guardar_servicio(null, '{"nombre": "Renta de sillas",
  "categoria": "mobiliario", "publicar": true, "tarifas": [{"unidad": "persona", "monto": 35}]}'::jsonb);
select is((select estado from public.mi_catalogo() where id = (select id from s where nombre = 'sillas')),
  'publicado', 'mobiliario se publica al guardar');
select is((select count(*) from public.requisitos_servicio((select id from s where nombre = 'sillas')) where obligatorio),
  0::bigint, 'mobiliario no tiene obligatorios');

reset role;
select * from finish();
rollback;
