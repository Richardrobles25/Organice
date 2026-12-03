-- Bloque B1 · RF-056: registro de proveedor, paso 1 ("Cuéntanos de tu negocio").
--
-- - Ubicación: estado, municipio y colonia. Con ellos la app fija la zona horaria del negocio
--   (regla de CLAUDE.md: la agenda usa la zona del negocio). El punto exacto en el mapa y el radio
--   de cobertura se piden después, en el editor de perfil (RF-059).
-- - Borrador y solicitud: mientras `submitted_at` esté vacío, el negocio es un borrador que solo ve
--   su dueño; la cola de aprobación (RF-085) toma solo los que ya se enviaron (paso 2, documentos).
-- - `guardar_negocio` crea o actualiza el borrador en una sola operación: negocio, categorías y
--   WhatsApp. Una misma cuenta puede organizar fiestas y ser proveedor ("Hazte proveedor" en el menú
--   de cuenta): si quien registra su negocio tiene cuenta de cliente, aquí recibe también el rol de
--   proveedor (`user_roles` admite varios roles por cuenta). Nunca da 'admin'.

alter table public.providers
  add column state text,
  add column municipality text,
  add column submitted_at timestamptz;

comment on column public.providers.submitted_at is
  'Cuándo el proveedor envió su solicitud con los documentos. Vacío = borrador.';

-- Los que ya pasaron por revisión (aprobados, rechazados…) cuentan como enviados.
update public.providers set submitted_at = created_at
 where status <> 'pendiente' and submitted_at is null;

grant select (state, municipality, submitted_at) on public.providers to anon, authenticated;
grant insert (state, municipality), update (state, municipality) on public.providers to authenticated;

