-- Bloque B1 · RF-062 y RF-063: catálogo de servicios (guardar_servicio y mi_catalogo).
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9c000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'catalogo' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba'), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;

create temp table c as select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as otro;
create temp table s (id uuid);
grant select on c, s to authenticated, anon;
grant insert, delete on s to authenticated;

set local role authenticated;
select pg_temp.como((select dueno from c));
select public.guardar_negocio('Salón Catálogo', array['salones'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550101', null);

insert into s select public.guardar_servicio(null, '{
  "nombre": "Renta del salón · turno noche", "categoria": "mobiliario", "tipo": "principal",
  "capacidad_max": 250, "duracion_horas": 7, "incluye": ["Mesas", "Sillas"],
  "anticipo_pct": 30, "exige_anticipo": true, "publicar": true,
  "tarifas": [
    {"temporada": "Entre semana", "dias": [1,2,3,4], "unidad": "fijo", "monto": 11000},
    {"temporada": "Fines de semana", "dias": [5,6,0], "unidad": "fijo", "monto": 18000},
    {"temporada": "Temporada alta", "desde": "2026-11-01", "hasta": "2026-12-31", "cadaAnio": true, "dias": [5,6,0], "unidad": "fijo", "monto": 22000}
  ]}'::jsonb);

select is((select count(*) from public.mi_catalogo()), 1::bigint, 'el servicio aparece en el catálogo del dueño');
select is((select price_from from public.mi_catalogo()), 11000::numeric, 'su precio "desde" es la tarifa más baja');
select is((select deposit_pct_efectivo from public.mi_catalogo()), 30, 'guarda su anticipo propio');
select is((select duration_min from public.mi_catalogo()), 420, 'guarda la duración en minutos (7 h)');
select is((select jsonb_array_length(tarifas) from public.mi_catalogo()), 3, 'guarda sus 3 tarifas');
-- La app manda "desde": null y "dias": null para "todo el año" y "todos los días".
select lives_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Renta del salón · turno noche",
  "categoria": "mobiliario", "anticipo_pct": 30, "publicar": true, "tarifas": [
    {"temporada": "Entre semana", "desde": null, "dias": [1,2,3,4], "unidad": "fijo", "monto": 11000},
    {"temporada": "Fines de semana", "desde": null, "dias": [5,6,0], "unidad": "fijo", "monto": 18000},
    {"temporada": "Temporada alta", "desde": "2026-11-01", "hasta": "2026-12-31", "cadaAnio": true, "dias": null, "unidad": "fijo", "monto": 22000}
  ]}'::jsonb) $$, (select id from s)), 'acepta fechas y días en null');
select is((select (tarifas -> 2 ->> 'temporada') from public.mi_catalogo()), 'Temporada alta', 'con su temporada');
select is((select count(*) from public.service_resources where service_id = (select id from s)), 1::bigint,
  'tiene su propio espacio para apartarse');

-- Guardar otra vez reemplaza las tarifas y puede pasarlo a borrador.
select is(public.guardar_servicio((select id from s), '{
  "nombre": "Renta del salón · turno noche", "categoria": "mobiliario", "publicar": false,
  "tarifas": [{"unidad": "fijo", "monto": 15000}]}'::jsonb), (select id from s), 'editar conserva el id');
select is((select jsonb_array_length(tarifas) from public.mi_catalogo()), 1, 'las tarifas se reemplazan');
select is((select deposit_pct_efectivo from public.mi_catalogo()), 30, 'sin anticipo propio usa el del negocio (30 %)');

select throws_ok($$ select public.guardar_servicio(null, '{"nombre": "X", "categoria": "mobiliario"}'::jsonb) $$,
  '22023', null, 'pide un nombre de al menos 2 caracteres');
select throws_ok($$ select public.guardar_servicio(null,
  '{"nombre": "Salón", "categoria": "mobiliario", "anticipo_pct": 10}'::jsonb) $$,
  '22023', null, 'el anticipo no puede ser menor a 20 %');

-- Un borrador no se ve en público; otro proveedor no puede editarlo.
set local role anon;
select is((select count(*) from public.services where id = (select id from s)), 0::bigint,
  'un borrador no se ve sin sesión');
set local role authenticated;
select pg_temp.como((select otro from c));
select throws_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Robado", "categoria": "mobiliario"}'::jsonb) $$, (select id from s)),
  '42501', null, 'otra cuenta no puede editar el servicio');

reset role;
select * from finish();
rollback;
