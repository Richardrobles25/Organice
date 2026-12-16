-- Bloque A4 · RF-028 · Checklist por tipo de evento.
-- Cada tipo de fiesta tiene una plantilla de tareas esenciales y opcionales. Las tareas de una
-- categoría (salón, banquete…) se palomean solas al apartar ese servicio, y se avisa 7, 3 y 1 día
-- antes de la fecha límite de lo que falta.

alter table public.event_tasks
  add column category text,
  add column due_date date,
  add column source text not null default 'propia' check (source in ('plantilla', 'propia')),
  add column done_by text check (done_by in ('persona', 'reserva'));
comment on column public.event_tasks.category is
  'Categoría que la cumple sola al apartarse (slug de categories) o "invitados".';
comment on column public.event_tasks.due_date is 'Fecha límite sugerida (antes de la fiesta).';
comment on column public.event_tasks.source is 'plantilla (vino del tipo de evento) o propia.';
comment on column public.event_tasks.done_by is
  'Quién la palomeó: la persona o una reserva (se despalomea si la reserva se cancela).';
grant insert (due_date), update (due_date) on public.event_tasks to authenticated;

alter table public.events add column task_reminders boolean not null default true;
comment on column public.events.task_reminders is
  'Avisar 7, 3 y 1 día antes de la fecha límite de cada tarea pendiente (RF-028).';
grant update (task_reminders) on public.events to authenticated;

create index event_tasks_due_date_idx on public.event_tasks (due_date) where done_at is null;

