-- Bloque B2 · RF-064, RF-067 · El calendario de quien vende por hora.
--
-- El calendario del proveedor acomoda todo en turnos. Quien vende por hora necesita ver sus horas:
-- qué tiene, cuánto deja entre un evento y otro, y a qué horas todavía le pueden apartar.

-- Una reserva por hora que no toca ningún turno (de 15:00 a 18:00, entre la mañana y la noche) no
-- salía en el calendario: ahora salen todas las que empiezan en esas fechas.
do $$
declare
  codigo text := pg_get_functiondef('public.calendario_proveedor(uuid,date,date,uuid)'::regprocedure);
  antes text := 'where b.id in (select u from por_recurso x, unnest(x.reservas) u)),';
begin
  if position(antes in codigo) = 0 then
    raise exception 'calendario_proveedor cambió: revisa esta migración';
  end if;
  execute replace(codigo, antes, 'where b.id in (select u from por_recurso x, unnest(x.reservas) u)
        or b.id in (select rs.booking_id from public.resource_slots rs
          where rs.resource_id in (select r.id from recursos r) and rs.booking_id is not null
            and lower(rs.during) >= p_from::timestamp at time zone p.time_zone
            and lower(rs.during) < (hasta + 1)::timestamp at time zone p.time_zone
            and not (rs.kind = ''apartado_temporal'' and rs.expires_at <= now()))),');
end;
$$;

-- Al cliente se le ofrecían horas bloqueadas o con un evento propio (al apartar, la base sí las
-- rechazaba): sin reserva que omitir, `booking_id is distinct from null` descarta justo lo que no es
-- reserva. Por lo mismo, los eventos propios no contaban para el máximo del día.
do $$
declare
  f regprocedure;
  codigo text;
  antes text := 'rs.booking_id is distinct from p_reserva';
begin
  foreach f in array array['private.hora_libre(uuid,date,time,uuid)', 'private.dia_lleno(uuid,date,uuid)',
                           'private.renta_libre(uuid,date,int,uuid,uuid)']::regprocedure[] loop
    codigo := pg_get_functiondef(f);
    if position(antes in codigo) = 0 then
      raise exception '% cambió: revisa esta migración', f;
    end if;
    execute replace(codigo, antes, '(rs.booking_id = p_reserva) is not true');
  end loop;
end;
$$;

