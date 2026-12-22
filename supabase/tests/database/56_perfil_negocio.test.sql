-- RF-127 · Perfil público del negocio, negocios en el buscador y textos sin datos de contacto.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('cf000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       'authenticated', 'authenticated', 'perfil' || n || '@ejemplo.test', now(), now(), now()
from generate_series(1, 2) n;
update public.profiles set full_name = 'Andrea', last_name = 'Morales' where id = 'cf000000-0000-4000-8000-000000000001';

create temp table d as select p.id as negocio, p.slug, p.owner_id as dueno,
  'cf000000-0000-4000-8000-000000000001'::uuid as ana,
  '40000000-0000-4000-8000-000000000009'::uuid as basico, '40000000-0000-4000-8000-000000000010'::uuid as completo,
  current_date + 700 as dia
from public.providers p where p.id = '30000000-0000-4000-8000-000000000009';
grant select on d to anon, authenticated;
create function pg_temp.perfil(p_dia date default null) returns jsonb language sql as $$
  select public.provider_profile((select slug from d), p_dia)
$$;
create function pg_temp.libre(p_servicio uuid) returns text language sql as $$
  select x ->> 'libre' from jsonb_array_elements(pg_temp.perfil((select dia from d)) -> 'servicios') x where x ->> 'id' = p_servicio::text
$$;

-- ============================================================ Textos sin contacto
set local role authenticated;
select pg_temp.como((select dueno from d));
select throws_ok($$ update public.providers set description = 'Banquetes para todos. Llámanos al 311 123 4567' where id = (select negocio from d) $$,
  '22023', null, 'La descripción no lleva teléfonos');
select throws_ok($$ update public.providers set description = 'Banquetes para todos, búscanos en instagram' where id = (select negocio from d) $$,
  '22023', null, 'Ni redes');
select throws_ok($$ update public.providers set history = 'Escríbenos a hola@banquetes.com para cotizar' where id = (select negocio from d) $$,
  '22023', null, 'La historia no lleva correos');
select throws_ok($$ update public.providers set history = 'Mira www.banquetes.com' where id = (select negocio from d) $$,
  '22023', null, 'Ni enlaces');
select throws_ok($$ update public.providers set name = 'Banquetes 3111234567' where id = (select negocio from d) $$,
  '22023', null, 'El nombre no lleva teléfonos');
select lives_ok($$ update public.providers set name = 'Banquetes.mx' where id = (select negocio from d) $$,
  'Una marca que se llama como su dominio sí se permite');
select lives_ok($$ update public.providers set name = 'Banquetes Doña Chuy', history = 'De 2010-2015 fuimos fonda. Más de 1,500 eventos, desde $12,000 a $35,000',
  description = 'Comida casera para 50 a 300 personas', municipality = 'Tepic', state = 'Nayarit', coverage_km = 30 where id = (select negocio from d) $$,
  'Los años, las cantidades y los precios no se confunden con un teléfono');
reset role;
select is((select history from public.providers where id = (select negocio from d)),
  'De 2010-2015 fuimos fonda. Más de 1,500 eventos, desde $12,000 a $35,000', 'Se guarda tal cual');

-- ============================================================ El perfil, sin cuenta
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(pg_temp.perfil() ->> 'nombre', 'Banquetes Doña Chuy', 'Cualquiera ve el perfil');
select is(pg_temp.perfil() ->> 'historia', 'De 2010-2015 fuimos fonda. Más de 1,500 eventos, desde $12,000 a $35,000', 'Con su historia');
select is(pg_temp.perfil() ->> 'municipio', 'Tepic', 'Y su zona');
select is(jsonb_array_length(pg_temp.perfil() -> 'servicios'), 2, 'Con sus servicios publicados');
select is(pg_temp.perfil() #>> '{servicios,0,libre}', null, 'Sin fecha no dice si está libre');
select is(pg_temp.perfil() ->> 'mio', 'false', 'No es suyo');
select ok(not (pg_temp.perfil() ?| array['owner_id', 'telefono', 'whatsapp', 'correo', 'redes', 'direccion', 'lat', 'lng', 'cancelaciones']),
  'Nunca trae contacto, ubicación exacta, dueño ni cancelaciones');
select is(public.provider_profile('no-existe'), null, 'Uno que no existe devuelve vacío');
select is(public.provider_profile(null), null, 'Sin nombre también');
select is(pg_temp.perfil() ->> 'logo', null, 'Sin logo todavía');
select is(pg_temp.perfil() ->> 'total_resenas', '0', 'Sin reseñas todavía');

-- ============================================================ Libre u ocupado en la fecha
select is(pg_temp.libre((select basico from d)), 'true', 'Con fecha dice que está libre');
reset role;
insert into public.resource_slots (resource_id, during, kind)
select sr.resource_id, tstzrange((d.dia + time '00:00') at time zone 'America/Mazatlan', (d.dia + 2 + time '00:00') at time zone 'America/Mazatlan'), 'bloqueo'
from public.service_resources sr, d where sr.service_id = d.basico
on conflict do nothing;
set local role anon;
select is(pg_temp.libre((select basico from d)), 'false', 'Y ocupado cuando ya no hay lugar');

-- ============================================================ Logo, portada y servicios apagados
reset role;
insert into public.media (provider_id, type, url, section, is_main, moderation_status)
select negocio, 'foto', 'https://ejemplo.test/logo.jpg', 'logo', true, 'pendiente' from d;
insert into public.media (provider_id, type, url, section, is_main, moderation_status)
select negocio, 'foto', 'https://ejemplo.test/portada.jpg', 'portada', true, 'aprobado' from d;
set local role anon;
select is(pg_temp.perfil() ->> 'logo', null, 'Un logo por aprobar no se ve');
select is(pg_temp.perfil() #>> '{portada,url}', 'https://ejemplo.test/portada.jpg', 'La portada aprobada sí');
set local role authenticated;
select pg_temp.como((select dueno from d));
select is(pg_temp.perfil() #>> '{logo,pendiente}', 'true', 'Su dueño sí ve su logo por aprobar');
select is(pg_temp.perfil() ->> 'mio', 'true', 'Y sabe que es suyo');
select pg_temp.como((select ana from d));
select is(pg_temp.perfil() ->> 'logo', null, 'Otra cuenta no');

-- ============================================================ Reseñas
reset role;
insert into public.events (id, user_id, name, type, date, guest_count)
select 'cf000000-0000-4000-8000-0000000000e1', ana, 'XV', 'otro', dia + 30, 100 from d;
insert into public.bookings (id, event_id, user_id, provider_id, service_id, resource_id, during, guest_count, status, total,
                             deposit_amount, commission_rate, commission_amount)
select ('cf000000-0000-4000-8000-0000000000b' || n)::uuid, 'cf000000-0000-4000-8000-0000000000e1', d.ana, d.negocio, d.completo,
       (select id from public.resources where provider_id = d.negocio limit 1),
       tstzrange((d.dia + 30 * n + time '18:00') at time zone 'America/Mazatlan', (d.dia + 30 * n + time '23:00') at time zone 'America/Mazatlan'),
       100, 'completada', 10000, 3000, 0.07, 700
from d, generate_series(1, 2) n;
insert into public.reviews (booking_id, rating, comment, published_at) values
  ('cf000000-0000-4000-8000-0000000000b1', 5, 'Todo llegó caliente y muy a tiempo, gracias.', now()),
  ('cf000000-0000-4000-8000-0000000000b2', 1, 'Esta todavía no se publica porque es a ciegas.', null);
update public.reviews set published_at = null where booking_id = 'cf000000-0000-4000-8000-0000000000b2';
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(pg_temp.perfil() ->> 'total_resenas', '1', 'Solo cuenta las reseñas publicadas');
select is(jsonb_array_length(pg_temp.perfil() -> 'resenas'), 1, 'Y solo enseña esas');
select is(pg_temp.perfil() #>> '{resenas,0,autor}', 'Andrea M.', 'De quien la escribió, nombre e inicial');
select is(pg_temp.perfil() #>> '{resenas,0,servicio}', 'Paquete completo', 'Y dice de qué servicio es');
select ok(not (pg_temp.perfil() #> '{resenas,0}' ?| array['user_id', 'booking_id']), 'Sin su cuenta ni su reserva');

-- ============================================================ Buscador
select is((select services from public.search_businesses('dona chuy')), 2, 'Se busca sin acentos y dice cuántos servicios tiene');
select is((select count(*)::int from public.search_businesses('d')), 0, 'Desde dos letras');
select is((select count(*)::int from public.search_businesses('%%')), 0, 'Los comodines no traen todo');
select is((select count(*)::int from public.search_businesses(null)), 0, 'Vacío no trae nada');
select ok((select count(*) from public.search_businesses('a%', 500)) <= 12, 'Nunca más de 12');
select is((select logo from public.search_businesses('dona chuy')), null, 'El logo por aprobar tampoco sale aquí');

-- ============================================================ Cuándo deja de verse
reset role;
update public.providers set status = 'suspendido' where id = (select negocio from d);
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(pg_temp.perfil(), null, 'Un negocio suspendido desaparece');
reset role;
update public.providers set status = 'aprobado' where id = (select negocio from d);
update public.services set active = false where id = (select basico from d);
set local role anon;
select is(jsonb_array_length(pg_temp.perfil() -> 'servicios'), 1, 'Un servicio apagado no sale');
reset role;
update public.services set active = false where provider_id = (select negocio from d);
set local role anon;
select is(pg_temp.perfil(), null, 'Sin servicios publicados no hay perfil');
select is((select count(*)::int from public.search_businesses('dona chuy')), 0, 'Ni sale en el buscador');
set local role authenticated;
select pg_temp.como((select dueno from d));
select is(pg_temp.perfil() ->> 'publico', 'false', 'Su dueño lo sigue viendo, con el aviso de que aún no es público');

-- Lo escrito antes de la regla se enseña limpio.
reset role;
select is(private.texto_publico('Comida rica. Llama al 311 123 4567'), 'Comida rica. Llama al [dato oculto]', 'El teléfono viejo sale tapado');

select * from finish();
rollback;
