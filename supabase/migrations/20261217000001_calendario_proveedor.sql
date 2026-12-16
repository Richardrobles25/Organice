-- Bloque B2 · RF-064 · Calendario del proveedor: ver su agenda, bloquear fechas u horarios, cierres
-- que se repiten y fechas vendidas fuera de ORGANICE.
--
-- Cada fecha bloqueada ocupa sus horas en `resource_slots`, igual que una reserva: la restricción de
-- exclusión impide que una reserva y un bloqueo queden encima, aunque ocurran a la vez. Un día
-- completo además queda cerrado en `availability`, para que siga cerrado si después el proveedor
-- agrega otro horario. Lo que se repite cada semana va solo en `availability`.

create table public.calendar_blocks (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers on delete cascade,
  group_id uuid not null,
  service_id uuid references public.services on delete cascade,
  kind text not null default 'cerrado' check (kind in ('cerrado', 'vendido_fuera')),
  reason text check (char_length(reason) <= 120),
  day date,
  weekday int check (weekday between 0 and 6),
  from_date date,
  to_date date,
  shift_id uuid references public.shifts,
  yearly boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((day is null) <> (weekday is null)),
  check (from_date is null or to_date is null or from_date <= to_date)
);
comment on table public.calendar_blocks is
  'Bloqueos del proveedor: una fila por fecha (day) o por día de la semana (weekday, 0 = domingo). El motivo solo lo ve él: se lee y escribe solo con funciones.';
comment on column public.calendar_blocks.group_id is 'Lo que se bloqueó junto (unas vacaciones) se quita junto.';
comment on column public.calendar_blocks.service_id is 'Solo ese servicio; vacío = todo el negocio.';
comment on column public.calendar_blocks.shift_id is 'Solo ese horario; vacío = el día completo.';
comment on column public.calendar_blocks.yearly is 'Viene de una fecha que se repite cada año (yearly_closures).';
create index calendar_blocks_provider_idx on public.calendar_blocks (provider_id, day);
create index calendar_blocks_group_idx on public.calendar_blocks (group_id);

alter table public.calendar_blocks enable row level security;
revoke all on public.calendar_blocks from anon, authenticated;
create trigger calendar_blocks_updated_at before update on public.calendar_blocks
  for each row execute function public.set_updated_at();

alter table public.resource_slots
  add column block_id uuid references public.calendar_blocks on delete cascade;
alter table public.availability
  add column block_id uuid references public.calendar_blocks on delete cascade;
create index resource_slots_block_idx on public.resource_slots (block_id) where block_id is not null;
create index availability_block_idx on public.availability (block_id) where block_id is not null;

-- ============================================================ Ayudantes
-- El negocio, si es de quien llama; revisa también que el horario y el servicio sean suyos.
create function private.negocio_para_bloquear(p_provider uuid, p_shift uuid, p_service uuid)
returns public.providers language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers;
begin
  select * into p from public.providers where id = p_provider and owner_id = auth.uid();
  if p.id is null then
    perform private.error_reserva('ORFBD', 'Este calendario no es de tu negocio');
  end if;
  if p_shift is not null
     and not exists (select 1 from public.shifts where id = p_shift and provider_id = p.id) then
    perform private.error_reserva('ORINV', 'Ese horario no es de tu negocio');
  end if;
  if p_service is not null
     and not exists (select 1 from public.services where id = p_service and provider_id = p.id) then
    perform private.error_reserva('ORINV', 'Ese servicio no es de tu negocio');
  end if;
  return p;
end;
$$;

