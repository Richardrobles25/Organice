-- RF-020 · La ficha de un salón enseña su dirección completa (decisión de Ricardo, 16/12/2026). Solo los
-- salones: la dirección de los demás proveedores puede ser su casa y sigue sin mostrarse.

create function public.direccion_salon(p_service uuid) returns text
language sql stable security definer set search_path = '' as $$
  select private.texto_direccion(jsonb_build_object(
           'calle', s.address_street, 'numero', s.address_number, 'interior', s.address_interior,
           'colonia', s.address_colonia, 'cp', s.address_postal_code,
           'municipio', s.address_municipality, 'estado', s.address_state))
  from public.services s
  join public.providers p on p.id = s.provider_id and p.status = 'aprobado'
  join public.categories c on c.id = s.category_id and c.slug = 'salones'
  where s.id = p_service and s.active and s.address_street is not null
$$;
revoke execute on function public.direccion_salon(uuid) from public;
grant execute on function public.direccion_salon(uuid) to anon, authenticated;

-- La tabla entera se podía leer, con la calle y el número de cualquier servicio. Ahora se leen las
-- columnas una por una, sin la dirección exacta ni las respuestas de los permisos. Una columna nueva
-- necesita su propio `grant select`.
revoke select on public.services from anon, authenticated;
grant select (id, provider_id, category_id, name, description, capacity_min, capacity_max,
  duration_min, attributes, included_items, search_vector, active, created_at, updated_at, kind,
  deposit_pct, requires_deposit, publish_requested, balance_due_days, address_colonia,
  address_postal_code, address_municipality, address_state)
  on public.services to anon, authenticated;

comment on column public.services.address_street is
  'Dirección del lugar. Calle y número no se leen de la tabla: los salones publicados la enseñan con direccion_salon; colonia, CP, municipio y estado son públicos.';

-- En la búsqueda, la zona de un salón es la de su dirección, no la del negocio.
create or replace function public.search_services(p_date date, p_guests int, p_category text)
returns table (
  service_id uuid, name text, provider_id uuid, slug text, business text, colonia text,
  rating_avg numeric, premium boolean, capacity_max int, price_from numeric, price_unit text,
  included_items text[], bookings_count int, lat double precision, lng double precision, photo text
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, p.id, p.slug, p.name, coalesce(s.address_colonia, p.colonia), p.rating_avg, p.premium_badge,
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

create or replace function public.search_services_text(p_query text, p_date date default null, p_limit int default 8)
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
  select s.id, s.name, p.id, p.slug, p.name, coalesce(s.address_colonia, p.colonia), ca.slug, ca.name, s.capacity_max,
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
        || array_to_string(s.included_items, ' ') || ' ' || coalesce(s.address_colonia, '')) like '%' || q.literal || '%'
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
