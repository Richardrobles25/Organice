-- Bloque A4 · Lista de pendientes por tipo de evento (RF-028): se copia de la plantilla una sola
-- vez, cambia con el tipo de evento mientras no se marque nada y solo la ve quien hace la fiesta.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', correo, now(), now(), now()
from (values ('a4280000-0000-4000-8000-000000000001', 'pendientes1@ejemplo.test'),
             ('a4280000-0000-4000-8000-000000000002', 'pendientes2@ejemplo.test')) v (id, correo);
insert into public.events (id, user_id, type, name, date, guest_count, status, wizard_step)
values ('a4280000-0000-4000-8000-0000000000e1', 'a4280000-0000-4000-8000-000000000001', 'xv', 'XV años',
        current_date + 300, 150, 'borrador', 2);

select ok((select count(*) from public.event_templates where event_type in ('xv', 'boda', 'cumpleanos', 'bautizo', 'otro')) = 5,
  'Hay plantilla para cada tipo de evento del Armador');

set local role authenticated;
select pg_temp.como('a4280000-0000-4000-8000-000000000001');

select is((select count(*)::int from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1')), 9,
  'La primera vez se copia la plantilla de XV años');
select is((select title from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1') limit 1), 'Salón',
  'En el orden de la plantilla');
select is((select count(*)::int from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1')), 9,
  'Pedirla otra vez no duplica nada');
select is((select count(*)::int from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1')
           where essential and category_slug is not null), 5, 'Los esenciales de XV llevan su categoría');

-- Cambia el tipo de evento sin haber marcado nada: la lista cambia.
update public.events set type = 'boda' where id = 'a4280000-0000-4000-8000-0000000000e1';
select ok(exists (select 1 from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1')
                  where title = 'Apartar la ceremonia'), 'Si cambia a boda, sale la lista de boda');
select ok(not exists (select 1 from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1')
                      where title = 'Ensayar el vals'), 'Y ya no la de XV');

-- Marca uno: desde ahí la lista ya no se cambia sola.
update public.event_tasks set done_at = now()
where event_id = 'a4280000-0000-4000-8000-0000000000e1' and title = 'Apartar la ceremonia';
update public.events set type = 'cumpleanos' where id = 'a4280000-0000-4000-8000-0000000000e1';
select ok(exists (select 1 from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1')
                  where title = 'Apartar la ceremonia' and done_at is not null),
  'Con algo marcado, cambiar el tipo no borra lo que ya hizo');

-- Otra persona no ve ni toca la lista.
select pg_temp.como('a4280000-0000-4000-8000-000000000002');
select throws_ok($$ select * from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1') $$,
  'ORNFD', 'Evento no encontrado', 'Nadie pide la lista de otra fiesta');
select is((select count(*)::int from public.event_tasks where event_id = 'a4280000-0000-4000-8000-0000000000e1'), 0,
  'Ni la lee directo de la tabla');
update public.event_tasks set done_at = null where event_id = 'a4280000-0000-4000-8000-0000000000e1';
reset role;
select is((select count(*)::int from public.event_tasks
           where event_id = 'a4280000-0000-4000-8000-0000000000e1' and done_at is not null), 1,
  'Ni la desmarca');

set local role anon;
select throws_ok($$ select * from public.armador_pendientes('a4280000-0000-4000-8000-0000000000e1') $$,
  '42501', null, 'Sin sesión no se puede llamar');
reset role;

-- Los clientes no cambian las columnas que pone la plantilla.
set local role authenticated;
select pg_temp.como('a4280000-0000-4000-8000-000000000001');
select throws_ok($$ update public.event_tasks set from_template = 'otro'
                    where event_id = 'a4280000-0000-4000-8000-0000000000e1' $$,
  '42501', null, 'El cliente no reescribe de qué plantilla salió');
reset role;

select * from finish();
rollback;
