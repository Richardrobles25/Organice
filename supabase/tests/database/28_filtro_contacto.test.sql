-- Pieza 1.11 · Filtro de contacto en el chat: oculta teléfonos, correos, enlaces y redes antes de
-- apartar, registra el intento y Moderación lo revisa.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a9000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'contacto' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated',
    'aal', 'aal2', 'amr', json_build_array(json_build_object('method', 'totp',
    'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;
create temp table c as select pg_temp.cuenta(1) as soporte, pg_temp.cuenta(2) as cliente;
delete from public.user_roles where profile_id = (select soporte from c);
insert into public.user_roles (profile_id, role) values ((select soporte from c), 'soporte');
insert into public.staff_members (profile_id) values ((select soporte from c));
create temp table conv (id uuid);
with n as (insert into public.conversations (user_id, provider_id)
           select (select cliente from c), id from public.providers limit 1 returning id)
insert into conv select id from n;

select is(private.tipos_de_contacto('Hola, somos 120 personas el 15/12/2026 y el precio de $12,500.00 está bien'),
  '{}'::text[], 'No confunde precios, fechas ni número de invitados con un teléfono');
select is(private.tipos_de_contacto('Mándame WhatsApp al 311 123 4567'), '{telefono,redes}'::text[],
  'Detecta teléfono y WhatsApp');
select is(private.tipos_de_contacto('mi correo es ana arroba gmail punto com'), '{correo}'::text[],
  'Detecta un correo escrito con palabras');

insert into public.messages (conversation_id, sender_id, body)
values ((select id from conv), (select cliente from c), 'Pásame tu cel, el mío es 311-123-45-67');
select is((select body from public.messages where conversation_id = (select id from conv)),
  'Pásame tu cel, el mío es [dato oculto]', 'El mensaje se guarda con el dato oculto');
select ok((select contact_filtered from public.messages where conversation_id = (select id from conv)),
  'Y queda marcado como filtrado');
select is((select kinds from public.contact_attempts where sender_id = (select cliente from c)),
  '{telefono}'::text[], 'Se registra el intento, solo con el tipo de dato');

insert into public.messages (conversation_id, sender_id, body)
values ((select id from conv), (select cliente from c), '¿Tienen libre el 20 de diciembre?');
select is((select count(*)::int from public.contact_attempts where sender_id = (select cliente from c)), 1,
  'Un mensaje normal no cuenta como intento');

grant select on c to authenticated;
set local role authenticated;
select pg_temp.como((select soporte from c));
select is((select sin_revisar from public.intentos_contacto() where persona = (select cliente from c)), 1,
  'Moderación ve a la persona con su intento sin revisar');
select lives_ok($$ select public.revisar_intentos((select cliente from c), 'advertido', 'Pidió el celular antes de apartar') $$,
  'Soporte le manda una advertencia');
reset role;
select is((select data ->> 'titulo' from public.notifications where user_id = (select cliente from c)),
  'Los datos de contacto se comparten al apartar', 'A la persona le llega la advertencia');

select * from finish();
rollback;
