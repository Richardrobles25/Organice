-- Bloque A1 · RF-015: buscar negocios por nombre o palabra clave.
--
-- Busca sin distinguir mayúsculas ni acentos ("jaca" encuentra "Jacarandas", "salon" encuentra
-- "Salón") en: nombre, descripción y colonia del negocio, y nombre, descripción, categoría y "qué
-- incluye" de sus servicios publicados. Solo negocios APROBADOS con algún servicio publicado.
-- Solo devuelve datos que ya son públicos. Si se da una fecha, dice además si ese día tiene algo libre.

create extension if not exists unaccent with schema extensions;

create function private.sin_acentos(p_texto text)
returns text language sql stable set search_path = '' as $$
  select lower(extensions.unaccent(coalesce(p_texto, '')))
$$;

create function public.search_text(p_query text, p_date date default null, p_limit int default 8)
returns table (
  provider_id uuid, slug text, name text, colonia text, category_slug text, category_name text,
  capacity_max int, price_from numeric, price_unit text, rating_avg numeric, premium boolean,
  photo text,
  /** Si tiene algo libre en p_date; null cuando no se pidió fecha. */
  is_free boolean,
  /** Cuántos negocios coinciden en total, aunque solo se devuelvan p_limit. */
  total int
)
language sql stable security definer set search_path = '' as $$
  with q as (
    select t.texto,
           -- Los comodines de LIKE que escriba la persona se toman como letras normales.
           replace(replace(replace(t.texto, '\', '\\'), '%', '\%'), '_', '\_') as literal
    from (select private.sin_acentos(btrim(p_query)) as texto) t
  ),
  coinciden as (
    select p.id, p.slug, p.name, p.colonia, p.rating_avg, p.premium_badge,
           private.sin_acentos(p.name) as nombre
    from public.providers p
    cross join q
    where p.status = 'aprobado'
      and char_length(q.texto) >= 2
      and exists (select 1 from public.services s where s.provider_id = p.id and s.active)
      and (
        private.sin_acentos(p.name || ' ' || coalesce(p.description, '') || ' ' || coalesce(p.colonia, ''))
          like '%' || q.literal || '%'
        or exists (
          select 1
          from public.services s
          join public.categories c on c.id = s.category_id
          where s.provider_id = p.id and s.active
            and private.sin_acentos(s.name || ' ' || coalesce(s.description, '') || ' ' || c.name
                  || ' ' || array_to_string(s.included_items, ' '))
                like '%' || q.literal || '%'
        )
      )
  )
  select c.id, c.slug, c.name, c.colonia, cat.slug, cat.name, cat.capacity_max,
         precio.amount, precio.unit, c.rating_avg, c.premium_badge, foto.url,
         case when p_date is null then null
              else exists (select 1 from private.free_offers(p_date, null, cat.slug) f
                            where f.provider_id = c.id)
         end,
         (count(*) over ())::int
  from coinciden c
  cross join q
  -- Su categoría principal: en la que tiene más servicios publicados.
  join lateral (
    select ca.slug, ca.name, max(s.capacity_max) as capacity_max
    from public.services s
    join public.categories ca on ca.id = s.category_id
    where s.provider_id = c.id and s.active
    group by ca.slug, ca.name
    order by count(*) desc, ca.name
    limit 1
  ) cat on true
  left join lateral (
    select pr.amount, pr.unit
    from public.prices pr
    join public.services s on s.id = pr.service_id
    join public.categories ca on ca.id = s.category_id
    where s.provider_id = c.id and s.active and ca.slug = cat.slug
    order by pr.amount, pr.unit
    limit 1
  ) precio on true
  left join lateral (
    select m.url
    from public.media m
    join public.services s on s.id = m.service_id
    where m.provider_id = c.id and m.type = 'foto' and m.moderation_status = 'aprobado' and s.active
    order by m.is_main desc, m.position, m.created_at
    limit 1
  ) foto on true
  -- Primero los que empiezan así, luego los que lo traen en el nombre, luego el resto.
  order by (c.nombre like q.literal || '%') desc,
           (c.nombre like '%' || q.literal || '%') desc,
           c.rating_avg desc nulls last, c.name
  limit least(greatest(coalesce(p_limit, 8), 1), 60)
$$;

revoke execute on function private.sin_acentos(text) from public, anon, authenticated;
revoke execute on function public.search_text(text, date, int) from public;
grant execute on function public.search_text(text, date, int) to anon, authenticated;
