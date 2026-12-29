-- Bloque B2 · RF-066 · El calendario que el proveedor ya usa (Google, iPhone, Outlook), por iCal.
--
-- De ida: un enlace secreto con sus reservas, eventos, visitas y citas, para verlos en su calendario.
-- De vuelta: el enlace del suyo; lo que ya tiene ocupado cierra esas horas aquí (`kind = 'externo'`).
-- De su calendario solo se guardan horas y días ocupados, nunca los títulos ni los invitados. Una
-- reserva siempre gana: si coinciden, se conserva y se le avisa.
--
-- La función de servidor `calendario-externo` descarga y lee los calendarios; aquí se guardan.

create table public.calendar_feeds (
  provider_id uuid primary key references public.providers on delete cascade,
  token text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  last_read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.calendar_feeds is
  'El enlace para ver la agenda de ORGANICE en otro calendario. Quien lo tenga la puede leer: se cambia cuando el proveedor quiera.';

create table public.external_calendars (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers on delete cascade,
  service_id uuid references public.services on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  url text not null check (char_length(url) <= 2000),
  close_free_days boolean not null default true,
  last_attempt_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  failures int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, url)
);
comment on table public.external_calendars is
  'Calendarios de fuera que cierran horas aquí. La dirección es privada: no se devuelve ni a su dueño.';
comment on column public.external_calendars.service_id is 'Qué servicio cierra; vacío = todo el negocio.';
comment on column public.external_calendars.close_free_days is
  'Google marca los eventos de todo el día como "Disponible": si también cierran la fecha.';

create table public.external_busy (
  id bigint generated always as identity primary key,
  calendar_id uuid not null references public.external_calendars on delete cascade,
  during tstzrange,
  day date,
  free boolean not null default false,
  check ((during is null) <> (day is null))
);
comment on table public.external_busy is
  'Lo ocupado en un calendario de fuera: unas horas (during) o un día completo (day). Sin títulos.';
create index external_busy_calendar_idx on public.external_busy (calendar_id);

alter table public.calendar_feeds enable row level security;
alter table public.external_calendars enable row level security;
alter table public.external_busy enable row level security;
revoke all on public.calendar_feeds, public.external_calendars, public.external_busy
  from anon, authenticated;
create trigger calendar_feeds_updated_at before update on public.calendar_feeds
  for each row execute function public.set_updated_at();
create trigger external_calendars_updated_at before update on public.external_calendars
  for each row execute function public.set_updated_at();

alter table public.resource_slots
  add column external_id uuid references public.external_calendars on delete cascade;
create index resource_slots_external_idx on public.resource_slots (external_id)
  where external_id is not null;

-- ============================================================ Ocupar las horas
-- Lo que los calendarios de fuera le ocupan a un recurso alrededor de unas horas.
create function private.horas_externas(p_recurso uuid, p_durante tstzrange)
returns table (calendario uuid, horas tstzmultirange)
language sql stable security definer set search_path = '' as $$
  select c.id, range_agg(x.h)
  from public.resources r
  join public.providers p on p.id = r.provider_id
  join public.external_calendars c on c.provider_id = p.id
    and (c.service_id is null or exists (
      select 1 from public.service_resources sr
      where sr.resource_id = r.id and sr.service_id = c.service_id))
  join public.external_busy b on b.calendar_id = c.id and (not b.free or c.close_free_days)
    and (b.during && p_durante or b.day between
      (lower(p_durante) at time zone p.time_zone)::date - 1
      and coalesce((upper(p_durante) at time zone p.time_zone)::date, 'infinity'))
  cross join lateral (
    select b.during as h where b.during is not null
    union all
    -- Un día completo: sus horarios de ese día y desde las 6:00. No desde las 0:00, para no cerrar
    -- la fiesta de la noche anterior que termina de madrugada.
    select private.rango_turno(sh.id, b.day) from public.shifts sh
    where b.day is not null and sh.provider_id = p.id
    union all
    select tstzrange((b.day + time '06:00') at time zone p.time_zone,
                     (b.day + 1)::timestamp at time zone p.time_zone)
    where b.day is not null) x
  where r.id = p_recurso and x.h && p_durante
  group by c.id
$$;

