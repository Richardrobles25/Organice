-- Bloque A1 · RF-013: búsqueda por fecha y número de invitados.
--
-- Solo devuelven datos públicos de proveedores APROBADOS. Leen `resource_slots` (tabla compartida,
-- con columnas ocultas) con permisos del dueño de la función, pero no la modifican ni muestran qué
-- ocupa cada horario: solo si queda algo libre.
--
-- Un proveedor está libre en una fecha si algún servicio activo de la categoría, con cupo para los
-- invitados, tiene un recurso activo con algún turno que:
--   - todavía no empieza (en la zona horaria del proveedor),
--   - no se cruza con un horario ocupado (un apartado temporal vencido no cuenta),
--   - no cae en un bloqueo recurrente (`availability`; weekday 0 = domingo).

create function private.free_offers(p_date date, p_guests int, p_category text)
returns table (provider_id uuid, service_id uuid, capacity_max int)
language sql stable security definer set search_path = '' as $$
  select distinct p.id, s.id, s.capacity_max
  from public.providers p
  join public.services s on s.provider_id = p.id and s.active
  join public.categories c on c.id = s.category_id and c.slug = p_category
  join public.service_resources sr on sr.service_id = s.id
  join public.resources r on r.id = sr.resource_id and r.active and r.provider_id = p.id
  join public.shifts sh on sh.provider_id = p.id
  cross join lateral (
    select tstzrange(
      (p_date + sh.start_time) at time zone p.time_zone,
      -- Si el turno termina a una hora menor o igual a la de inicio, cruza la medianoche.
      (p_date + (sh.end_time <= sh.start_time)::int + sh.end_time) at time zone p.time_zone
    ) as during
  ) t
  where p.status = 'aprobado'
    and (p_guests is null or s.capacity_max is null or s.capacity_max >= p_guests)
    and lower(t.during) > now()
    and not exists (
      select 1 from public.resource_slots rs
      where rs.resource_id = r.id
        and rs.during && t.during
        and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())
    )
    and not exists (
      select 1 from public.availability a
      where a.resource_id = r.id
        and (a.weekday is null or a.weekday = extract(dow from p_date))
        and (a.shift_id is null or a.shift_id = sh.id)
        and (a.from_date is null or p_date >= a.from_date)
        and (a.to_date is null or p_date <= a.to_date)
    )
$$;

revoke execute on function private.free_offers(date, int, text) from public, anon, authenticated;

/** Proveedores libres en la fecha, con su precio más bajo entre los servicios que sí pueden. */
create function public.search_providers(p_date date, p_guests int, p_category text)
returns table (
  provider_id uuid, slug text, name text, colonia text, rating_avg numeric, premium boolean,
  capacity_max int, price_from numeric, price_unit text
)
language sql stable security definer set search_path = '' as $$
  with libres as (
    select * from private.free_offers(p_date, p_guests, p_category)
  )
  select p.id, p.slug, p.name, p.colonia, p.rating_avg, p.premium_badge,
         max(l.capacity_max), precio.amount, precio.unit
  from libres l
  join public.providers p on p.id = l.provider_id
  left join lateral (
    select pr.amount, pr.unit
    from public.prices pr
    join libres l2 on l2.service_id = pr.service_id and l2.provider_id = p.id
    order by pr.amount, pr.unit
    limit 1
  ) precio on true
  group by p.id, precio.amount, precio.unit
  order by p.rating_avg desc nulls last, p.name
$$;

/** Cuántos proveedores quedan libres desde 2 días antes hasta 2 días después (RF-013). */
create function public.search_nearby_dates(p_date date, p_guests int, p_category text)
returns table (day date, free_count int)
language sql stable security definer set search_path = '' as $$
  select d.day,
         (select count(distinct f.provider_id)::int
            from private.free_offers(d.day, p_guests, p_category) f)
  from (select p_date + n as day from generate_series(-2, 2) n) d
  order by d.day
$$;

revoke execute on function public.search_providers(date, int, text) from public;
revoke execute on function public.search_nearby_dates(date, int, text) from public;
grant execute on function public.search_providers(date, int, text) to anon, authenticated;
grant execute on function public.search_nearby_dates(date, int, text) to anon, authenticated;
