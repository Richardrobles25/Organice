-- Bloque B1 · RF-062: precio normal y excepciones por fechas o días; precio de cada fecha.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9f000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'tarifas' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba'), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;

create temp table c as select pg_temp.cuenta(1) as dueno;
create temp table s (id uuid);
grant select on c, s to authenticated, anon;
grant insert on s to authenticated;
create function pg_temp.precio(fecha date) returns numeric language sql as $$
  select monto from public.precio_de_fecha((select id from s), fecha)
$$;

set local role authenticated;
select pg_temp.como((select dueno from c));
select public.guardar_negocio('Salón Tarifas', array['mobiliario'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550102', null);

-- Normal $10,000; fines de semana $14,000; diciembre (cada año) $16,000;
-- 14 de febrero (cada año) $20,000; Semana Santa 2027 (solo ese año) $18,000.
insert into s select public.guardar_servicio(null, '{
  "nombre": "Sillas y mesas", "categoria": "mobiliario", "tipo": "principal", "anticipo_pct": 30,
  "tarifas": [
    {"temporada": null, "desde": null, "hasta": null, "dias": null, "unidad": "fijo", "monto": 10000},
    {"temporada": "Fines de semana", "dias": [5,6,0], "unidad": "fijo", "monto": 14000},
    {"temporada": "Diciembre", "desde": "2026-12-01", "hasta": "2026-12-31", "cadaAnio": true, "unidad": "fijo", "monto": 16000},
    {"temporada": "14 de febrero", "desde": "2027-02-14", "hasta": "2027-02-14", "cadaAnio": true, "unidad": "fijo", "monto": 20000},
    {"temporada": "Semana Santa", "desde": "2027-03-21", "hasta": "2027-03-28", "cadaAnio": false, "unidad": "fijo", "monto": 18000}
  ]}'::jsonb);

select is(pg_temp.precio('2027-01-13'), 10000::numeric, 'un miércoles cualquiera cobra el precio normal');
select is(pg_temp.precio('2027-01-16'), 14000::numeric, 'un sábado cobra la excepción de fines de semana');
select is(pg_temp.precio('2026-12-09'), 16000::numeric, 'en diciembre cobra la de diciembre');
select is(pg_temp.precio('2027-12-11'), 16000::numeric, 'diciembre se repite al año siguiente, y le gana al sábado');
select is(pg_temp.precio('2028-02-14'), 20000::numeric, 'el 14 de febrero se repite cada año');
select is(pg_temp.precio('2027-03-24'), 18000::numeric, 'Semana Santa 2027 cobra su precio');
select is(pg_temp.precio('2028-03-22'), 10000::numeric, 'Semana Santa no se repite: en 2028 vuelve el normal');
select is((select tarifa from public.precio_de_fecha((select id from s), '2028-02-14')), '14 de febrero',
  'dice qué tarifa aplicó');
select is((select tarifas -> 0 ->> 'temporada' from public.mi_catalogo()), null,
  'mi_catalogo pone primero el precio normal');
select is((select (tarifas -> 2 ->> 'cadaAnio')::boolean from public.mi_catalogo()), true,
  'mi_catalogo devuelve si la fecha se repite cada año');

-- Un rango que cruza el fin de año y se repite: del 20 de dic al 6 de ene.
select public.guardar_servicio((select id from s), '{
  "nombre": "Sillas y mesas", "categoria": "mobiliario", "anticipo_pct": 30,
  "tarifas": [
    {"monto": 10000, "unidad": "fijo"},
    {"temporada": "Fiestas", "desde": "2026-12-20", "hasta": "2027-01-06", "cadaAnio": true, "unidad": "fijo", "monto": 15000}
  ]}'::jsonb);
select is(pg_temp.precio('2029-01-03'), 15000::numeric, 'un rango que cruza el fin de año también se repite');

select throws_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Sillas", "categoria": "mobiliario",
  "tarifas": [{"monto": 1000}, {"monto": 2000}]}'::jsonb) $$, (select id from s)),
  '22023', null, 'solo puede haber un precio normal');
select throws_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Sillas", "categoria": "mobiliario",
  "tarifas": [{"monto": 1000, "desde": "2027-02-14"}]}'::jsonb) $$, (select id from s)),
  '22023', null, 'pide la fecha de inicio y la de fin');
select throws_ok(format($$ select public.guardar_servicio(%L, '{"nombre": "Sillas", "categoria": "mobiliario",
  "tarifas": [{"monto": 1000, "desde": "2027-02-14", "hasta": "2027-02-10"}]}'::jsonb) $$, (select id from s)),
  '22023', null, 'la fecha final va después de la inicial');

-- Lo que le toca: 7 % en el plan gratis; la tarifa de servicio al cliente arranca apagada.
select is((select comision from public.mis_cuotas()), 0.07::numeric, 'plan gratis: 7 % de comisión');
select is((select tarifa_servicio_activa from public.mis_cuotas()), false,
  'la tarifa de servicio al cliente está apagada en la beta');

reset role;
select * from finish();
rollback;