-- Lo que falta para dibujar los días por horas. Vacío (null) si en esas fechas nada se vende así.
-- `quedan`: ese día todavía cabe algo, sin contar la hora que es. `ventanas`: a qué horas puede
-- empezar un evento de aquí en adelante. `turnos`: los libres de sus servicios que no van por hora.
create function public.agenda_por_horas(p_provider uuid, p_from date, p_to date, p_service uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers;
  hasta date := least(p_to, p_from + 61);
  salida jsonb;
begin
  p := private.negocio_para_bloquear(p_provider, null, p_service);
  with servicios as (
    select s.id, s.name, s.duration_min, s.hourly_start_from, s.hourly_start_until,
      s.hourly_buffer_min, s.hourly_max_per_day, s.hourly_step_min, s.created_at
    from public.services s
    where s.provider_id = p.id and s.active and (p_service is null or s.id = p_service)
  ),
  dias as (
    select d.day::date as dia from generate_series(p_from, hasta, interval '1 day') d(day)
  ),
  por_dia as materialized (
    select s.*, d.dia, private.por_horas(s.id, d.dia) as horas from servicios s cross join dias d
  ),
  recursos as (
    select sr.service_id, r.id from public.service_resources sr
    join public.resources r on r.id = sr.resource_id and r.active
    where sr.service_id in (select s.id from servicios s)
  ),
  -- De cada espacio y día: lo ocupado y lo cerrado. Una sola vez, no por cada hora.
  estado as materialized (
    select r.id, d.dia, o.ocupado, c.todo, c.partes
    from (select distinct x.id from recursos x) r cross join dias d
    cross join lateral (
      select coalesce(range_agg(rs.during), '{}'::tstzmultirange) as ocupado
      from public.resource_slots rs
      where rs.resource_id = r.id
        and rs.during && tstzrange(d.dia::timestamp at time zone p.time_zone,
                                   (d.dia + 3)::timestamp at time zone p.time_zone)
        and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())) o
    cross join lateral (
      select coalesce(bool_or(a.shift_id is null), false) as todo,
        coalesce(range_agg(private.rango_turno(a.shift_id, d.dia)) filter (where a.shift_id is not null),
                 '{}'::tstzmultirange) as partes
      from public.availability a
      where a.resource_id = r.id
        and (a.weekday is null or a.weekday = extract(dow from d.dia))
        and (a.from_date is null or d.dia >= a.from_date)
        and (a.to_date is null or d.dia <= a.to_date)) c
  ),
  inicios as materialized (
    select s.id, i.hora from servicios s cross join lateral private.inicios(s.id) i(hora)
  ),
  libres as materialized (
    select x.id, x.dia, i.hora, t.ini, x.hourly_step_min
    from por_dia x
    join inicios i on i.id = x.id
    cross join lateral (select (x.dia + i.hora) at time zone p.time_zone as ini) t
    where x.horas and not private.dia_lleno(x.id, x.dia) and exists (
      select 1 from recursos r join estado e on e.id = r.id and e.dia = x.dia
      where r.service_id = x.id and not e.todo
        and not e.partes && tstzrange(t.ini, t.ini + make_interval(mins => x.duration_min))
        and not e.ocupado && tstzrange(t.ini,
          t.ini + make_interval(mins => x.duration_min + x.hourly_buffer_min)))
  ),
  turnos as (
    select distinct x.dia, sh.id
    from por_dia x
    join public.shifts sh on sh.provider_id = p.id
    cross join lateral private.rango_turno(sh.id, x.dia) h
    where not x.horas and exists (
      select 1 from recursos r join estado e on e.id = r.id and e.dia = x.dia
      where r.service_id = x.id and not e.todo and not e.ocupado && h
        and not exists (
          select 1 from public.availability a
          where a.resource_id = r.id and a.shift_id = sh.id
            and (a.weekday is null or a.weekday = extract(dow from x.dia))
            and (a.from_date is null or x.dia >= a.from_date)
            and (a.to_date is null or x.dia <= a.to_date)))
  ),
  -- Horas de inicio seguidas, en un solo tramo.
  ventanas as (
    select g.id, g.dia, min(g.hora) as desde, max(g.hora) as hasta
    from (select l.*, l.hora - make_interval(mins => l.hourly_step_min
            * (row_number() over (partition by l.id, l.dia order by l.hora))::int) as grupo
          from libres l where l.ini > now()) g
    group by g.id, g.dia, g.grupo
  )
  select jsonb_build_object(
    'servicios', (select jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.name,
        'desde', to_char(s.hourly_start_from, 'HH24:MI'), 'hasta', to_char(s.hourly_start_until, 'HH24:MI'),
        'minutos', s.duration_min, 'entre', s.hourly_buffer_min, 'maximo', s.hourly_max_per_day,
        'espacios', (select count(*) from recursos r where r.service_id = s.id))
        order by s.created_at, s.name)
      from servicios s where exists (select 1 from por_dia x where x.id = s.id and x.horas)),
    'dias', (select jsonb_agg(jsonb_build_object('dia', d.dia,
        'quedan', exists (select 1 from libres l where l.dia = d.dia)
               or exists (select 1 from turnos t where t.dia = d.dia),
        'turnos', (select coalesce(jsonb_agg(t.id), '[]') from turnos t where t.dia = d.dia),
        'ventanas', (select coalesce(jsonb_agg(jsonb_build_object('servicio', v.id,
            'desde', to_char(v.desde, 'HH24:MI'), 'hasta', to_char(v.hasta, 'HH24:MI'))
            order by v.desde, v.id), '[]') from ventanas v where v.dia = d.dia)) order by d.dia)
      from dias d),
    -- Minutos que cada reserva deja apartados al terminar.
    'entre', (select coalesce(jsonb_object_agg(x.id, x.minutos), '{}')
      from (select b.id, max(extract(epoch from upper(rs.during) - upper(b.during)) / 60)::int as minutos
        from public.bookings b join public.resource_slots rs on rs.booking_id = b.id
        where b.provider_id = p.id and upper(rs.during) > upper(b.during)
          and rs.during && tstzrange(p_from::timestamp at time zone p.time_zone,
                                     (hasta + 1)::timestamp at time zone p.time_zone)
        group by b.id) x)
  ) into salida;
  return case when jsonb_typeof(salida -> 'servicios') = 'array' then salida end;
end;
$$;

revoke execute on function public.agenda_por_horas(uuid, date, date, uuid) from public, anon;
grant execute on function public.agenda_por_horas(uuid, date, date, uuid) to authenticated;