-- Ocupa, de esas horas, solo las que nada más ocupa ya.
create function private.ocupar_recurso_externo(p_recurso uuid, p_durante tstzrange) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  for c in select * from private.horas_externas(p_recurso, p_durante) loop
    insert into public.resource_slots (resource_id, during, kind, external_id)
    select p_recurso, h, 'externo', c.calendario
    from unnest(c.horas * tstzmultirange(p_durante) - coalesce(
      (select range_agg(rs.during) from public.resource_slots rs
       where rs.resource_id = p_recurso and rs.during && p_durante), '{}'::tstzmultirange)) h;
  end loop;
end;
$$;

-- Vuelve a poner lo de todos los calendarios del negocio.
create function private.ocupar_externos(p_provider uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  recurso uuid;
  evento uuid;
begin
  -- Dos actualizaciones a la vez del mismo negocio van una tras otra.
  perform pg_advisory_xact_lock(hashtextextended('externos:' || p_provider, 0));
  delete from public.resource_slots rs using public.resources r
  where r.id = rs.resource_id and r.provider_id = p_provider and rs.kind = 'externo'
    and rs.external_id is not null;
  -- Un evento propio pudo quedar debajo de las horas de fuera: recupera primero las suyas.
  for evento in
    select e.id from public.own_events e
    where e.provider_id = p_provider and upper(e.during) > now()
      and exists (select 1 from public.external_calendars c where c.provider_id = p_provider)
  loop
    begin
      perform private.ocupar_evento(evento);
    exception when exclusion_violation then null;
    end;
  end loop;
  for recurso in select private.recursos_de(p_provider, null) loop
    -- Si alguien aparta en este mismo instante, gana la reserva y se calcula otra vez.
    for intento in 1..3 loop
      begin
        perform private.ocupar_recurso_externo(recurso, tstzrange(now(), null));
        exit;
      exception when exclusion_violation then null;
      end;
    end loop;
  end loop;
end;
$$;

-- Al liberarse algo (una reserva cancelada, un bloqueo quitado), si esas horas también están
-- ocupadas en su otro calendario, siguen cerradas. Va al final de la operación: cambiar una reserva
-- o un evento borra y vuelve a poner sus horas.
create function private.externos_tras_liberar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if upper(old.during) > now() and exists (
    select 1 from public.resources r join public.external_calendars c on c.provider_id = r.provider_id
    where r.id = old.resource_id) then
    begin
      perform private.ocupar_recurso_externo(old.resource_id, old.during);
    exception when exclusion_violation then null; -- La siguiente actualización lo corrige.
    end;
  end if;
  return null;
end;
$$;
create constraint trigger resource_slots_externos after delete on public.resource_slots
  deferrable initially deferred for each row when (old.kind <> 'externo')
  execute function private.externos_tras_liberar();

-- Un servicio o espacio nuevo también queda cerrado a esas horas.
create function private.externos_en_recurso_nuevo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.ocupar_recurso_externo(new.resource_id, tstzrange(now(), null));
  return null;
exception when exclusion_violation then
  return null;
end;
$$;
create trigger service_resources_externos after insert on public.service_resources
  for each row execute function private.externos_en_recurso_nuevo();

-- ============================================================ De ida: el enlace
-- El de su negocio; se crea la primera vez. Con p_nuevo, el anterior deja de servir.
create function public.enlace_calendario(p_provider uuid, p_nuevo boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.providers;
  f public.calendar_feeds;
begin
  p := private.negocio_para_bloquear(p_provider, null, null);
  if p_nuevo then
    delete from public.calendar_feeds where provider_id = p.id;
  end if;
  insert into public.calendar_feeds (provider_id) values (p.id) on conflict do nothing;
  select * into f from public.calendar_feeds where provider_id = p.id;
  return jsonb_build_object('clave', f.token, 'leido', f.last_read_at);
end;
$$;

-- Lo que sale en ese enlace. Solo la llama la función de servidor. Quien reservó va como
-- "Ana G.", sin contacto; en lo que anotó el proveedor, el nombre que él escribió, sin teléfono.
create function public.agenda_del_enlace(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.providers;
begin
  update public.calendar_feeds set last_read_at = now() where token = p_token;
  select x.* into p from public.providers x
  join public.calendar_feeds f on f.provider_id = x.id where f.token = p_token;
  if p.id is null then
    return null;
  end if;
  return jsonb_build_object('negocio', p.name, 'eventos', (
    select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'tipo', e.tipo, 'titulo', e.titulo,
      'cliente', e.cliente, 'detalle', e.detalle, 'inicio', lower(e.during), 'fin', upper(e.during),
      'porConfirmar', e.por_confirmar, 'cambio', e.updated_at) order by e.during), '[]')
    from (
      select b.id, 'reserva' as tipo, coalesce(ev.type, ev.name) as titulo,
        private.nombre_corto(b.user_id) as cliente,
        concat_ws(' · ', s.name, b.guest_count || ' invitados', 'Folio ' || b.folio) as detalle,
        b.during, b.status in ('esperando_pago', 'confirmada') and b.deposit_paid_at is null
          as por_confirmar, b.updated_at
      from public.bookings b
      left join public.services s on s.id = b.service_id
      left join public.events ev on ev.id = b.event_id
      where b.provider_id = p.id
        and b.status in ('esperando_pago', 'confirmada', 'anticipo_pagado', 'pagada', 'completada')
      union all
      select o.id, 'evento', o.title, o.client_name, s.name, o.during, false, o.updated_at
      from public.own_events o left join public.services s on s.id = o.service_id
      where o.provider_id = p.id
      union all
      select v.id, 'visita', null, private.nombre_corto(v.user_id),
        concat_ws(' · ', s.name, v.people || case when v.people = 1 then ' persona' else ' personas' end),
        tstzrange(v.scheduled_at, v.ends_at), false, v.updated_at
      from public.visits v left join public.services s on s.id = v.service_id
      where v.provider_id = p.id and v.status = 'confirmada'
      union all
      select a.id, 'cita', a.title, a.client_name, null,
        tstzrange((a.day + a.start_time) at time zone p.time_zone,
          (a.day + coalesce(a.end_time, a.start_time + interval '1 hour')
           + case when coalesce(a.end_time, (a.start_time + interval '1 hour')::time) <= a.start_time
               then interval '1 day' else interval '0' end) at time zone p.time_zone),
        false, a.updated_at
      from public.agenda_items a
      where a.provider_id = p.id and a.kind = 'cita' and a.start_time is not null
    ) e
    where upper(e.during) > now() - interval '90 days'));
