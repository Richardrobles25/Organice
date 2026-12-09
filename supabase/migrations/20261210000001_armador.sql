-- Bloque A4 · Armador de fiesta (RF-027, RF-029 y RF-030).
-- El evento en borrador guarda en qué momento del día es la fiesta; cada servicio elegido guarda
-- su turno. Tres funciones: lo libre para el evento, el resumen con precios de hoy y apartar todo.

alter table public.events
  add column day_part text check (day_part in ('dia', 'tarde', 'noche'));
comment on column public.events.day_part is
  'Momento del día elegido en el Armador (día, tarde o noche). Sirve para ofrecer el turno de cada proveedor.';
grant insert (day_part), update (day_part) on public.events to authenticated;

alter table public.event_items add column shift_id uuid references public.shifts;
comment on column public.event_items.shift_id is
  'Turno elegido en el Armador para apartar ese servicio.';
grant insert (shift_id), update (shift_id) on public.event_items to authenticated;

-- Un servicio se elige una sola vez por evento mientras no esté apartado.
create unique index event_items_elegido_una_vez on public.event_items (event_id, service_id)
  where booking_id is null;
create index event_items_shift_id_idx on public.event_items (shift_id);

-- ¿El turno cubre ese momento del día? Se mira una hora de referencia: 12:00, 17:00 o 21:00.
create function private.turno_cubre(p_inicio time, p_fin time, p_momento text) returns boolean
language sql immutable set search_path = '' as $$
  select p_momento is null or (
    with h as (select case p_momento when 'dia' then time '12:00' when 'tarde' then time '17:00'
                                     else time '21:00' end as hora)
    select case when p_fin <= p_inicio then h.hora >= p_inicio or h.hora < p_fin
                else h.hora >= p_inicio and h.hora < p_fin end
    from h)
$$;

create function private.mi_evento(p_evento uuid) returns public.events
language plpgsql stable security definer set search_path = '' as $$
declare
  ev public.events;
begin
  select * into ev from public.events where id = p_evento and user_id = auth.uid();
  if ev.id is null then
    perform private.error_reserva('ORNFD', 'Evento no encontrado');
  end if;
  return ev;
end;
$$;

