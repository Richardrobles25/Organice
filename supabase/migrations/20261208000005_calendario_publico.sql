-- RF-021 · Calendario público de un servicio: qué turnos están libres cada día.
-- Usa las mismas reglas que la búsqueda (private.free_offers): basta un recurso del servicio libre.

create function public.service_calendar(p_service uuid, p_from date, p_to date)
returns table (
  day date, shift_id uuid, shift_name text, start_time time, end_time time,
  state text  -- 'libre', 'ocupado', 'cerrado' (el proveedor no atiende) o 'pasado'
)
language sql stable security definer set search_path = '' as $$
  with negocio as (
    select p.id, p.time_zone
    from public.services s
    join public.providers p on p.id = s.provider_id
    where s.id = p_service and s.active and p.status = 'aprobado'
  ),
  turnos as (
    select d.day::date as day, sh.id as shift_id, sh.name, sh.start_time, sh.end_time,
      tstzrange(
        (d.day::date + sh.start_time) at time zone n.time_zone,
        (d.day::date + (sh.end_time <= sh.start_time)::int + sh.end_time) at time zone n.time_zone
      ) as during
    from negocio n
    join public.shifts sh on sh.provider_id = n.id
    -- Como máximo dos meses por consulta.
    cross join generate_series(p_from, least(p_to, p_from + 61), interval '1 day') as d(day)
  )
  select t.day, t.shift_id, t.name, t.start_time, t.end_time,
    case
      when lower(t.during) <= now() then 'pasado'
      when bool_or(not o.ocupado and not o.cerrado) then 'libre'
      when bool_or(o.ocupado) then 'ocupado'
      else 'cerrado'
    end
  from turnos t
  left join lateral (
    select
      exists (
        select 1 from public.resource_slots rs
        where rs.resource_id = r.id and rs.during && t.during
          and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())
      ) as ocupado,
      exists (
        select 1 from public.availability a
        where a.resource_id = r.id
          and (a.weekday is null or a.weekday = extract(dow from t.day))
          and (a.shift_id is null or a.shift_id = t.shift_id)
          and (a.from_date is null or t.day >= a.from_date)
          and (a.to_date is null or t.day <= a.to_date)
      ) as cerrado
    from public.service_resources sr
    join public.resources r on r.id = sr.resource_id and r.active
    where sr.service_id = p_service
  ) o on true
  group by t.day, t.shift_id, t.name, t.start_time, t.end_time, t.during
  order by t.day, t.start_time
$$;
revoke execute on function public.service_calendar(uuid, date, date) from public;
grant execute on function public.service_calendar(uuid, date, date) to anon, authenticated;
