-- Bloque A1 · RF-026: favoritos.
--
-- Las tablas `favorites` y `favorite_shares` y sus permisos ya existen (cada quien solo ve y cambia
-- los suyos). Aquí van las funciones para enseñarlos como tarjetas y para compartir la lista:
--   - my_favorites(fecha): los favoritos de quien pregunta, del más reciente al más viejo.
--   - share_favorites(): crea (o devuelve) el enlace para compartir su lista.
--   - shared_favorites(token, fecha): la lista de quien compartió ese enlace; la abre cualquiera
--     que lo tenga, y solo enseña el nombre de pila de la persona y datos públicos de los negocios.
-- Solo salen negocios APROBADOS. Con fecha, dicen además si ese día tienen algo libre.

create function private.provider_cards(p_ids uuid[], p_date date)
returns table (
  provider_id uuid, slug text, name text, colonia text, category_slug text, category_name text,
  capacity_max int, price_from numeric, price_unit text, rating_avg numeric, premium boolean,
  photo text, is_free boolean
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slug, p.name, p.colonia, cat.slug, cat.name, cat.capacity_max,
         precio.amount, precio.unit, p.rating_avg, p.premium_badge, foto.url,
         case when p_date is null then null
              else exists (select 1 from private.free_offers(p_date, null, cat.slug) f
                            where f.provider_id = p.id)
         end
  from public.providers p
  -- Su categoría principal: en la que tiene más servicios publicados.
  join lateral (
    select ca.slug, ca.name, max(s.capacity_max) as capacity_max
    from public.services s
    join public.categories ca on ca.id = s.category_id
    where s.provider_id = p.id and s.active
    group by ca.slug, ca.name
    order by count(*) desc, ca.name
    limit 1
  ) cat on true
  left join lateral (
    select pr.amount, pr.unit
    from public.prices pr
    join public.services s on s.id = pr.service_id
    join public.categories ca on ca.id = s.category_id
    where s.provider_id = p.id and s.active and ca.slug = cat.slug
    order by pr.amount, pr.unit
    limit 1
  ) precio on true
  left join lateral (
    select m.url
    from public.media m
    join public.services s on s.id = m.service_id
    where m.provider_id = p.id and m.type = 'foto' and m.moderation_status = 'aprobado' and s.active
    order by m.is_main desc, m.position, m.created_at
    limit 1
  ) foto on true
  where p.id = any(p_ids) and p.status = 'aprobado'
$$;

create function public.my_favorites(p_date date default null)
returns table (
  provider_id uuid, slug text, name text, colonia text, category_slug text, category_name text,
  capacity_max int, price_from numeric, price_unit text, rating_avg numeric, premium boolean,
  photo text, is_free boolean, saved_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select c.*, f.created_at
  from public.favorites f
  join private.provider_cards(
    (select array_agg(f2.provider_id) from public.favorites f2 where f2.user_id = (select auth.uid())),
    p_date
  ) c on c.provider_id = f.provider_id
  where f.user_id = (select auth.uid())
  order by f.created_at desc, c.name
$$;

/** Devuelve el enlace vigente para compartir la lista; si no hay, crea uno. */
create function public.share_favorites()
returns text
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  codigo text;
begin
  if yo is null then
    raise exception 'Inicia sesión para compartir tus favoritos' using errcode = '42501';
  end if;
  select s.token into codigo
    from public.favorite_shares s
   where s.user_id = yo and (s.expires_at is null or s.expires_at > now())
   order by s.created_at desc
   limit 1;
  if codigo is null then
    codigo := replace(gen_random_uuid()::text, '-', '');
    insert into public.favorite_shares (user_id, token) values (yo, codigo);
  end if;
  return codigo;
end
$$;

create function public.shared_favorites(p_token text, p_date date default null)
returns table (
  provider_id uuid, slug text, name text, colonia text, category_slug text, category_name text,
  capacity_max int, price_from numeric, price_unit text, rating_avg numeric, premium boolean,
  photo text, is_free boolean, saved_at timestamptz,
  /** Nombre de pila de quien comparte. */
  owner_name text
)
language sql stable security definer set search_path = '' as $$
  with comparte as (
    select s.user_id, nullif(split_part(btrim(coalesce(pf.full_name, '')), ' ', 1), '') as nombre
    from public.favorite_shares s
    join public.profiles pf on pf.id = s.user_id
    where s.token = p_token and char_length(p_token) >= 16
      and (s.expires_at is null or s.expires_at > now())
  )
  select c.*, f.created_at, co.nombre
  from comparte co
  join public.favorites f on f.user_id = co.user_id
  join private.provider_cards(
    (select array_agg(f2.provider_id) from public.favorites f2 join comparte c2 on c2.user_id = f2.user_id),
    p_date
  ) c on c.provider_id = f.provider_id
  order by f.created_at desc, c.name
$$;

revoke execute on function private.provider_cards(uuid[], date) from public, anon, authenticated;
revoke execute on function public.my_favorites(date) from public, anon;
revoke execute on function public.share_favorites() from public, anon;
revoke execute on function public.shared_favorites(text, date) from public;
grant execute on function public.my_favorites(date) to authenticated;
grant execute on function public.share_favorites() to authenticated;
grant execute on function public.shared_favorites(text, date) to anon, authenticated;
