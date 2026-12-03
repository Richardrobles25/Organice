-- Bloque B1 · RF-056 y RF-057: alta del proveedor en dos niveles (decisión del 02/12/2026).
--
-- - Nivel 1, el negocio (la marca): se elige si ofrece sus servicios por su cuenta (persona física)
--   o como empresa (persona moral). Eso decide los documentos del paso 2: identidad y datos
--   fiscales; la empresa además entrega acta constitutiva y poder del representante.
-- - Las licencias y permisos (salón, comida…) ya no van en el registro: los pide cada servicio
--   según su categoría al publicarlo (migración 20261203000005_permisos_servicio.sql).

alter table public.providers
  add column person_type text not null default 'fisica' check (person_type in ('fisica', 'moral'));
comment on column public.providers.person_type is
  'fisica (por su cuenta, su propio RFC) o moral (empresa): decide los documentos del registro';
grant select (person_type) on public.providers to anon, authenticated;
grant insert (person_type), update (person_type) on public.providers to authenticated;

-- Documentos del negocio: sin licencia; con acta y poder para persona moral.
delete from public.provider_documents where type = 'licencia';
alter table public.provider_documents drop constraint provider_documents_tipo;
alter table public.provider_documents add constraint provider_documents_tipo check (type in (
  'identificacion', 'comprobante_domicilio', 'constancia_fiscal', 'acta_constitutiva', 'poder_representante'));
comment on column public.provider_documents.type is
  'identificacion, comprobante_domicilio, constancia_fiscal; persona moral además acta_constitutiva y poder_representante';

create or replace function private.documentos_requeridos(p_negocio uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array['identificacion', 'comprobante_domicilio', 'constancia_fiscal']
    || case when (select person_type from public.providers where id = p_negocio) = 'moral'
       then array['acta_constitutiva', 'poder_representante'] else array[]::text[] end;
$$;

-- guardar_negocio con el tipo de persona (misma lógica que 20261202000001, más p_tipo_persona).
drop function public.guardar_negocio(text, text[], text, text, text, public.mx_time_zone, text, text, boolean);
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
  p_completo boolean default true,
  -- 'fisica' (por su cuenta) o 'moral' (empresa): decide los documentos del paso 2.
  p_tipo_persona text default 'fisica'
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
  if coalesce(p_tipo_persona, '') not in ('fisica', 'moral') then
    raise exception 'Elige si ofreces tus servicios por tu cuenta o como empresa' using errcode = '22023';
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
                                  colonia, time_zone, person_type)
    values (yo, nombre,
            case when exists (select 1 from public.providers where slug = base)
                 then base || '-' || substr(md5(gen_random_uuid()::text), 1, 5) else base end,
            descripcion, nullif(trim(coalesce(p_estado, '')), ''),
            nullif(trim(coalesce(p_municipio, '')), ''), nullif(trim(coalesce(p_colonia, '')), ''),
            p_zona_horaria, p_tipo_persona)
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
           time_zone = p_zona_horaria, person_type = p_tipo_persona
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

revoke execute on function public.guardar_negocio(text, text[], text, text, text, public.mx_time_zone, text, text, boolean, text) from public;
grant execute on function public.guardar_negocio(text, text[], text, text, text, public.mx_time_zone, text, text, boolean, text) to authenticated;

-- mi_negocio devuelve también el tipo de persona.
drop function public.mi_negocio();
create function public.mi_negocio()
returns table (id uuid, name text, slug text, description text, state text, municipality text,
  colonia text, time_zone text, status text, submitted_at timestamptz, categorias text[],
  whatsapp text, person_type text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.slug, p.description, p.state, p.municipality, p.colonia, p.time_zone,
         p.status, p.submitted_at,
         coalesce((select array_agg(c.slug order by c.slug) from public.provider_categories pc
                   join public.categories c on c.id = pc.category_id
                   where pc.provider_id = p.id), '{}'),
         pc.whatsapp, p.person_type
  from public.providers p
  left join public.provider_contacts pc on pc.provider_id = p.id
  where p.owner_id = (select auth.uid())
  order by p.created_at
  limit 1
$$;

revoke execute on function public.mi_negocio() from public;
grant execute on function public.mi_negocio() to authenticated;