end;
$$;

-- ============================================================ De vuelta: sus calendarios
create function public.mis_calendarios_externos(p_provider uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers;
begin
  p := private.negocio_para_bloquear(p_provider, null, null);
  return jsonb_build_object(
    'calendarios', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.name,
        'sitio', substring(c.url from '^https?://([^/?#]+)'), 'servicioId', c.service_id,
        'diasLibres', c.close_free_days, 'actualizado', c.last_sync_at, 'error', c.last_error,
        'ocupados', (select count(*) from public.external_busy b
          where b.calendar_id = c.id and (not b.free or c.close_free_days)))
        order by c.created_at), '[]')
      from public.external_calendars c where c.provider_id = p.id),
    -- Reservas de aquí a la misma hora que algo de allá: hay que revisarlas.
    'choques', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'folio', x.folio, 'dia', x.dia)
        order by x.dia, x.folio), '[]')
      from (select distinct b.id, b.folio, (lower(b.during) at time zone p.time_zone)::date as dia
        from public.bookings b
        join public.resource_slots rs on rs.booking_id = b.id and rs.kind = 'reserva'
        cross join lateral private.horas_externas(rs.resource_id, rs.during) h
        where b.provider_id = p.id and upper(rs.during) > now() and h.horas && rs.during) x));
end;
$$;

-- Lo ocupado en sus otros calendarios, día por día, para pintarlo en el de ORGANICE.
create function public.ocupado_externo(p_provider uuid, p_from date, p_to date, p_service uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers;
begin
  p := private.negocio_para_bloquear(p_provider, null, p_service);
  return (
    with x as (
      select c.name, b.id, d.day::date as dia, b.day is not null as completo, b.during,
        lower(b.during) at time zone p.time_zone as ini, upper(b.during) at time zone p.time_zone as fin
      from public.external_calendars c
      join public.external_busy b on b.calendar_id = c.id and (not b.free or c.close_free_days)
      cross join generate_series(p_from, least(p_to, p_from + 61), interval '1 day') d(day)
      where c.provider_id = p.id
        and (p_service is null or c.service_id is null or c.service_id = p_service)
        and (b.day = d.day::date
          -- El día en que empieza y los que siguen; no el que solo toca de madrugada.
          or (lower(b.during) at time zone p.time_zone)::date = d.day::date
          or b.during && tstzrange((d.day::date + time '06:00') at time zone p.time_zone,
                                   (d.day::date + 1)::timestamp at time zone p.time_zone))
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id || '-' || x.dia, 'dia', x.dia,
      'calendario', x.name,
      'completo', x.completo or (x.ini <= x.dia and x.fin >= x.dia + 1),
      'inicio', case when x.ini < x.dia then '00:00' else to_char(x.ini, 'HH24:MI') end,
      'fin', case when x.fin > x.dia + 1 + time '06:00' then '24:00' else to_char(x.fin, 'HH24:MI') end,
      'turnos', (select coalesce(jsonb_agg(sh.id), '[]') from public.shifts sh
        where sh.provider_id = p.id
          and (x.completo or private.rango_turno(sh.id, x.dia) && x.during)))
      order by x.dia, not x.completo, x.ini, x.id), '[]')
    from x);
