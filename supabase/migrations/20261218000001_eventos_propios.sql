-- Bloque B2 · RF-064 · Eventos propios: lo que el proveedor vende fuera de ORGANICE, con los datos de
-- su cliente, para que lleve aquí toda su agenda.
--
-- Un evento ocupa UN espacio del servicio (igual que una reserva), no todo el negocio: quien tiene
-- tres equipos puede seguir vendiendo los otros dos. Sus horas van en `resource_slots`, así que no se
-- pueden encimar con una reserva aunque ocurran a la vez.

create table public.own_events (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers on delete cascade,
  service_id uuid references public.services on delete set null,
  resource_id uuid references public.resources on delete set null,
  day date not null,
  during tstzrange not null check (not isempty(during) and not lower_inf(during) and not upper_inf(during)),
  shift_id uuid references public.shifts on delete set null,
  all_day boolean not null default false,
  title text not null check (char_length(title) between 1 and 80),
  client_name text not null check (char_length(client_name) between 1 and 80),
  client_phone text check (char_length(client_phone) <= 20),
  place text check (char_length(place) <= 160),
  guest_count int check (guest_count between 1 and 100000),
  price numeric(12, 2) check (price >= 0),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint own_events_sin_traslape exclude using gist (resource_id with =, during with &&)
);
comment on table public.own_events is
  'Eventos que el proveedor vendió fuera de ORGANICE. Tiene datos personales de sus clientes: solo los ve él, con funciones.';
comment on column public.own_events.resource_id is 'El espacio que ocupa (uno solo), elegido al guardar.';
comment on column public.own_events.shift_id is 'Horario elegido; vacío con all_day = día completo; vacío sin all_day = otras horas.';
create index own_events_provider_idx on public.own_events (provider_id, day);

alter table public.own_events enable row level security;
revoke all on public.own_events from anon, authenticated;
create trigger own_events_updated_at before update on public.own_events
  for each row execute function public.set_updated_at();

alter table public.resource_slots
  add column own_event_id uuid references public.own_events on delete cascade;
create index resource_slots_own_event_idx on public.resource_slots (own_event_id)
  where own_event_id is not null;

-- ============================================================ Ayudantes
-- Aparta las horas del evento. Las que ya cubre un bloqueo se dejan así: tampoco se pueden apartar.
create function private.ocupar_evento(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.own_events;
begin
  select * into e from public.own_events where id = p_event;
  delete from public.resource_slots where own_event_id = p_event;
  if e.resource_id is null then
    return;
  end if;
  insert into public.resource_slots (resource_id, during, kind, own_event_id)
  select e.resource_id, h, 'bloqueo', e.id
  from unnest(tstzmultirange(e.during) - coalesce(
    (select range_agg(rs.during) from public.resource_slots rs
     where rs.resource_id = e.resource_id and rs.during && e.during), '{}'::tstzmultirange)) h;
end;
$$;

-- Al quitar un bloqueo que cubría un evento, el evento recupera sus horas en la misma operación.
create function private.eventos_tras_bloqueo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.ocupar_evento(e.id)
  from public.own_events e
  where e.provider_id = old.provider_id and e.day between old.day - 1 and old.day + 1
    and exists (select 1 from public.providers p where p.id = old.provider_id);
  return null;
end;
$$;
-- Va después de que se borran las horas del bloqueo: Postgres los corre por orden alfabético.
create trigger calendar_blocks_eventos after delete on public.calendar_blocks
  for each row when (old.day is not null) execute function private.eventos_tras_bloqueo();

create function private.json_evento_propio(e public.own_events) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', e.id, 'dia', e.day, 'titulo', e.title, 'cliente', e.client_name,
    'telefono', e.client_phone, 'lugar', e.place, 'invitados', e.guest_count, 'precio', e.price,
    'notas', e.notes, 'servicioId', e.service_id,
    'servicio', (select s.name from public.services s where s.id = e.service_id),
    'turnoId', e.shift_id, 'completo', e.all_day,
    'inicio', to_char(lower(e.during) at time zone p.time_zone, 'HH24:MI'),
    'fin', to_char(upper(e.during) at time zone p.time_zone, 'HH24:MI'),
    -- Los horarios de ese día en los que cae.
    'turnos', (select coalesce(jsonb_agg(sh.id), '[]') from public.shifts sh
               where sh.provider_id = p.id and private.rango_turno(sh.id, e.day) && e.during))
  from public.providers p where p.id = e.provider_id
$$;

