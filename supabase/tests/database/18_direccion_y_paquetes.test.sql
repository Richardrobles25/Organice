-- Bloque B1 · RF-057, RF-062, RF-063: dirección en campos, excepciones con nombre y paquetes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9d000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'paquetes' || n || '@ejemplo.test',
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

set local role authenticated;
select pg_temp.como((select dueno from c));
select public.guardar_negocio('Salón Paquetes', array['salones', 'mobiliario'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550104', null);

-- Un salón con dirección escrita a mano (como antes) y un permiso subido para ese lugar.
insert into s select 'salon', public.guardar_servicio(null, '{"nombre": "Renta del salón",
  "categoria": "salones", "lugar": "Hidalgo 234, Centro, Tepic", "tarifas": [{"monto": 15000}]}'::jsonb);
insert into s select 'sillas', public.guardar_servicio(null, '{"nombre": "Sillas y mesas",
  "categoria": "mobiliario", "tarifas": [{"monto": 3000}]}'::jsonb);
select public.guardar_permiso((select id from s where nombre = 'salon'),
  (select id from public.permit_requirements where code = 'licencia_funcionamiento'
     and category_id = (select id from public.categories where slug = 'salones') limit 1),
  'proveedores/' || (select id from public.providers where name = 'Salón Paquetes') || '/documentos/permisos/licencia.pdf',
  'licencia.pdf', 1000);

-- Ahora la dirección por campos.
select lives_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Renta del salón",
  "categoria": "salones", "tarifas": [{"monto": 15000}], "direccion": {"calle": "Av. Hidalgo",
  "numero": "234", "interior": "", "colonia": "Centro", "cp": "63000", "municipio": "Tepic",
  "estado": "Nayarit"}}'::jsonb) $$, (select id from s where nombre = 'salon')),
  'guarda la dirección por campos');
select is((select place from public.mi_catalogo() where id = (select id from s where nombre = 'salon')),
  'Av. Hidalgo 234, Col. Centro, C.P. 63000, Tepic, Nayarit', 'el lugar sale de los campos');
select is((select direccion ->> 'cp' from public.mi_catalogo() where id = (select id from s where nombre = 'salon')),
  '63000', 'mi_catalogo devuelve la dirección');
select is((select count(*) from public.provider_permits
           where place = 'Av. Hidalgo 234, Col. Centro, C.P. 63000, Tepic, Nayarit'), 1::bigint,
  'el permiso subido con la dirección vieja pasa a la nueva');
select is((select count(*) from public.mis_direcciones()), 1::bigint, 'la dirección se puede reutilizar');
select throws_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Renta del salón",
  "categoria": "salones", "direccion": {"calle": "Hidalgo", "numero": "1", "colonia": "Centro",
  "cp": "630", "municipio": "Tepic", "estado": "Nayarit"}}'::jsonb) $$, (select id from s where nombre = 'salon')),
  '22023', null, 'el código postal lleva 5 números');
select throws_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Renta del salón",
  "categoria": "salones", "direccion": {"calle": "", "numero": "1", "colonia": "Centro",
  "cp": "63000", "municipio": "Tepic", "estado": "Nayarit"}}'::jsonb) $$, (select id from s where nombre = 'salon')),
  '22023', null, 'pide la calle');

-- Excepciones con nombre.
select throws_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Sillas y mesas",
  "categoria": "mobiliario", "tarifas": [{"monto": 3000}, {"monto": 4000, "dias": [6,0]}]}'::jsonb) $$,
  (select id from s where nombre = 'sillas')), '22023', null, 'una excepción sin nombre no se guarda');

-- Paquete: el salón con las sillas, 10 % de descuento.
select lives_ok(format($$ select public.guardar_servicio(%L, jsonb_build_object('nombre', 'Renta del salón',
  'categoria', 'salones', 'tarifas', '[{"monto": 15000}]'::jsonb,
  'paquetes', jsonb_build_array(jsonb_build_object('servicio', %L, 'descuento', 10)))) $$,
  (select id from s where nombre = 'salon'), (select id from s where nombre = 'sillas')),
  'arma un paquete con otro servicio suyo');
select is((select (paquetes -> 0 ->> 'descuento')::int from public.mi_catalogo()
           where id = (select id from s where nombre = 'sillas')), 10,
  'el paquete se ve también desde el otro servicio');
select is((select nombre from public.paquetes_del_servicio((select id from s where nombre = 'salon'))),
  'Sillas y mesas', 'el dueño ve el paquete en la ficha');
select throws_ok(format($$ select public.guardar_servicio(%L, jsonb_build_object('nombre', 'Renta del salón',
  'categoria', 'salones', 'paquetes', jsonb_build_array(jsonb_build_object('servicio', %L, 'descuento', 50)))) $$,
  (select id from s where nombre = 'salon'), (select id from s where nombre = 'sillas')),
  '22023', null, 'el descuento va de 1 % a 30 %');

-- Otra cuenta no puede meter servicios ajenos en un paquete, ni lo ve mientras no esté publicado.
select pg_temp.como((select otro from c));
select is((select count(*) from public.paquetes_del_servicio((select id from s where nombre = 'salon'))),
  0::bigint, 'sin publicar, otra cuenta no ve el paquete');
select throws_ok(format($$ select public.guardar_servicio(null, jsonb_build_object('nombre', 'Ajeno',
  'categoria', 'mobiliario', 'paquetes', jsonb_build_array(jsonb_build_object('servicio', %L, 'descuento', 10)))) $$,
  (select id from s where nombre = 'sillas')), null, null, 'no puede armar paquetes con servicios ajenos');

reset role;
select * from finish();
rollback;