create function private.foto_servicio(p_servicio uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.url from public.media m
  where m.service_id = p_servicio and m.type = 'foto' and m.moderation_status = 'aprobado'
  order by m.is_main desc, m.position, m.created_at
  limit 1
$$;

-- ============================================================ armador_opciones
-- Servicios de una categoría libres el día del evento, con el turno que cubre el momento elegido
-- (el más corto, si hay varios) y el precio total para los invitados del evento.
create function public.armador_opciones(p_event uuid, p_category text)
returns table (
  service_id uuid, service_name text, provider_id uuid, provider_slug text, provider_name text,
  colonia text, rating_avg numeric, capacity_max int, shift_id uuid, shift_name text,
  start_time time, end_time time, unit text, unit_amount numeric, total numeric, deposit numeric,
  photo text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  ev public.events := private.mi_evento(p_event);
begin
  if ev.date is null or ev.guest_count is null then
    perform private.error_reserva('ORINV', 'Al evento le falta la fecha o los invitados');
  end if;
  return query
  with libres as (
    select s.id, s.name, s.capacity_max as cap, s.deposit_pct as s_pct,
           p.id as pid, p.slug, p.name as pname, p.colonia as pcol, p.rating_avg as prat,
           p.deposit_pct as p_pct,
           c.shift_id as sid, c.shift_name as sname, c.start_time as st, c.end_time as en,
           row_number() over (
             partition by s.id
             order by (c.end_time - c.start_time) + case when c.end_time <= c.start_time
                                                         then interval '24 hours' else interval '0' end,
                      c.start_time) as lugar
    from public.services s
    join public.categories cat on cat.id = s.category_id and cat.slug = p_category
    join public.providers p on p.id = s.provider_id and p.status = 'aprobado'
                           and p.owner_id <> ev.user_id
    cross join lateral public.service_calendar(s.id, ev.date, ev.date) c
    where s.active
      and (s.capacity_max is null or s.capacity_max >= ev.guest_count)
      and c.state = 'libre'
      and private.turno_cubre(c.start_time, c.end_time, ev.day_part)
  ),
  con_precio as (
    select l.*, round(private.precio_reserva(l.id, ev.date, l.sid, ev.guest_count), 2) as monto
    from libres l where l.lugar = 1
  )
  select l.id, l.name, l.pid, l.slug, l.pname, l.pcol, l.prat, l.cap, l.sid, l.sname, l.st, l.en,
         pf.unidad, pf.monto, l.monto,
         least(l.monto, greatest(500, round(l.monto * coalesce(l.s_pct, l.p_pct) / 100.0, 2))),
         private.foto_servicio(l.id)
  from con_precio l
  left join lateral (select * from public.precio_de_fecha(l.id, ev.date) limit 1) pf on true
  where l.monto is not null
  order by l.monto, l.pname;
end;
$$;

-- ============================================================ armador_resumen
-- Lo elegido y lo ya apartado de un evento. Lo elegido lleva el precio de hoy y si sigue libre.
create function public.armador_resumen(p_event uuid)
returns table (
  item_id uuid, service_id uuid, service_name text, provider_slug text, provider_name text,
  category_slug text, category_name text, shift_id uuid, shift_name text,
  total numeric, deposit numeric, fee numeric, requires_deposit boolean,
  available boolean, booking_id uuid, booking_status text, photo text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  ev public.events := private.mi_evento(p_event);
  tarifa jsonb := coalesce((select value from public.app_settings where key = 'tarifa_servicio'), '{}');
  pct_tarifa numeric := case when (tarifa ->> 'activa')::boolean
                             then (tarifa ->> 'porcentaje')::numeric else 0 end;
begin
  return query
  select x.id, s.id, s.name, p.slug, p.name, cat.slug, cat.name, sh.id, sh.name,
         x.monto,
         case when b.id is not null then b.deposit_amount
              else least(x.monto, greatest(500, round(x.monto * coalesce(s.deposit_pct, p.deposit_pct) / 100.0, 2))) end,
         case when b.id is not null then b.user_fee else round(x.monto * pct_tarifa, 2) end,
         coalesce(s.requires_deposit, p.requires_deposit_to_book),
         b.id is not null or (
           x.monto is not null and s.active and p.status = 'aprobado'
           and (s.capacity_max is null or ev.guest_count is null or s.capacity_max >= ev.guest_count)
           and exists (select 1 from public.service_calendar(s.id, ev.date, ev.date) c
                       where c.shift_id = sh.id and c.state = 'libre')),
         b.id, b.status::text, private.foto_servicio(s.id)
  from (
    select ei.*, case when ei.booking_id is not null
                      then (select bk.total from public.bookings bk where bk.id = ei.booking_id)
                      when ev.date is null or ev.guest_count is null or ei.shift_id is null then null
                      else round(private.precio_reserva(ei.service_id, ev.date, ei.shift_id, ev.guest_count), 2)
                 end as monto
    from public.event_items ei where ei.event_id = ev.id
  ) x
  join public.services s on s.id = x.service_id
  join public.providers p on p.id = s.provider_id
  left join public.categories cat on cat.id = s.category_id
  left join public.bookings b on b.id = x.booking_id
  left join public.shifts sh on sh.id = coalesce(b.shift_id, x.shift_id)
  where b.id is null or b.status not in ('cancelada', 'expirada')
  order by x.created_at;
end;
$$;

-- ============================================================ armador_apartar
-- Aparta todo lo elegido de una vez. Todo o nada: si un servicio ya no está libre no se aparta
-- ninguno (create_booking falla y se deshace la operación completa).
create function public.armador_apartar(p_event uuid, p_payment_method text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ev public.events := private.mi_evento(p_event);
  it record;
  res jsonb;
  reservas jsonb := '[]'::jsonb;
  suma numeric := 0;
  suma_anticipo numeric := 0;
begin
  if ev.date is null or ev.guest_count is null then
    perform private.error_reserva('ORINV', 'Al evento le falta la fecha o los invitados');
  end if;
  if not exists (select 1 from public.event_items where event_id = ev.id and booking_id is null) then
    perform private.error_reserva('ORINV', 'Todavía no eliges ningún servicio');
  end if;
  for it in
    select ei.id, ei.service_id, ei.shift_id from public.event_items ei
    where ei.event_id = ev.id and ei.booking_id is null
    order by ei.created_at
  loop
    if it.shift_id is null then
      perform private.error_reserva('ORINV', 'A un servicio le falta el turno');
    end if;
    -- create_booking anota su propia fila en event_items (ya con la reserva): la elegida se quita.
    delete from public.event_items where id = it.id;
    res := public.create_booking(it.service_id, array[ev.date], it.shift_id, ev.guest_count,
                                 null, ev.id, null, p_payment_method, null);
    reservas := reservas || (res -> 'bookings');
    suma := suma + (res ->> 'total')::numeric;
    suma_anticipo := suma_anticipo + (res ->> 'depositTotal')::numeric;
  end loop;
  return jsonb_build_object('eventId', ev.id, 'bookings', reservas, 'total', suma,
                            'depositTotal', suma_anticipo);
end;
$$;

-- ============================================================ Permisos
revoke execute on function public.armador_opciones(uuid, text), public.armador_resumen(uuid),
  public.armador_apartar(uuid, text) from public, anon;
grant execute on function public.armador_opciones(uuid, text), public.armador_resumen(uuid),
  public.armador_apartar(uuid, text) to authenticated;
revoke execute on function private.turno_cubre(time, time, text), private.mi_evento(uuid),
  private.foto_servicio(uuid) from public, anon, authenticated;
