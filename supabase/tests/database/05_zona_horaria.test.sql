-- Cimiento 1.8. Cada proveedor tiene la zona horaria del lugar donde trabaja.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

select col_default_is('public', 'providers', 'time_zone', 'America/Mazatlan'::text,
  'por defecto los proveedores están en la hora de Tepic');
select is((select count(*)::int from public.providers where time_zone = 'America/Mazatlan'), 30,
  'los 30 proveedores de prueba quedan en la hora de Tepic');

select lives_ok($$ update public.providers set time_zone = 'America/Cancun'
                   where id = (select id from public.providers order by id limit 1) $$,
  'acepta una zona de México (Cancún)');
select lives_ok($$ update public.providers set time_zone = 'America/Bahia_Banderas'
                   where id = (select id from public.providers order by id limit 1) $$,
  'acepta Bahía de Banderas, que está en Nayarit pero con la hora del centro');
select throws_ok($$ update public.providers set time_zone = 'Europe/Madrid'
                    where id = (select id from public.providers order by id limit 1) $$,
  '23514', null, 'rechaza zonas fuera de México');
select throws_ok($$ update public.providers set time_zone = 'Hora de Tepic'
                    where id = (select id from public.providers order by id limit 1) $$,
  '23514', null, 'rechaza texto que no es una zona horaria');

select ok(has_column_privilege('anon', 'public.providers', 'time_zone', 'select'),
  'un visitante puede leer la zona horaria (es pública, como la colonia)');

select * from finish();
rollback;