-- ============================================================ Plantillas
-- items: título, esencial, categoría que la cumple y días antes de la fiesta para hacerla.
insert into public.event_templates (event_type, items) values
('xv', '[
  {"titulo": "Elegir el salón", "esencial": true, "categoria": "salones", "dias": 150},
  {"titulo": "Contratar banquete", "esencial": true, "categoria": "catering", "dias": 120},
  {"titulo": "Contratar música", "esencial": true, "categoria": "espectaculos", "dias": 120},
  {"titulo": "Definir la lista de invitados", "esencial": true, "categoria": "invitados", "dias": 100},
  {"titulo": "Apartar mobiliario", "esencial": true, "categoria": "mobiliario", "dias": 90},
  {"titulo": "Elegir decoración", "esencial": true, "categoria": "decoracion", "dias": 60},
  {"titulo": "Contratar foto y video", "esencial": true, "categoria": "fotografia", "dias": 90},
  {"titulo": "Encargar el pastel", "esencial": true, "categoria": "pasteleria", "dias": 30},
  {"titulo": "Enviar las invitaciones", "esencial": true, "dias": 45},
  {"titulo": "Pagar los saldos", "esencial": true, "dias": 7},
  {"titulo": "Vestido y accesorios", "esencial": false, "dias": 90},
  {"titulo": "Maquillaje y peinado", "esencial": false, "dias": 30},
  {"titulo": "Coreografía del vals", "esencial": false, "dias": 60},
  {"titulo": "Recuerdos para invitados", "esencial": false, "dias": 30},
  {"titulo": "Elegir chambelanes", "esencial": false, "dias": 120},
  {"titulo": "Misa o ceremonia", "esencial": false, "dias": 60},
  {"titulo": "Sesión de fotos previa", "esencial": false, "dias": 45},
  {"titulo": "Preparar el brindis", "esencial": false, "dias": 14}
]'),
('boda', '[
  {"titulo": "Elegir el salón", "esencial": true, "categoria": "salones", "dias": 240},
  {"titulo": "Contratar banquete", "esencial": true, "categoria": "catering", "dias": 180},
  {"titulo": "Contratar música", "esencial": true, "categoria": "espectaculos", "dias": 150},
  {"titulo": "Definir la lista de invitados", "esencial": true, "categoria": "invitados", "dias": 150},
  {"titulo": "Apartar mobiliario", "esencial": true, "categoria": "mobiliario", "dias": 120},
  {"titulo": "Elegir decoración", "esencial": true, "categoria": "decoracion", "dias": 90},
  {"titulo": "Contratar foto y video", "esencial": true, "categoria": "fotografia", "dias": 180},
  {"titulo": "Encargar el pastel", "esencial": true, "categoria": "pasteleria", "dias": 45},
  {"titulo": "Enviar las invitaciones", "esencial": true, "dias": 60},
  {"titulo": "Pagar los saldos", "esencial": true, "dias": 7},
  {"titulo": "Vestido y traje", "esencial": false, "dias": 150},
  {"titulo": "Anillos", "esencial": false, "dias": 90},
  {"titulo": "Trámite del civil", "esencial": false, "dias": 90},
  {"titulo": "Ceremonia religiosa", "esencial": false, "dias": 180},
  {"titulo": "Maquillaje y peinado", "esencial": false, "dias": 30},
  {"titulo": "Recuerdos para invitados", "esencial": false, "dias": 30},
  {"titulo": "Despedida de solteros", "esencial": false, "dias": 21},
  {"titulo": "Luna de miel", "esencial": false, "dias": 60}
]'),
('cumpleanos', '[
  {"titulo": "Elegir el lugar", "esencial": true, "categoria": "salones", "dias": 60},
  {"titulo": "Contratar la comida", "esencial": true, "categoria": "catering", "dias": 45},
  {"titulo": "Contratar música o show", "esencial": true, "categoria": "espectaculos", "dias": 45},
  {"titulo": "Definir la lista de invitados", "esencial": true, "categoria": "invitados", "dias": 40},
  {"titulo": "Encargar el pastel", "esencial": true, "categoria": "pasteleria", "dias": 14},
  {"titulo": "Enviar las invitaciones", "esencial": true, "dias": 21},
  {"titulo": "Pagar los saldos", "esencial": true, "dias": 7},
  {"titulo": "Elegir decoración", "esencial": false, "categoria": "decoracion", "dias": 30},
  {"titulo": "Apartar mobiliario", "esencial": false, "categoria": "mobiliario", "dias": 30},
  {"titulo": "Contratar fotografía", "esencial": false, "categoria": "fotografia", "dias": 30},
  {"titulo": "Recuerdos o bolos", "esencial": false, "dias": 14},
  {"titulo": "Piñata", "esencial": false, "dias": 7}
]'),
('bautizo', '[
  {"titulo": "Apartar la iglesia", "esencial": true, "dias": 90},
  {"titulo": "Elegir el salón", "esencial": true, "categoria": "salones", "dias": 75},
  {"titulo": "Contratar banquete", "esencial": true, "categoria": "catering", "dias": 60},
  {"titulo": "Definir la lista de invitados", "esencial": true, "categoria": "invitados", "dias": 60},
  {"titulo": "Encargar el pastel", "esencial": true, "categoria": "pasteleria", "dias": 21},
  {"titulo": "Enviar las invitaciones", "esencial": true, "dias": 30},
  {"titulo": "Pagar los saldos", "esencial": true, "dias": 7},
  {"titulo": "Ropón y vela", "esencial": false, "dias": 30},
  {"titulo": "Confirmar padrinos", "esencial": false, "dias": 60},
  {"titulo": "Elegir decoración", "esencial": false, "categoria": "decoracion", "dias": 30},
  {"titulo": "Contratar fotografía", "esencial": false, "categoria": "fotografia", "dias": 45},
  {"titulo": "Contratar música", "esencial": false, "categoria": "espectaculos", "dias": 45},
  {"titulo": "Recuerdos para invitados", "esencial": false, "dias": 21}
]'),
('otro', '[
  {"titulo": "Elegir el lugar", "esencial": true, "categoria": "salones", "dias": 60},
  {"titulo": "Contratar la comida", "esencial": true, "categoria": "catering", "dias": 45},
  {"titulo": "Definir la lista de invitados", "esencial": true, "categoria": "invitados", "dias": 40},
  {"titulo": "Enviar las invitaciones", "esencial": true, "dias": 21},
  {"titulo": "Pagar los saldos", "esencial": true, "dias": 7},
  {"titulo": "Contratar música", "esencial": false, "categoria": "espectaculos", "dias": 45},
  {"titulo": "Elegir decoración", "esencial": false, "categoria": "decoracion", "dias": 30},
  {"titulo": "Contratar fotografía", "esencial": false, "categoria": "fotografia", "dias": 30},
  {"titulo": "Encargar el pastel", "esencial": false, "categoria": "pasteleria", "dias": 14}
]')
on conflict (event_type) do update set items = excluded.items;

