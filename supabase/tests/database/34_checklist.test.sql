-- Bloque A4 · RF-028: checklist por tipo de evento.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000341',
   'authenticated', 'authenticated', 'ana-checklist@ejemplo.test', '{"full_name": "Ana"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000342',
   'authenticated', 'authenticated', 'beto-checklist@ejemplo.test', '{"full_name": "Beto"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000343',
   'authenticated', 'authenticated', 'caro-checklist@ejemplo.test', '{"full_name": "Caro"}', now(), now());
insert into public.providers (id, owner_id, name, slug, colonia, status, requires_deposit_to_book) values
  ('93000000-0000-4000-8000-000000000341', '91000000-0000-4000-8000-000000000342', 'Salón Checklist', 'chk-salon', 'Centro', 'aprobado', false);
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('96000000-0000-4000-8000-000000000341', '93000000-0000-4000-8000-000000000341', 'Noche', '18:00', '02:00');
insert into public.resources (id, provider_id, name) values
  ('95000000-0000-4000-8000-000000000341', '93000000-0000-4000-8000-000000000341', 'Salón');
insert into public.services (id, provider_id, category_id, name, capacity_max)
select '94000000-0000-4000-8000-000000000341', '93000000-0000-4000-8000-000000000341', c.id, 'Renta', 200
  from public.categories c where c.slug = 'salones';
insert into public.service_resources (service_id, resource_id) values
  ('94000000-0000-4000-8000-000000000341', '95000000-0000-4000-8000-000000000341');
insert into public.prices (service_id, unit, amount) values ('94000000-0000-4000-8000-000000000341', 'fijo', 18000);

create function pg_temp.soy(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table mio (evento uuid);
grant all on mio to authenticated;

select pg_temp.soy('91000000-0000-4000-8000-000000000341');
set local role authenticated;
with nuevo as (
  insert into public.events (user_id, type, name, date, status)
  values ('91000000-0000-4000-8000-000000000341', 'xv', 'XV años', (now() at time zone 'America/Mazatlan')::date + 100, 'borrador')
  returning id)
insert into mio select id from nuevo;

-- La plantilla no se pone sola: hasta que la persona la elige, la lista está vacía.
select is((select count(*)::int from public.checklist((select evento from mio))), 0,
  'sin elegir plantilla no hay tareas');
select lives_ok($$ select public.usar_plantilla((select evento from mio), 'xv') $$,
  'la persona elige la plantilla de XV años');
select is((select count(*)::int from public.checklist((select evento from mio))), 18,
  'la plantilla de XV años trae 18 tareas');
select is((select count(*)::int from public.checklist((select evento from mio)) where essential), 10,
  '10 son esenciales');
select is(
  (select due_date from public.checklist((select evento from mio)) where title = 'Pagar los saldos'),
  (now() at time zone 'America/Mazatlan')::date + 96,
  'con menos tiempo del que pide la plantilla, las fechas se aprietan en lo que queda');
select is(
  (select due_date from public.checklist((select evento from mio)) where title = 'Elegir el salón'),
  (now() at time zone 'America/Mazatlan')::date, 'la tarea más temprana queda para hoy');

-- Al apartar el salón su tarea se palomea sola, con el nombre del negocio.
select lives_ok(
  $$ select public.create_booking('94000000-0000-4000-8000-000000000341', array[(now() at time zone 'America/Mazatlan')::date + 100],
       '96000000-0000-4000-8000-000000000341', 120, null, (select evento from mio), null, null, null) $$,
  'aparta el salón para su fiesta');
select is(
  (select done_by from public.event_tasks where event_id = (select evento from mio) and category = 'salones'),
  'reserva', 'se palomea en cuanto se aparta, sin tener que abrir el checklist');
select results_eq(
  $$ select done_by, detail from public.checklist((select evento from mio)) where category = 'salones' $$,
  $$ values ('reserva', 'Salón Checklist · confirmado') $$,
  'la tarea del salón se palomea sola con el negocio');
select results_eq(
  $$ select done_by, detail from public.checklist((select evento from mio)) where category = 'invitados' $$,
  $$ values ('reserva', '120 personas') $$,
  'con invitados anotados, la lista de invitados cuenta como hecha');

-- Palomear a mano y agregar una propia.
update public.event_tasks set done_at = now()
 where event_id = (select evento from mio) and title = 'Vestido y accesorios';
insert into public.event_tasks (event_id, title) values ((select evento from mio), 'Contratar mariachi');
select is((select done_by from public.event_tasks where event_id = (select evento from mio) and title = 'Vestido y accesorios'),
  'persona', 'lo palomeado a mano queda a nombre de la persona');

-- Cambiar a la plantilla de boda: lo palomeado y lo propio se quedan.
select lives_ok($$ select public.usar_plantilla((select evento from mio), 'boda') $$, 'cambia a boda');
select ok(
  (select bool_and(title in (select title from public.checklist((select evento from mio))))
     from (values ('Vestido y accesorios'), ('Contratar mariachi'), ('Elegir el salón'), ('Anillos')) v(title)),
  'conserva lo palomeado y lo propio, y suma lo de boda');
select ok(not exists (select 1 from public.checklist((select evento from mio)) where title = 'Coreografía del vals'),
  'quita lo de XV años que no estaba hecho');

-- Nadie más ve ni cambia el checklist.
select pg_temp.soy('91000000-0000-4000-8000-000000000343');
select throws_ok($$ select * from public.checklist((select evento from mio)) $$, 'ORNFD', null,
  'el checklist es solo de quien hace la fiesta');

-- Recordatorios: 7 días antes de "Pagar los saldos" (y nunca dos veces el mismo).
reset role;
update public.event_tasks set due_date = (now() at time zone 'America/Mazatlan')::date + 7
 where event_id = (select evento from mio) and title = 'Pagar los saldos';
select is(private.avisar_tareas(), 1, 'avisa de la tarea que vence en 7 días');
select is(private.avisar_tareas(), 0, 'no repite el aviso el mismo día');
update public.event_tasks set due_date = (now() at time zone 'America/Mazatlan')::date + 3
 where event_id = (select evento from mio) and category = 'salones';
select is(private.avisar_tareas(), 0, 'no avisa de lo que ya palomeó una reserva');

-- Si se cancela la reserva, la tarea vuelve a quedar pendiente (sin abrir el checklist).
update public.bookings set status = 'cancelada', cancelled_at = now(), cancelled_by = 'usuario'
 where event_id = (select evento from mio);
select is(
  (select done_at from public.event_tasks where event_id = (select evento from mio) and category = 'salones'),
  null, 'al cancelar la reserva, la tarea del salón se despalomea sola');
select is(
  (select done_by from public.event_tasks where event_id = (select evento from mio) and title = 'Vestido y accesorios'),
  'persona', 'lo palomeado a mano no se toca');

select * from finish();
rollback;
