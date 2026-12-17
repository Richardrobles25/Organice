-- RF-021: el calendario público de un servicio marca cada turno como libre, ocupado, cerrado o pasado.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '9f900000-0000-4000-8000-000000000001',
        'authenticated', 'authenticated', 'calendario1@ejemplo.test', '{"full_name": "Prueba"}', now(), now());
insert into public.providers (id, owner_id, name, slug, status, time_zone)
values ('9f900000-0000-4000-8000-000000000002', '9f900000-0000-4000-8000-000000000001',
        'Salón Calendario', 'salon-calendario', 'aprobado', 'America/Mazatlan');
insert into public.services (id, provider_id, category_id, name, active)
select '9f900000-0000-4000-8000-000000000003', '9f900000-0000-4000-8000-000000000002', id,
       'Renta', true from public.categories where slug = 'salones';
insert into public.resources (id, provider_id, name)
values ('9f900000-0000-4000-8000-000000000004', '9f900000-0000-4000-8000-000000000002', 'Salón');
insert into public.service_resources (service_id, resource_id)
values ('9f900000-0000-4000-8000-000000000003', '9f900000-0000-4000-8000-000000000004');
select private.crear_turnos_iniciales('9f900000-0000-4000-8000-000000000002');

-- Día +10: la noche vendida por fuera. Día +11: el proveedor no atiende.
insert into public.resource_slots (resource_id, during, kind)
values ('9f900000-0000-4000-8000-000000000004',
  tstzrange((current_date + 10 + time '18:00') at time zone 'America/Mazatlan',
            (current_date + 10 + time '23:00') at time zone 'America/Mazatlan'), 'externo');
insert into public.availability (resource_id, from_date, to_date)
values ('9f900000-0000-4000-8000-000000000004', current_date + 11, current_date + 11);

create function pg_temp.estados(p_dia date) returns text language sql as $$
  select string_agg(shift_name || ' ' || state, ', ' order by start_time)
  from public.service_calendar('9f900000-0000-4000-8000-000000000003', p_dia, p_dia)
$$;

set local role anon;
select is(pg_temp.estados(current_date + 9), 'Mañana libre, Noche libre', 'día libre');
select is(pg_temp.estados(current_date + 10), 'Mañana libre, Noche ocupado', 'un turno ocupado');
select is(pg_temp.estados(current_date + 11), 'Mañana cerrado, Noche cerrado', 'día cerrado');
-- Dos días: `current_date` va en UTC y, por la tarde, el "ayer" de UTC todavía es hoy en Tepic.
select is(pg_temp.estados(current_date - 2), 'Mañana pasado, Noche pasado', 'día que ya pasó');
select is((select count(*) from public.service_calendar('9f900000-0000-4000-8000-000000000003',
             current_date, current_date + 400)), 124::bigint, 'como máximo 62 días');
reset role;
update public.providers set status = 'suspendido' where id = '9f900000-0000-4000-8000-000000000002';
select is(pg_temp.estados(current_date + 9), null, 'un negocio no aprobado no enseña calendario');

select * from finish();
rollback;