end;
$$;

create function public.crear_calendario_externo(p_provider uuid, p_url text, p_nombre text,
  p_servicio uuid default null, p_dias_libres boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p public.providers;
  nuevo uuid;
begin
  p := private.negocio_para_bloquear(p_provider, null, p_servicio);
  if p_url is null or p_url !~ '^https?://[^/?#@]+\.[^/?#@]+' or char_length(p_url) > 2000 then
    perform private.error_reserva('ORINV', 'Ese enlace no parece de un calendario');
  end if;
  if coalesce(btrim(p_nombre), '') = '' or char_length(btrim(p_nombre)) > 40 then
    perform private.error_reserva('ORINV', 'Ponle un nombre de hasta 40 letras');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('externos:' || p.id, 0));
  if exists (select 1 from public.external_calendars where provider_id = p.id and url = p_url) then
    perform private.error_reserva('ORINV', 'Ese calendario ya está conectado');
  end if;
  if (select count(*) from public.external_calendars where provider_id = p.id) >= 5 then
    perform private.error_reserva('ORINV', 'Puedes conectar hasta 5 calendarios');
  end if;
  insert into public.external_calendars (provider_id, service_id, name, url, close_free_days)
  values (p.id, p_servicio, btrim(p_nombre), p_url, coalesce(p_dias_libres, true))
  returning id into nuevo;
  return nuevo;
end;
$$;

create function private.calendario_mio(p_id uuid) returns public.external_calendars
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.external_calendars;
begin
  select x.* into c from public.external_calendars x
  join public.providers p on p.id = x.provider_id
  where x.id = p_id and p.owner_id = auth.uid();
  if c.id is null then
    perform private.error_reserva('ORNFD', 'Ese calendario ya no está conectado');
  end if;
  return c;
end;
$$;

