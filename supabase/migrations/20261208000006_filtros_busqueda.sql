-- Bloque A1 · RF-016 y RF-017: la búsqueda devuelve además lo que hace falta para filtrar y ordenar.
--
-- Se agregan cuatro columnas al final (las anteriores no cambian, así que la app ya publicada sigue
-- funcionando):
--   - included_items: lo que incluyen sus servicios libres de la categoría (filtro "Servicios incluidos"),
--   - bookings_count: reservas confirmadas, pagadas o completadas (orden "Más reservados"); solo el
--     número, nunca quién reservó,
--   - lat y lng: ya eran públicas en `providers` (orden "Más cercanos").
-- Cambiar las columnas de salida obliga a borrar la función y crearla de nuevo.

drop function public.search_providers(date, int, text);

create function public.search_providers(p_date date, p_guests int, p_category text)
returns table (
  provider_id uuid, slug text, name text, colonia text, rating_avg numeric, premium boolean,
  capacity_max int, price_from numeric, price_unit text,
  included_items text[], bookings_count int, lat double precision, lng double precision
)
language sql stable security definer set search_path = '' as $$
  with libres as (
    select * from private.free_offers(p_date, p_guests, p_category)
  )
  select p.id, p.slug, p.name, p.colonia, p.rating_avg, p.premium_badge,
         max(l.capacity_max), precio.amount, precio.unit,
         coalesce((
           select array_agg(distinct i.item order by i.item)
           from libres l3
           join public.services s on s.id = l3.service_id
           cross join lateral unnest(s.included_items) as i(item)
           where l3.provider_id = p.id
         ), '{}'),
         (select count(*)::int from public.bookings b
           where b.provider_id = p.id
             and b.status in ('confirmada', 'anticipo_pagado', 'pagada', 'completada')),
         p.lat, p.lng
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

revoke execute on function public.search_providers(date, int, text) from public;
grant execute on function public.search_providers(date, int, text) to anon, authenticated;