-- Recursos que cubre un bloqueo: los de un servicio o todos los del negocio.
create function private.recursos_de(p_provider uuid, p_service uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.resources r
  where r.provider_id = p_provider and r.active
    and exists (select 1 from public.service_resources sr
                where sr.resource_id = r.id and (p_service is null or sr.service_id = p_service))
$$;

-- ============================================================ block_dates
-- Bloquea fechas completas o un solo horario. Las que ya tienen una reserva no se tocan y se
-- devuelven en `conflicts`; las que ya estaban bloqueadas, en `already`.
create function public.block_dates(
  p_provider uuid, p_dates date[], p_shift uuid default null, p_service uuid default null,
  p_kind text default 'cerrado', p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.providers;
  grupo uuid := gen_random_uuid();
  dia date;
  bloqueo uuid;
  recurso uuid;
  horas tstzmultirange;
  nuevas int;
  hubo boolean;
  bloqueadas jsonb := '[]';
  ocupadas jsonb := '[]';
  repetidas jsonb := '[]';
begin
  p := private.negocio_para_bloquear(p_provider, p_shift, p_service);
  if p_dates is null or cardinality(p_dates) = 0 or array_position(p_dates, null) is not null then
    perform private.error_reserva('ORINV', 'Elige al menos una fecha');
  end if;
  if cardinality(p_dates) > 366 then
    perform private.error_reserva('ORINV', 'Puedes bloquear hasta un año a la vez');
  end if;
  if p_kind is null or p_kind not in ('cerrado', 'vendido_fuera') then
    perform private.error_reserva('ORINV', 'Tipo de bloqueo desconocido');
  end if;
  if char_length(btrim(p_reason)) > 120 then
    perform private.error_reserva('ORINV', 'El motivo puede tener hasta 120 letras');
  end if;
  if exists (select 1 from unnest(p_dates) d where d < (now() at time zone p.time_zone)::date) then
    perform private.error_reserva('ORINV', 'No puedes bloquear fechas que ya pasaron');
  end if;
  if not exists (select 1 from public.shifts where provider_id = p.id) then
    perform private.error_reserva('ORINV', 'Primero da de alta tus horarios');
  end if;
  if not exists (select 1 from private.recursos_de(p.id, p_service)) then
    perform private.error_reserva('ORINV', 'Primero publica un servicio');
  end if;
  perform private.expirar_reservas();

  for dia in select distinct d from unnest(p_dates) d order by d loop
    select range_agg(private.rango_turno(sh.id, dia)) into horas
    from public.shifts sh where sh.provider_id = p.id and (p_shift is null or sh.id = p_shift);
    hubo := false;
    begin
      insert into public.calendar_blocks (provider_id, group_id, service_id, kind, reason, day, shift_id)
      values (p.id, grupo, p_service, p_kind, nullif(btrim(p_reason), ''), dia, p_shift)
      returning id into bloqueo;
      for recurso in select * from private.recursos_de(p.id, p_service) loop
        if exists (select 1 from public.resource_slots rs
                   where rs.resource_id = recurso and rs.during && horas
                     and rs.kind in ('reserva', 'apartado_temporal')) then
          raise exclusion_violation;
        end if;
        -- Solo las horas que otro bloqueo no cubre ya.
        insert into public.resource_slots (resource_id, during, kind, block_id)
        select recurso, h, 'bloqueo', bloqueo
        from unnest(horas - coalesce(
          (select range_agg(rs.during) from public.resource_slots rs
           where rs.resource_id = recurso and rs.during && horas), '{}'::tstzmultirange)) h;
        get diagnostics nuevas = row_count;
        hubo := hubo or nuevas > 0;
        if p_shift is null and not exists (
          select 1 from public.availability a
          where a.resource_id = recurso and a.weekday is null and a.shift_id is null
            and a.from_date = dia and a.to_date = dia) then
          insert into public.availability (resource_id, from_date, to_date, block_id)
          values (recurso, dia, dia, bloqueo);
          hubo := true;
        end if;
      end loop;
      if hubo then
        bloqueadas := bloqueadas || jsonb_build_object('blockId', bloqueo, 'date', dia);
      else
        delete from public.calendar_blocks where id = bloqueo;
        repetidas := repetidas || to_jsonb(dia);
      end if;
    exception when exclusion_violation then
      -- Hay una reserva (quizá de este mismo instante): esa fecha queda como estaba.
      ocupadas := ocupadas || to_jsonb(dia);
    end;
  end loop;
  return jsonb_build_object('groupId', grupo, 'blocked', bloqueadas, 'conflicts', ocupadas,
                            'already', repetidas);
end;
$$;

-- ============================================================ Cierres que se repiten
-- "Cerrado los lunes". Las reservas que ya existan en esos días se conservan y se devuelven en
-- `conflicts` para que el proveedor las vea.
create function public.block_weekly(
  p_provider uuid, p_weekdays int[], p_shift uuid default null, p_service uuid default null,
  p_from date default null, p_to date default null, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.providers;
  grupo uuid := gen_random_uuid();
  hoy date;
  desde date;
  d int;
  bloqueo uuid;
  creados int := 0;
begin
  p := private.negocio_para_bloquear(p_provider, p_shift, p_service);
  hoy := (now() at time zone p.time_zone)::date;
  desde := greatest(coalesce(p_from, hoy), hoy);
  if p_weekdays is null or cardinality(p_weekdays) = 0
     or exists (select 1 from unnest(p_weekdays) x where x is null or x not between 0 and 6) then
    perform private.error_reserva('ORINV', 'Elige al menos un día de la semana');
  end if;
  if p_to is not null and p_to < desde then
    perform private.error_reserva('ORINV', 'La fecha final va después de la inicial');
  end if;
  if char_length(btrim(p_reason)) > 120 then
    perform private.error_reserva('ORINV', 'El motivo puede tener hasta 120 letras');
  end if;
  if not exists (select 1 from private.recursos_de(p.id, p_service)) then
    perform private.error_reserva('ORINV', 'Primero publica un servicio');
  end if;

  for d in select distinct x from unnest(p_weekdays) x loop
    continue when exists (
      select 1 from public.calendar_blocks c
      where c.provider_id = p.id and c.weekday = d
        and c.shift_id is not distinct from p_shift and c.service_id is not distinct from p_service
        and c.from_date <= desde and (c.to_date is null or c.to_date >= p_to));
    insert into public.calendar_blocks
      (provider_id, group_id, service_id, reason, weekday, from_date, to_date, shift_id)
    values (p.id, grupo, p_service, nullif(btrim(p_reason), ''), d, desde, p_to, p_shift)
    returning id into bloqueo;
    -- Cerrar un horario cierra también los que se enciman con él ("Día completo").
    insert into public.availability (resource_id, weekday, shift_id, from_date, to_date, block_id)
    select r, d, t.id, desde, p_to, bloqueo
    from private.recursos_de(p.id, p_service) r
    cross join lateral (
      select null::uuid as id where p_shift is null
      union all
      select sh.id from public.shifts sh
      where p_shift is not null and sh.provider_id = p.id
        and private.rango_turno(sh.id, hoy) && private.rango_turno(p_shift, hoy)) t;
    creados := creados + 1;
  end loop;
  return jsonb_build_object('groupId', case when creados > 0 then grupo end, 'conflicts', (
    select coalesce(jsonb_agg(distinct x.dia order by x.dia), '[]')
    from public.bookings b
    cross join lateral (select (lower(b.during) at time zone p.time_zone)::date as dia) x
    where b.provider_id = p.id and (p_service is null or b.service_id = p_service)
      and b.status in ('esperando_pago', 'confirmada', 'anticipo_pagado', 'pagada')
      and extract(dow from x.dia)::int = any (p_weekdays)
      and x.dia >= desde and (p_to is null or x.dia <= p_to)
      and (p_shift is null or b.during && private.rango_turno(p_shift, x.dia))));
end;
$$;

-- ============================================================ unblock_dates
-- Quita un bloqueo o, con p_group, todo lo que se bloqueó junto. Una reserva no se quita aquí.
create function public.unblock_dates(p_block uuid, p_group boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare
  grupo uuid;
  n int;
begin
  select c.group_id into grupo
  from public.calendar_blocks c join public.providers p on p.id = c.provider_id
  where c.id = p_block and p.owner_id = auth.uid();
  if grupo is null then
    perform private.error_reserva('ORNFD', 'Ese bloqueo ya no existe');
  end if;
  delete from public.calendar_blocks
  where id = p_block or (p_group and group_id = grupo);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ============================================================ Agenda del proveedor
-- Cada día y horario con sus reservas y bloqueos. El cliente sale como "Ana G.", sin contacto.
create function public.calendario_proveedor(
  p_provider uuid, p_from date, p_to date, p_service uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers;
  hoy date;
  hasta date := least(p_to, p_from + 61);  -- como máximo dos meses por consulta
  salida jsonb;
begin
  p := private.negocio_para_bloquear(p_provider, null, p_service);
  hoy := (now() at time zone p.time_zone)::date;
  with recursos as (
    select r.id from private.recursos_de(p.id, p_service) r(id)
  ),
  celdas as (
    select d.day::date as dia, sh.id as turno, sh.start_time, sh.end_time,
      private.rango_turno(sh.id, d.day::date) as horario
    from generate_series(p_from, hasta, interval '1 day') d(day)
    join public.shifts sh on sh.provider_id = p.id
  ),
  por_recurso as (
    select c.dia, c.turno, o.reservas, o.bloqueos, o.ocupado, a.cerrado, a.reglas
    from celdas c cross join recursos r
    cross join lateral (
      select array_agg(rs.booking_id) filter (where rs.booking_id is not null) as reservas,
        array_agg(rs.block_id) filter (where rs.block_id is not null) as bloqueos,
        count(*) > 0 as ocupado
      from public.resource_slots rs
      where rs.resource_id = r.id and rs.during && c.horario
        and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())) o
    cross join lateral (
      select array_agg(av.block_id) filter (where av.block_id is not null) as reglas,
        count(*) > 0 as cerrado
      from public.availability av
      where av.resource_id = r.id
        and (av.weekday is null or av.weekday = extract(dow from c.dia))
        and (av.shift_id is null or av.shift_id = c.turno)
        and (av.from_date is null or c.dia >= av.from_date)
        and (av.to_date is null or c.dia <= av.to_date)) a
  ),
  agenda as (
    select c.dia, c.turno, c.start_time, c.end_time, lower(c.horario) <= now() as pasado,
      (select count(*) from por_recurso x where x.dia = c.dia and x.turno = c.turno) as total,
      (select count(*) from por_recurso x where x.dia = c.dia and x.turno = c.turno
         and not x.ocupado and not x.cerrado) as libres,
      (select coalesce(jsonb_agg(distinct u), '[]') from por_recurso x, unnest(x.reservas) u
       where x.dia = c.dia and x.turno = c.turno) as reservas,
      (select coalesce(jsonb_agg(distinct u), '[]') from por_recurso x,
         unnest(coalesce(x.bloqueos, '{}') || coalesce(x.reglas, '{}')) u
       where x.dia = c.dia and x.turno = c.turno) as bloqueos
    from celdas c
  )
  select jsonb_build_object(
    'hoy', hoy,
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object('id', sh.id, 'nombre', sh.name,
        'inicio', to_char(sh.start_time, 'HH24:MI'), 'fin', to_char(sh.end_time, 'HH24:MI'))
        order by sh.start_time, sh.end_time <= sh.start_time, sh.end_time), '[]')
      from public.shifts sh where sh.provider_id = p.id),
    'servicios', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.name)
        order by s.created_at, s.name), '[]')
      from public.services s where s.provider_id = p.id and s.active),
    'dias', (select coalesce(jsonb_agg(jsonb_build_object('dia', x.dia, 'turnos', x.turnos) order by x.dia), '[]')
      from (select dia, jsonb_agg(jsonb_build_object('turno', turno, 'pasado', pasado, 'total', total,
              'libres', libres, 'reservas', reservas, 'bloqueos', bloqueos)
              order by start_time, end_time <= start_time, end_time) as turnos
            from agenda group by dia) x),
    'reservas', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id, 'folio', b.folio, 'status', b.status, 'servicio', s.name,
        'cliente', private.nombre_corto(b.user_id), 'tipoEvento', coalesce(e.type, e.name),
        'dia', (lower(b.during) at time zone p.time_zone)::date, 'turno', sh.name,
        'inicio', to_char(lower(b.during) at time zone p.time_zone, 'HH24:MI'),
        'fin', to_char(upper(b.during) at time zone p.time_zone, 'HH24:MI'),
        'invitados', b.guest_count, 'anticipo', b.deposit_amount,
        'pagado', case b.status when 'pagada' then b.total when 'completada' then b.total
                                when 'anticipo_pagado' then b.deposit_amount else 0 end)
        order by lower(b.during)), '[]')
      from public.bookings b
      join public.services s on s.id = b.service_id
      join public.events e on e.id = b.event_id
      left join public.shifts sh on sh.id = b.shift_id
      where b.id in (select u from por_recurso x, unnest(x.reservas) u)),
    'bloqueos', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.kind,
        'motivo', c.reason, 'turno', c.shift_id, 'servicio', s.name, 'semanal', c.weekday is not null,
        'anual', c.yearly,
        'juntos', (select count(*) from public.calendar_blocks g where g.group_id = c.group_id))), '[]')
      from public.calendar_blocks c left join public.services s on s.id = c.service_id
      where c.id in (select u from por_recurso x,
                       unnest(coalesce(x.bloqueos, '{}') || coalesce(x.reglas, '{}')) u)),
    -- Lo que sigue vigente de hoy en adelante, agrupado como se bloqueó.
    'cierres', (select coalesce(jsonb_agg(to_jsonb(g) - 'orden' order by g.orden, g.desde), '[]')
      from (select (array_agg(c.id))[1] as id, c.kind as tipo, c.reason as motivo, s.name as servicio,
              sh.name as turno, min(coalesce(c.day, c.from_date)) as desde,
              max(coalesce(c.day, c.to_date)) as hasta, count(c.day) as fechas,
              coalesce(array_agg(c.weekday order by (c.weekday + 6) % 7) filter (where c.weekday is not null), '{}') as semana,
              (count(c.day) = 0)::int as orden
            from public.calendar_blocks c
            left join public.services s on s.id = c.service_id
            left join public.shifts sh on sh.id = c.shift_id
            where c.provider_id = p.id and not c.yearly
              and (p_service is null or c.service_id is null or c.service_id = p_service)
            group by c.group_id, c.kind, c.reason, s.name, sh.name
            having bool_or(coalesce(c.day, c.to_date, hoy) >= hoy)) g)
  ) into salida;
  return salida;
end;
$$;

revoke execute on function private.negocio_para_bloquear(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function private.recursos_de(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.block_dates(uuid, date[], uuid, uuid, text, text) from public, anon;
revoke execute on function public.block_weekly(uuid, int[], uuid, uuid, date, date, text) from public, anon;
revoke execute on function public.unblock_dates(uuid, boolean) from public, anon;
revoke execute on function public.calendario_proveedor(uuid, date, date, uuid) from public, anon;
grant execute on function public.block_dates(uuid, date[], uuid, uuid, text, text) to authenticated;
grant execute on function public.block_weekly(uuid, int[], uuid, uuid, date, date, text) to authenticated;
grant execute on function public.unblock_dates(uuid, boolean) to authenticated;
grant execute on function public.calendario_proveedor(uuid, date, date, uuid) to authenticated;
