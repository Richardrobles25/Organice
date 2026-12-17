-- RF-013, RF-014, RF-015 · La búsqueda enseña SERVICIOS, no negocios: cada servicio publicado sale con
-- su nombre, su foto y su precio (decisión del 16/12/2026). Un negocio con tres salones sale tres veces.
-- `search_providers` y `search_text` se quedan para quien tenga abierta la versión anterior de la app.

create function public.search_services(p_date date, p_guests int, p_category text)
returns table (
  service_id uuid, name text, provider_id uuid, slug text, business text, colonia text,
  rating_avg numeric, premium boolean, capacity_max int, price_from numeric, price_unit text,
  included_items text[], bookings_count int, lat double precision, lng double precision, photo text
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, p.id, p.slug, p.name, p.colonia, p.rating_avg, p.premium_badge,
         s.capacity_max, precio.amount, precio.unit, coalesce(s.included_items, '{}'),
         (select count(*)::int from public.bookings b
           where b.service_id = s.id
             and b.status in ('confirmada', 'anticipo_pagado', 'pagada', 'completada')),
         p.lat, p.lng, private.foto_servicio(s.id)
  from (select distinct f.service_id from private.free_offers(p_date, p_guests, p_category) f) l
  join public.services s on s.id = l.service_id
  join public.providers p on p.id = s.provider_id
  left join lateral (
    select pr.amount, pr.unit from public.prices pr
    where pr.service_id = s.id order by pr.amount, pr.unit limit 1
  ) precio on true
  order by p.rating_avg desc nulls last, s.name, s.id
$$;

/** Cuántos servicios quedan libres desde 2 días antes hasta 2 días después (RF-013). */
create or replace function public.search_nearby_dates(p_date date, p_guests int, p_category text)
returns table (day date, free_count int)
language sql stable security definer set search_path = '' as $$
  select d.day,
         (select count(distinct f.service_id)::int
            from private.free_offers(d.day, p_guests, p_category) f)
  from (select p_date + n as day from generate_series(-2, 2) n) d
  order by d.day
$$;

create or replace function public.category_overview(p_date date default null)
returns table (slug text, name text, free_count int, price_from numeric, price_unit text)
language sql stable security definer set search_path = '' as $$
  select c.slug, c.name,
         case when p_date is null then null
              else (select count(distinct f.service_id)::int
                      from private.free_offers(p_date, null, c.slug) f) end,
         precio.amount, precio.unit
  from public.categories c
  left join lateral (
    select pr.amount, pr.unit
    from public.prices pr
    join public.services s on s.id = pr.service_id and s.active and s.category_id = c.id
    join public.providers p on p.id = s.provider_id and p.status = 'aprobado'
    order by pr.amount, pr.unit
    limit 1
  ) precio on true
  where c.parent_id is null
  order by array_position(
             array['salones', 'catering', 'espectaculos', 'mobiliario', 'decoracion', 'fotografia', 'pasteleria'],
             c.slug),
           c.name
$$;

-- RF-015 · Por nombre o palabra. El nombre del negocio también encuentra sus servicios.
create function public.search_services_text(p_query text, p_date date default null, p_limit int default 8)
returns table (
  service_id uuid, name text, provider_id uuid, slug text, business text, colonia text,
  category_slug text, category_name text, capacity_max int, price_from numeric, price_unit text,
  rating_avg numeric, premium boolean, photo text,
  /** Si está libre en p_date; null cuando no se pidió fecha. */
  is_free boolean,
  /** Cuántos servicios coinciden en total, aunque solo se devuelvan p_limit. */
  total int
)
language sql stable security definer set search_path = '' as $$
  with q as (
    select t.texto,
           -- Los comodines de LIKE que escriba la persona se toman como letras normales.
           replace(replace(replace(t.texto, '\', '\\'), '%', '\%'), '_', '\_') as literal
    from (select private.sin_acentos(btrim(p_query)) as texto) t
  )
  select s.id, s.name, p.id, p.slug, p.name, p.colonia, ca.slug, ca.name, s.capacity_max,
         precio.amount, precio.unit, p.rating_avg, p.premium_badge, private.foto_servicio(s.id),
         case when p_date is null then null
              else exists (select 1 from private.free_offers(p_date, null, ca.slug) f
                            where f.service_id = s.id) end,
         (count(*) over ())::int
  from public.services s
  join public.providers p on p.id = s.provider_id and p.status = 'aprobado'
  join public.categories ca on ca.id = s.category_id
  cross join q
  left join lateral (
    select pr.amount, pr.unit from public.prices pr
    where pr.service_id = s.id order by pr.amount, pr.unit limit 1
  ) precio on true
  where s.active
    and char_length(q.texto) >= 2
    and (
      private.sin_acentos(s.name || ' ' || coalesce(s.description, '') || ' ' || ca.name || ' '
        || array_to_string(s.included_items, ' ')) like '%' || q.literal || '%'
      or private.sin_acentos(p.name || ' ' || coalesce(p.description, '') || ' '
        || coalesce(p.colonia, '')) like '%' || q.literal || '%'
    )
  -- Primero los que empiezan así, luego los que lo traen en el nombre, luego por negocio y el resto.
  order by (private.sin_acentos(s.name) like q.literal || '%') desc,
           (private.sin_acentos(s.name) like '%' || q.literal || '%') desc,
           (private.sin_acentos(p.name) like '%' || q.literal || '%') desc,
           p.rating_avg desc nulls last, s.name, s.id
  limit least(greatest(coalesce(p_limit, 8), 1), 60)
$$;

revoke execute on function public.search_services(date, int, text),
  public.search_services_text(text, date, int) from public;
grant execute on function public.search_services(date, int, text),
  public.search_services_text(text, date, int) to anon, authenticated;