-- ============================================================ usar_plantilla
-- Pone la plantilla de un tipo de evento. Lo palomeado y las tareas propias se quedan; las demás
-- tareas de plantilla se cambian por las del nuevo tipo.
create function public.usar_plantilla(p_event uuid, p_type text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events := private.mi_evento(p_event);
  items jsonb;
  hoy date := (now() at time zone ev.time_zone)::date;
  plazo int;
  mayor int;
begin
  select t.items into items from public.event_templates t where t.event_type = p_type;
  if items is null then
    perform private.error_reserva('ORINV', 'Tipo de evento desconocido');
  end if;
  -- Si falta menos tiempo del que pide la plantilla, se aprietan las fechas en lo que queda,
  -- sin cambiar el orden (en vez de amontonar todo en el mismo día).
  plazo := ev.date - hoy;
  select max((i ->> 'dias')::int) into mayor from jsonb_array_elements(items) i;
  update public.events set type = p_type where id = ev.id;
  delete from public.event_tasks
  where event_id = ev.id and source = 'plantilla' and done_at is null;
  insert into public.event_tasks (event_id, title, essential, category, due_date, source)
  select ev.id, i ->> 'titulo', (i ->> 'esencial')::boolean, i ->> 'categoria',
         case when ev.date is not null and i ? 'dias'
              then greatest(hoy, ev.date - case when plazo >= mayor then (i ->> 'dias')::int
                                                 else (i ->> 'dias')::int * greatest(plazo, 0) / mayor
                                            end) end,
         'plantilla'
  from jsonb_array_elements(items) with ordinality as x(i, n)
  where not exists (select 1 from public.event_tasks t
                    where t.event_id = ev.id and lower(t.title) = lower(i ->> 'titulo'))
  order by x.n;
  -- Lo que ya está apartado sale palomeado desde el principio.
  perform private.sincronizar_checklist(ev.id);
end;
$$;

-- ============================================================ checklist
-- Qué categorías ya están cubiertas en un evento: las que tienen una reserva activa (con el negocio
-- y cómo va), y los invitados si el evento o alguna de sus reservas ya los tiene.
create function private.cumplidas(p_event uuid)
returns table (categoria text, detalle text)
language sql stable security definer set search_path = '' as $$
  select distinct on (c.slug) c.slug,
         p.name || ' · ' || case b.status when 'esperando_pago' then 'apartado'
                                          when 'confirmada' then 'confirmado'
                                          else 'pagado' end
  from public.bookings b
  join public.services s on s.id = b.service_id
  join public.categories c on c.id = s.category_id
  join public.providers p on p.id = b.provider_id
  where b.event_id = p_event
    and b.status in ('esperando_pago', 'confirmada', 'anticipo_pagado', 'pagada', 'completada')
  union all
  select 'invitados', n || ' personas'
  from (select coalesce(e.guest_count,
                        (select max(b.guest_count) from public.bookings b where b.event_id = e.id
                           and b.status not in ('cancelada', 'expirada'))) as n
        from public.events e where e.id = p_event) x
  where n is not null
$$;

-- Palomea las tareas que ya cumple una reserva, y despalomea las que palomeó una reserva que ya
-- no está (cancelada o expirada). Corre sola al cambiar una reserva o los invitados del evento.
create function private.sincronizar_checklist(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.event_tasks t set done_at = now(), done_by = 'reserva'
  where t.event_id = p_event and t.done_at is null
    and t.category in (select categoria from private.cumplidas(p_event));
  update public.event_tasks t set done_at = null, done_by = null
  where t.event_id = p_event and t.done_by = 'reserva'
    and (t.category is null or t.category not in (select categoria from private.cumplidas(p_event)));
end;
$$;

create function private.reserva_cambia_checklist() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    perform private.sincronizar_checklist(old.event_id);
  end if;
  if tg_op <> 'DELETE' and (tg_op = 'INSERT' or new.event_id is distinct from old.event_id
                            or new.status is distinct from old.status
                            or new.guest_count is distinct from old.guest_count) then
    perform private.sincronizar_checklist(new.event_id);
  end if;
  return null;
end;
$$;
create trigger bookings_checklist after insert or update of status, event_id, guest_count or delete
  on public.bookings for each row execute function private.reserva_cambia_checklist();

create function private.invitados_cambian_checklist() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.sincronizar_checklist(new.id);
  return null;
end;
$$;
create trigger events_checklist after update of guest_count on public.events
  for each row when (new.guest_count is distinct from old.guest_count)
  execute function private.invitados_cambian_checklist();

-- Las tareas de un evento, con el detalle de la reserva que palomeó cada una.
create function public.checklist(p_event uuid)
returns table (id uuid, title text, essential boolean, category text, due_date date,
               done_at timestamptz, done_by text, source text, detail text)
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events := private.mi_evento(p_event);
begin
  -- La plantilla no se pone sola: la elige la persona con usar_plantilla.
  -- Por si algo cambió sin pasar por los disparadores, se sincroniza antes de leer.
  perform private.sincronizar_checklist(ev.id);
  return query
  select t.id, t.title, t.essential, t.category, t.due_date, t.done_at, t.done_by, t.source,
         case when t.done_by = 'reserva' then cu.detalle end
  from public.event_tasks t
  left join private.cumplidas(ev.id) cu on cu.categoria = t.category
  where t.event_id = ev.id
  order by t.essential desc, t.due_date nulls last, t.created_at;
end;
$$;

-- Marcar a mano también anota quién la palomeó.
create function private.tarea_marcada() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.done_at is null then
    new.done_by := null;
  elsif old.done_at is null and new.done_by is null then
    new.done_by := 'persona';
  end if;
  return new;
end;
$$;
create trigger event_tasks_marcada before update of done_at on public.event_tasks
  for each row execute function private.tarea_marcada();

-- ============================================================ Recordatorios
-- Una vez al día: avisa de cada tarea pendiente a 7, 3 y 1 día de su fecha límite.
create function private.avisar_tareas() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.notifications (user_id, category, type, data)
  select e.user_id, 'sistema', 'aviso',
         jsonb_build_object(
           'titulo', 'Pendiente de tu fiesta: ' || t.title,
           'texto', case t.due_date - (now() at time zone e.time_zone)::date when 1 then 'Vence mañana'
                         else 'Vence en ' || (t.due_date - (now() at time zone e.time_zone)::date) || ' días' end
                    || ' (' || to_char(t.due_date, 'DD/MM/YYYY') || ') · '
                    || coalesce(e.name, 'Mi evento') || '.',
           'enlace', '/eventos/' || e.id || '/checklist',
           'tarea', t.id, 'dias', t.due_date - (now() at time zone e.time_zone)::date)
  from public.event_tasks t
  join public.events e on e.id = t.event_id
  where t.done_at is null and t.due_date is not null and e.task_reminders
    and e.status in ('borrador', 'activo')
    and t.due_date - (now() at time zone e.time_zone)::date in (7, 3, 1)
    and not exists (
      select 1 from public.notifications x
      where x.user_id = e.user_id and x.type = 'aviso' and x.data ->> 'tarea' = t.id::text
        and (x.data ->> 'dias')::int = t.due_date - (now() at time zone e.time_zone)::date);
  get diagnostics n = row_count;
  return n;
end;
$$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- 16:00 UTC = 9 de la mañana en Tepic.
    perform cron.schedule('avisar-tareas', '0 16 * * *', 'select private.avisar_tareas()');
  end if;
end;
$$;

-- ============================================================ Permisos
revoke execute on function public.usar_plantilla(uuid, text), public.checklist(uuid)
  from public, anon;
grant execute on function public.usar_plantilla(uuid, text), public.checklist(uuid)
  to authenticated;
revoke execute on function private.avisar_tareas(), private.tarea_marcada(),
  private.cumplidas(uuid), private.sincronizar_checklist(uuid),
  private.reserva_cambia_checklist(), private.invitados_cambian_checklist()
  from public, anon, authenticated;
