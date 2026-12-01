-- Bloque A1 · RF-014: las 7 categorías con su contador de proveedores libres y el precio más bajo.
--
-- Solo datos públicos de proveedores APROBADOS. Con fecha, cuenta cuántos proveedores tienen algún
-- turno libre ese día (misma regla que `search_providers`); sin fecha, el contador viene vacío.
-- El precio es el más bajo de los servicios activos de la categoría, con su unidad (evento, persona…).

create function public.category_overview(p_date date default null)
returns table (slug text, name text, free_count int, price_from numeric, price_unit text)
language sql stable security definer set search_path = '' as $$
  select c.slug, c.name,
         case when p_date is null then null
              else (select count(distinct f.provider_id)::int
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

revoke execute on function public.category_overview(date) from public;
grant execute on function public.category_overview(date) to anon, authenticated;
