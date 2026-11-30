-- Cimiento 1.8. Proveedores y eventos guardan la zona horaria del lugar.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- Proveedor
select col_default_is('public', 'providers', 'time_zone', 'America/Mazatlan'::text,
  'proveedor: por defecto, hora de Tepic');
select is((select count(*)::int from public.providers where time_zone = 'America/Mazatlan'), 30,
  'proveedor: los 30 de prueba quedan en la hora de Tepic');
select lives_ok($$ update public.providers set time_zone = 'America/Cancun'
                   where id = (select id from public.providers order by id limit 1) $$,
  'proveedor: acepta una zona de México (Cancún)');
select lives_ok($$ update public.providers set time_zone = 'America/Bahia_Banderas'
                   where id = (select id from public.providers order by id limit 1) $$,
  'proveedor: acepta Bahía de Banderas, en Nayarit pero con la hora del centro');
select throws_ok($$ update public.providers set time_zone = 'Europe/Madrid'
                    where id = (select id from public.providers order by id limit 1) $$,
  '23514', null, 'proveedor: rechaza zonas fuera de México');
select throws_ok($$ update public.providers set time_zone = 'Hora de Tepic'
                    where id = (select id from public.providers order by id limit 1) $$,
  '23514', null, 'proveedor: rechaza texto que no es una zona horaria');
select ok(has_column_privilege('anon', 'public.providers', 'time_zone', 'select'),
  'proveedor: un visitante puede leer su zona (es pública, como la colonia)');

-- Evento
select col_default_is('public', 'events', 'time_zone', 'America/Mazatlan'::text,
  'evento: por defecto, hora de Tepic');
select is((select count(*)::int from public.events where time_zone <> 'America/Mazatlan'), 0,
  'evento: los de prueba quedan en la hora de Tepic');
select lives_ok($$ update public.events set time_zone = 'America/Mexico_City'
                   where id = (select id from public.events order by id limit 1) $$,
  'evento: acepta otra zona (una boda en Puerto Vallarta usa la hora del centro)');
select throws_ok($$ update public.events set time_zone = 'UTC'
                    where id = (select id from public.events order by id limit 1) $$,
  '23514', null, 'evento: rechaza zonas fuera de México');
select ok(has_column_privilege('authenticated', 'public.events', 'time_zone', 'update'),
  'evento: quien organiza puede cambiar el lugar y su zona');

select * from finish();
rollback;