-- ============================================================ Leer
create function public.list_own_events(p_provider uuid, p_from date, p_to date, p_service uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, p_service);
begin
  return (select coalesce(jsonb_agg(private.json_evento_propio(e) order by e.during), '[]')
    from public.own_events e
    where e.provider_id = p.id and e.day between p_from and least(p_to, p_from + 366)
      and (p_service is null or e.service_id = p_service
           or e.resource_id in (select private.recursos_de(p.id, p_service))));
end;
$$;

-- ============================================================ Guardar
-- Crea (p_event vacío) o cambia un evento. `p_data`: titulo, cliente, dia, servicio y, del horario,
-- `turno`, o `inicio` y `fin` (HH:MM), o nada = día completo. Opcionales: telefono, lugar, invitados,
-- precio, notas.
create function public.save_own_event(p_provider uuid, p_event uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.providers;
  e public.own_events;
  antes public.own_events;
  hoy date;
  d record;
  horas tstzrange;
  recurso uuid;
  listo boolean := false;
begin
  if jsonb_typeof(p_data) is distinct from 'object' then
    perform private.error_reserva('ORINV', 'Faltan los datos del evento');
  end if;
  begin
    select nullif(btrim(x.titulo), '') as titulo, nullif(btrim(x.cliente), '') as cliente,
      nullif(btrim(x.telefono), '') as telefono, nullif(btrim(x.lugar), '') as lugar,
      nullif(btrim(x.notas), '') as notas, x.dia, x.servicio, x.turno, x.inicio, x.fin,
      x.invitados, x.precio
    into d
    from jsonb_to_record(p_data) as x(titulo text, cliente text, telefono text, lugar text, notas text,
      dia date, servicio uuid, turno uuid, inicio time, fin time, invitados int, precio numeric);
  exception when data_exception then
    perform private.error_reserva('ORINV', 'Revisa la fecha, las horas y los números');
  end;
  p := private.negocio_para_bloquear(p_provider, d.turno, d.servicio);
  hoy := (now() at time zone p.time_zone)::date;
  if p_event is not null then
    select * into antes from public.own_events where id = p_event and provider_id = p.id for update;
    if antes.id is null then
      perform private.error_reserva('ORNFD', 'Ese evento ya no existe');
    end if;
  end if;

  if d.titulo is null or char_length(d.titulo) > 80 then
    perform private.error_reserva('ORINV', 'Escribe qué evento es (hasta 80 letras)');
  end if;
  if d.cliente is null or char_length(d.cliente) > 80 then
    perform private.error_reserva('ORINV', 'Escribe el nombre del cliente (hasta 80 letras)');
  end if;
  if d.telefono is not null and (d.telefono !~ '^\+?[0-9 ()-]{8,19}$'
     or char_length(regexp_replace(d.telefono, '\D', '', 'g')) not between 8 and 15) then
    perform private.error_reserva('ORINV', 'Revisa el teléfono: usa solo números');
  end if;
  if char_length(d.lugar) > 160 then
    perform private.error_reserva('ORINV', 'El lugar puede tener hasta 160 letras');
  end if;
  if char_length(d.notas) > 1000 then
    perform private.error_reserva('ORINV', 'Las notas pueden tener hasta 1,000 letras');
  end if;
  if d.invitados not between 1 and 100000 then
    perform private.error_reserva('ORINV', 'Revisa el número de invitados');
  end if;
  if d.precio < 0 or d.precio > 99999999 then
    perform private.error_reserva('ORINV', 'Revisa el precio');
  end if;
  if d.dia is null then
    perform private.error_reserva('ORINV', 'Elige la fecha');
  end if;
  if (d.inicio is null) <> (d.fin is null) or (d.turno is not null and d.inicio is not null) then
    perform private.error_reserva('ORINV', 'Pon la hora en que empieza y en que termina');
  end if;
  if d.inicio = d.fin then
    perform private.error_reserva('ORINV', 'La hora de inicio y la de fin no pueden ser iguales');
  end if;

  if d.servicio is null then
    select (array_agg(s.id))[1] into d.servicio from public.services s
    where s.provider_id = p.id and s.active having count(*) = 1;
    d.servicio := coalesce(d.servicio, antes.service_id);
    if d.servicio is null then
      perform private.error_reserva('ORINV', 'Elige para cuál de tus servicios es');
    end if;
  end if;

  horas := case
    when d.turno is not null then private.rango_turno(d.turno, d.dia)
    when d.inicio is not null then tstzrange((d.dia + d.inicio) at time zone p.time_zone,
      (d.dia + (d.fin <= d.inicio)::int + d.fin) at time zone p.time_zone)
    -- Día completo: del primer horario al último.
    else coalesce(
      (select range_merge(range_agg(private.rango_turno(sh.id, d.dia)))
       from public.shifts sh where sh.provider_id = p.id),
      tstzrange(d.dia::timestamp at time zone p.time_zone, (d.dia + 1)::timestamp at time zone p.time_zone))
  end;

  -- Si no cambió de fecha, horario ni servicio, conserva su lugar (también si ya pasó).
  if antes.id is not null and antes.service_id is not distinct from d.servicio and antes.day = d.dia
     and antes.shift_id is not distinct from d.turno
     and antes.all_day = (d.turno is null and d.inicio is null)
     and (d.inicio is null or antes.during = horas) then
    update public.own_events set title = d.titulo, client_name = d.cliente, client_phone = d.telefono,
      place = d.lugar, guest_count = d.invitados, price = d.precio, notes = d.notas
    where id = antes.id returning * into e;
    return private.json_evento_propio(e);
  end if;

  if d.dia < hoy then
    perform private.error_reserva('ORINV', 'Esa fecha ya pasó');
  end if;
  if d.dia > hoy + 1830 then
    perform private.error_reserva('ORINV', 'Puedes anotar eventos hasta 5 años adelante');
  end if;
  if not exists (select 1 from private.recursos_de(p.id, d.servicio)) then
    perform private.error_reserva('ORINV', 'Primero publica un servicio');
  end if;
  perform private.expirar_reservas();

  e := antes;
  e.id := coalesce(antes.id, gen_random_uuid());
  if antes.id is not null then
    delete from public.resource_slots where own_event_id = antes.id;
  end if;
  -- El primer espacio sin reserva ni otro evento; de preferencia el que ya tenía o uno sin bloqueos.
  for recurso in
    select r.id from public.resources r
    where r.id in (select private.recursos_de(p.id, d.servicio))
    order by r.id is not distinct from antes.resource_id desc,
      exists (select 1 from public.resource_slots rs where rs.resource_id = r.id and rs.during && horas)
        or exists (select 1 from public.availability a where a.resource_id = r.id
                   and a.from_date = d.dia and a.to_date = d.dia),
      r.created_at, r.id
  loop
    continue when exists (
      select 1 from public.resource_slots rs where rs.resource_id = recurso and rs.during && horas
        and rs.kind in ('reserva', 'apartado_temporal'));
    begin
      insert into public.own_events as o (id, provider_id, service_id, resource_id, day, during, shift_id,
        all_day, title, client_name, client_phone, place, guest_count, price, notes)
      values (e.id, p.id, d.servicio, recurso, d.dia, horas, d.turno,
        d.turno is null and d.inicio is null, d.titulo, d.cliente, d.telefono, d.lugar, d.invitados,
        d.precio, d.notas)
      on conflict (id) do update set service_id = excluded.service_id, resource_id = excluded.resource_id,
        day = excluded.day, during = excluded.during, shift_id = excluded.shift_id,
        all_day = excluded.all_day, title = excluded.title, client_name = excluded.client_name,
        client_phone = excluded.client_phone, place = excluded.place, guest_count = excluded.guest_count,
        price = excluded.price, notes = excluded.notes;
      perform private.ocupar_evento(e.id);
      listo := true;
      exit;
    exception when exclusion_violation then
      null; -- Se ocupó en este instante o tiene otro evento: se prueba el siguiente espacio.
    end;
  end loop;
  if not listo then
    perform private.error_reserva('ORTKN', 'Ese horario ya está ocupado con una reserva u otro evento');
  end if;
  select * into e from public.own_events where id = e.id;
  return private.json_evento_propio(e);
end;
$$;

-- ============================================================ Eliminar
create function public.delete_own_event(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.own_events e using public.providers p
  where e.id = p_event and p.id = e.provider_id and p.owner_id = auth.uid();
  if not found then
    perform private.error_reserva('ORNFD', 'Ese evento ya no existe');
  end if;
end;
$$;

revoke execute on function private.ocupar_evento(uuid), private.eventos_tras_bloqueo(),
  private.json_evento_propio(public.own_events) from public, anon, authenticated;
revoke execute on function public.list_own_events(uuid, date, date, uuid) from public, anon;
revoke execute on function public.save_own_event(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.delete_own_event(uuid) from public, anon;
grant execute on function public.list_own_events(uuid, date, date, uuid) to authenticated;
grant execute on function public.save_own_event(uuid, uuid, jsonb) to authenticated;
grant execute on function public.delete_own_event(uuid) to authenticated;
