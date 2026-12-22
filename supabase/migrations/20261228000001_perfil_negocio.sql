-- RF-127 · Perfil público del negocio: la marca, sus servicios publicados y sus reseñas, y los
-- negocios en el buscador. Aditiva: lo que ya está publicado sigue igual.

-- ============================================================ Sin contacto en los textos públicos
-- El teléfono, el correo y las redes se ven al apartar con el anticipo (anti-fuga de comisión), así
-- que el negocio tampoco los puede escribir en su nombre, descripción o historia.

-- "De 2010-2015" son años, no un teléfono.
create function private.contacto_en_perfil(p_texto text) returns text[]
language sql immutable set search_path = '' as $$
  select private.tipos_de_contacto(
    regexp_replace(p_texto, '\m(19|20)[0-9]{2}[[:space:]]*-[[:space:]]*(19|20)[0-9]{2}\M', ' ', 'g'))
$$;

create function private.revisar_textos_negocio() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- En el nombre solo teléfonos y correos: hay marcas que se llaman "Fiestas.mx" o "Insta Fiesta".
  if (tg_op = 'INSERT' or new.name is distinct from old.name)
     and private.contacto_en_perfil(new.name) && array['telefono', 'correo'] then
    raise exception 'El nombre de tu negocio no puede llevar teléfonos ni correos' using errcode = '22023';
  end if;
  if (tg_op = 'INSERT' or new.description is distinct from old.description)
     and cardinality(private.contacto_en_perfil(new.description)) > 0 then
    raise exception 'La descripción no puede llevar teléfonos, correos, enlaces ni redes. El cliente ve tu contacto al apartar con el anticipo'
      using errcode = '22023';
  end if;
  if (tg_op = 'INSERT' or new.history is distinct from old.history)
     and cardinality(private.contacto_en_perfil(new.history)) > 0 then
    raise exception 'Tu historia no puede llevar teléfonos, correos, enlaces ni redes. El cliente ve tu contacto al apartar con el anticipo'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger providers_sin_contacto before insert or update of name, description, history on public.providers
  for each row execute function private.revisar_textos_negocio();

-- Lo que se escribió antes de esta regla se enseña sin esos datos.
create function private.texto_publico(p_texto text) returns text
language sql immutable set search_path = '' as $$
  select case
    when cardinality(private.contacto_en_perfil(p_texto)) = 0 then nullif(btrim(p_texto), '')
    -- Si no se pudo limpiar por partes, no se enseña nada.
    when private.ocultar_contacto(p_texto) like '[Mensaje oculto%' then null
    else private.ocultar_contacto(p_texto)
  end
$$;

-- ============================================================ El perfil
-- `null` si no existe o no es público: negocio aprobado con al menos un servicio publicado. Su dueño
-- lo ve siempre (con `publico` en falso), también con su logo y su portada en revisión.
-- Nunca trae contacto, dirección, tasas de cancelación ni quién es el dueño.
create function public.provider_profile(p_slug text, p_date date default null, p_guests int default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers;
  mio boolean;
  publico boolean;
begin
  select * into p from public.providers x where x.slug = p_slug;
  mio := p.owner_id is not distinct from (select auth.uid()) and p.owner_id is not null;
  publico := p.status = 'aprobado'
    and exists (select 1 from public.services s where s.provider_id = p.id and s.active);
  if p.id is null or not (publico or mio) then
    return null;
  end if;

  return jsonb_build_object(
    'id', p.id,
    'slug', p.slug,
    'nombre', p.name,
    'descripcion', private.texto_publico(p.description),
    'historia', private.texto_publico(p.history),
    'anio', p.founded_year,
    'municipio', p.municipality,
    'estado', p.state,
    'cobertura_km', p.coverage_km,
    'premium', p.premium_badge,
    'calificacion', p.rating_avg,
    'mio', mio,
    'publico', publico,
    'logo', private.imagen_negocio(p.id, 'logo', mio),
    'portada', private.imagen_negocio(p.id, 'portada', mio),
    'servicios', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'nombre', s.name, 'categoria', c.slug, 'categoria_nombre', c.name,
          'capacidad', s.capacity_max, 'desde', precio.amount, 'unidad', precio.unit,
          'foto', private.foto_servicio(s.id),
          'libre', case when p_date is null then null else exists (
            select 1 from private.free_offers(p_date, p_guests, c.slug) f where f.service_id = s.id) end)
        order by s.kind = 'extra', s.created_at, s.id)
      from public.services s
      join public.categories c on c.id = s.category_id
      left join lateral (
        select pr.amount, pr.unit from public.prices pr
        where pr.service_id = s.id order by pr.amount, pr.unit limit 1
      ) precio on true
      where s.provider_id = p.id and s.active), '[]'::jsonb),
    'total_resenas', (
      select count(*) from public.reviews r join public.bookings b on b.id = r.booking_id
      where b.provider_id = p.id and r.published_at is not null),
    'resenas', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', x.id, 'estrellas', x.rating, 'comentario', x.comment, 'respuesta', x.reply,
          'publicada', x.published_at, 'autor', private.nombre_corto(x.user_id), 'servicio', x.servicio)
        order by x.published_at desc, x.id)
      from (
        select r.id, r.rating, r.comment, r.reply, r.published_at, b.user_id, s.name as servicio
        from public.reviews r
        join public.bookings b on b.id = r.booking_id
        join public.services s on s.id = b.service_id
        where b.provider_id = p.id and r.published_at is not null
        order by r.published_at desc, r.id
        limit 20
      ) x), '[]'::jsonb)
  );
end;
$$;

create function private.imagen_negocio(p_negocio uuid, p_seccion text, p_mio boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('url', m.url, 'pendiente', m.moderation_status = 'pendiente')
  from public.media m
  where m.provider_id = p_negocio and m.service_id is null and m.type = 'foto' and m.section = p_seccion
    and (m.moderation_status = 'aprobado' or (p_mio and m.moderation_status = 'pendiente'))
  order by m.created_at desc
  limit 1
$$;

-- ============================================================ Negocios en el buscador
-- Los resultados siguen siendo servicios (RF-013); esto trae aparte los negocios con ese nombre.
create function public.search_businesses(p_query text, p_limit int default 3)
returns table (slug text, name text, municipality text, state text, services int, logo text, rating_avg numeric)
language sql stable security definer set search_path = '' as $$
  with q as (
    select t.texto,
           replace(replace(replace(t.texto, '\', '\\'), '%', '\%'), '_', '\_') as literal
    from (select private.sin_acentos(btrim(p_query)) as texto) t
  )
  select p.slug, p.name, p.municipality, p.state, n.servicios,
         private.imagen_negocio(p.id, 'logo') ->> 'url', p.rating_avg
  from public.providers p
  cross join q
  cross join lateral (
    select count(*)::int as servicios from public.services s where s.provider_id = p.id and s.active
  ) n
  where p.status = 'aprobado' and n.servicios > 0
    and char_length(q.texto) >= 2
    and private.sin_acentos(p.name) like '%' || q.literal || '%'
  order by (private.sin_acentos(p.name) like q.literal || '%') desc, p.rating_avg desc nulls last, p.name, p.id
  limit least(greatest(coalesce(p_limit, 3), 1), 12)
$$;

revoke execute on function private.contacto_en_perfil(text), private.revisar_textos_negocio(),
  private.texto_publico(text), private.imagen_negocio(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.provider_profile(text, date, int), public.search_businesses(text, int) from public;
grant execute on function public.provider_profile(text, date, int), public.search_businesses(text, int)
  to anon, authenticated;