create function public.cambiar_calendario_externo(p_id uuid, p_nombre text, p_servicio uuid,
  p_dias_libres boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.external_calendars;
begin
  c := private.calendario_mio(p_id);
  perform private.negocio_para_bloquear(c.provider_id, null, p_servicio);
  if coalesce(btrim(p_nombre), '') = '' or char_length(btrim(p_nombre)) > 40 then
    perform private.error_reserva('ORINV', 'Ponle un nombre de hasta 40 letras');
  end if;
  update public.external_calendars set name = btrim(p_nombre), service_id = p_servicio,
    close_free_days = coalesce(p_dias_libres, true) where id = c.id;
  perform private.ocupar_externos(c.provider_id);
end;
$$;

create function public.quitar_calendario_externo(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.external_calendars;
begin
  c := private.calendario_mio(p_id);
  delete from public.external_calendars where id = c.id;
  -- Lo que también ocupaba otro calendario o un evento propio sigue ocupado.
  perform private.ocupar_externos(c.provider_id);
  -- Sin calendarios, los eventos propios recuperan lo que estaba debajo.
  perform private.ocupar_evento(e.id) from public.own_events e
  where e.provider_id = c.provider_id and upper(e.during) > now();
end;
$$;

-- ============================================================ Actualizar (función de servidor)
-- Aparta el turno para descargar un calendario: como mucho una vez por minuto.
create function public.tomar_calendario_externo(p_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  update public.external_calendars c set last_attempt_at = now()
  from public.providers p
  where c.id = p_id and p.id = c.provider_id
    and (c.last_attempt_at is null or c.last_attempt_at < now() - interval '1 minute')
  returning jsonb_build_object('direccion', c.url, 'zona', p.time_zone)
$$;

create table private.calendario_ajustes (
  unico boolean primary key default true check (unico),
  servidor text not null
);
comment on table private.calendario_ajustes is
  'Dónde está la función `calendario-externo`; ella misma lo anota, para que la tarea la pueda llamar.';

-- Reemplaza lo ocupado. p_horas: [["inicio","fin"], …]; p_dias: [{"dia","libre"}, …].
create function public.guardar_ocupado_externo(p_id uuid, p_horas jsonb, p_dias jsonb, p_servidor text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  negocio uuid;
begin
  update public.external_calendars set last_attempt_at = now(), last_sync_at = now(),
    last_error = null, failures = 0
  where id = p_id returning provider_id into negocio;
  if negocio is null then
    return;
  end if;
  delete from public.external_busy where calendar_id = p_id;
  insert into public.external_busy (calendar_id, during)
  select p_id, tstzrange((x ->> 0)::timestamptz, (x ->> 1)::timestamptz)
  from jsonb_array_elements(p_horas) x where (x ->> 0)::timestamptz < (x ->> 1)::timestamptz;
  insert into public.external_busy (calendar_id, day, free)
  select p_id, (x ->> 'dia')::date, (x ->> 'libre')::boolean from jsonb_array_elements(p_dias) x;
  perform private.ocupar_externos(negocio);
  insert into private.calendario_ajustes as a (servidor) values (p_servidor)
  on conflict (unico) do update set servidor = excluded.servidor
  where a.servidor is distinct from excluded.servidor;
end;
$$;

-- No se pudo leer: se conserva lo último que se supo y se le dice al proveedor.
create function public.fallo_calendario_externo(p_id uuid, p_motivo text) returns void
language sql security definer set search_path = '' as $$
  update public.external_calendars set last_error = p_motivo, failures = failures + 1 where id = p_id
$$;

-- Cada media hora; si falla, cada vez espera más, hasta 8 horas. Un pedido por calendario: uno
-- malo no detiene a los demás.
create function private.pedir_calendarios() returns int
language plpgsql security definer set search_path = '' as $$
declare
  servidor text;
  c uuid;
  n int := 0;
begin
  select a.servidor into servidor from private.calendario_ajustes a;
  if servidor is null then
    return 0;
  end if;
  for c in
    select x.id from public.external_calendars x
    where x.last_attempt_at is null
      or x.last_attempt_at < now() - interval '28 minutes' * power(2, least(x.failures, 4))
    order by x.last_attempt_at nulls first limit 100
  loop
    perform net.http_post(
      url := servidor || '/functions/v1/calendario-externo',
      body := jsonb_build_object('accion', 'actualizar', 'id', c),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 30000);
    n := n + 1;
  end loop;
  return n;
end;
$$;

create extension if not exists pg_net;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('calendarios-externos', '*/10 * * * *', 'select private.pedir_calendarios()');
  end if;
end;
$$;

-- ============================================================ Permisos
revoke execute on function
  private.horas_externas(uuid, tstzrange), private.ocupar_recurso_externo(uuid, tstzrange),
  private.ocupar_externos(uuid), private.externos_tras_liberar(), private.externos_en_recurso_nuevo(),
  private.calendario_mio(uuid), private.pedir_calendarios()
  from public, anon, authenticated;
revoke execute on function
  public.enlace_calendario(uuid, boolean), public.agenda_del_enlace(text),
  public.mis_calendarios_externos(uuid), public.ocupado_externo(uuid, date, date, uuid),
  public.crear_calendario_externo(uuid, text, text, uuid, boolean),
  public.cambiar_calendario_externo(uuid, text, uuid, boolean), public.quitar_calendario_externo(uuid),
  public.tomar_calendario_externo(uuid), public.guardar_ocupado_externo(uuid, jsonb, jsonb, text),
  public.fallo_calendario_externo(uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.enlace_calendario(uuid, boolean), public.mis_calendarios_externos(uuid),
  public.ocupado_externo(uuid, date, date, uuid),
  public.crear_calendario_externo(uuid, text, text, uuid, boolean),
  public.cambiar_calendario_externo(uuid, text, uuid, boolean), public.quitar_calendario_externo(uuid)
  to authenticated;
grant execute on function
  public.agenda_del_enlace(text), public.tomar_calendario_externo(uuid),
  public.guardar_ocupado_externo(uuid, jsonb, jsonb, text), public.fallo_calendario_externo(uuid, text)
  to service_role;