create function public.guardar_negocio(
  p_nombre text,
  p_categorias text[],
  p_estado text,
  p_municipio text,
  p_colonia text,
  p_zona_horaria public.mx_time_zone,
  p_whatsapp text,
  p_descripcion text,
  -- false = "Guardar y salir": guarda lo que haya (basta el nombre); true = "Continuar": todo completo.
  p_completo boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  negocio uuid;
  enviado timestamptz;
  base text;
  nombre text := trim(coalesce(p_nombre, ''));
  descripcion text := nullif(trim(coalesce(p_descripcion, '')), '');
  telefono text := regexp_replace(coalesce(p_whatsapp, ''), '[^0-9+]', '', 'g');
begin
  if yo is null then
    raise exception 'Inicia sesión para registrar tu negocio' using errcode = '42501';
  end if;
  if char_length(nombre) not between 2 and 80 then
    raise exception 'El nombre del negocio debe tener de 2 a 80 caracteres' using errcode = '22023';
  end if;
  if p_completo and coalesce(cardinality(p_categorias), 0) = 0 then
    raise exception 'Elige al menos una categoría' using errcode = '22023';
  end if;
  if (select count(*) from public.categories c
       where c.parent_id is null and c.slug = any (p_categorias)) <> coalesce(cardinality(p_categorias), 0) then
    raise exception 'Categoría desconocida' using errcode = '22023';
  end if;
  if p_completo and (nullif(trim(coalesce(p_estado, '')), '') is null
     or nullif(trim(coalesce(p_municipio, '')), '') is null) then
    raise exception 'Indica el estado y el municipio del negocio' using errcode = '22023';
  end if;
  -- Formato internacional (E.164) con su clave de país; sin clave se toma como de México.
  -- México (+52) y Estados Unidos o Canadá (+1) llevan exactamente 10 dígitos.
  if telefono ~ '^[0-9]{10}$' then
    telefono := '+52' || telefono;
  end if;
  -- En un borrador el WhatsApp puede faltar (solo la clave de país, o nada).
  if not p_completo and telefono ~ '^\+?[0-9]{0,3}$' then
    telefono := null;
  elsif telefono !~ '^\+[1-9][0-9]{6,14}$'
     or (telefono like '+52%' and telefono !~ '^\+52[0-9]{10}$')
     or (telefono like '+1%' and telefono !~ '^\+1[0-9]{10}$') then
    raise exception 'El WhatsApp no es un número válido' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles where id = yo and status <> 'activa') then
    raise exception 'Tu cuenta no está activa' using errcode = '42501';
  end if;
  if char_length(coalesce(descripcion, '')) > 200 then
    raise exception 'La descripción corta admite hasta 200 caracteres' using errcode = '22023';
  end if;

  -- El registro maneja un negocio por cuenta (varios negocios es mejora futura): toma el primero.
  select id, submitted_at into negocio, enviado from public.providers
   where owner_id = yo order by created_at limit 1;

  if negocio is null then
    -- Dirección legible y única: "salon-las-jacarandas", y si ya existe, con un sufijo.
    base := trim(both '-' from regexp_replace(
      translate(lower(nombre), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', '-', 'g'));
    if base = '' then base := 'negocio'; end if;
    insert into public.providers (owner_id, name, slug, description, state, municipality,
                                  colonia, time_zone)
    values (yo, nombre,
            case when exists (select 1 from public.providers where slug = base)
                 then base || '-' || substr(md5(gen_random_uuid()::text), 1, 5) else base end,
            descripcion, nullif(trim(coalesce(p_estado, '')), ''),
            nullif(trim(coalesce(p_municipio, '')), ''), nullif(trim(coalesce(p_colonia, '')), ''),
            p_zona_horaria)
    returning id into negocio;
  else
    if enviado is not null or (select status from public.providers where id = negocio) <> 'pendiente' then
      raise exception 'La solicitud ya se envió; los cambios se hacen desde tu perfil'
        using errcode = '42501';
    end if;
    update public.providers
       set name = nombre, description = descripcion, state = nullif(trim(coalesce(p_estado, '')), ''),
           municipality = nullif(trim(coalesce(p_municipio, '')), ''),
           colonia = nullif(trim(coalesce(p_colonia, '')), ''),
           time_zone = p_zona_horaria
     where id = negocio;
  end if;

  -- Misma cuenta, dos modos: quien registra su negocio queda también como proveedor.
  insert into public.user_roles (profile_id, role) values (yo, 'proveedor')
  on conflict do nothing;

  delete from public.provider_categories where provider_id = negocio;
  insert into public.provider_categories (provider_id, category_id)
  select negocio, c.id from public.categories c
   where c.parent_id is null and c.slug = any (coalesce(p_categorias, '{}'));

  insert into public.provider_contacts (provider_id, whatsapp)
  values (negocio, telefono)
  on conflict (provider_id) do update set whatsapp = excluded.whatsapp;

  return negocio;
end;
$$;

revoke execute on function public.guardar_negocio(text, text[], text, text, text, public.mx_time_zone, text, text, boolean) from public;
grant execute on function public.guardar_negocio(text, text[], text, text, text, public.mx_time_zone, text, text, boolean) to authenticated;

-- El borrador del negocio de quien está dentro, para retomar el registro.
create function public.mi_negocio()
returns table (id uuid, name text, slug text, description text, state text, municipality text,
  colonia text, time_zone text, status text, submitted_at timestamptz, categorias text[],
  whatsapp text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.slug, p.description, p.state, p.municipality, p.colonia, p.time_zone,
         p.status, p.submitted_at,
         coalesce((select array_agg(c.slug order by c.slug) from public.provider_categories pc
                   join public.categories c on c.id = pc.category_id
                   where pc.provider_id = p.id), '{}'),
         pc.whatsapp
  from public.providers p
  left join public.provider_contacts pc on pc.provider_id = p.id
  where p.owner_id = (select auth.uid())
  order by p.created_at
  limit 1
$$;

revoke execute on function public.mi_negocio() from public;
grant execute on function public.mi_negocio() to authenticated;
