-- Bloque B1 · RF-057, RF-062 y RF-063 (decisiones de Ricardo, 02/12/2026):
--
-- 1. Dirección del lugar en campos separados (calle, número exterior e interior, colonia, código
--    postal, municipio, estado). `services.place` sigue siendo la llave de los permisos por lugar,
--    pero ahora sale de esos campos (`private.texto_direccion`).
-- 2. Cada excepción de tarifa lleva nombre ("Semana Santa", "Fines de semana").
-- 3. Paquetes: un servicio se puede ofrecer junto con otro del mismo negocio con un descuento de
--    1 % a 30 % sobre la suma de los dos (`service_combos`). Track A aplica el descuento al apartar
--    los dos en el mismo evento; la ficha del servicio lo sugiere con `paquetes_del_servicio`.

alter table public.services
  add column address_street text,
  add column address_number text,
  add column address_interior text,
  add column address_colonia text,
  add column address_postal_code text check (address_postal_code ~ '^[0-9]{5}$'),
  add column address_municipality text,
  add column address_state text;
comment on column public.services.address_street is
  'Dirección del lugar (salones). Calle y número solo los ve el dueño; colonia, CP, municipio y estado son públicos.';
grant select (address_colonia, address_postal_code, address_municipality, address_state)
  on public.services to anon, authenticated;

create function private.texto_direccion(dir jsonb)
returns text language sql immutable set search_path = '' as $$
  select trim(dir ->> 'calle') || ' ' || trim(dir ->> 'numero')
         || coalesce(', int. ' || nullif(trim(coalesce(dir ->> 'interior', '')), ''), '')
         || ', Col. ' || trim(dir ->> 'colonia') || ', C.P. ' || (dir ->> 'cp')
         || ', ' || trim(dir ->> 'municipio') || ', ' || trim(dir ->> 'estado');
$$;

create table public.service_combos (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers (id) on delete cascade,
  service_a uuid not null references public.services (id) on delete cascade,
  service_b uuid not null references public.services (id) on delete cascade,
  discount_pct int not null check (discount_pct between 1 and 30),
  created_at timestamptz not null default now(),
  check (service_a < service_b),
  unique (service_a, service_b)
);
comment on table public.service_combos is
  'Paquetes: dos servicios del mismo negocio que, apartados juntos en un evento, tienen descuento sobre la suma.';
create index service_combos_b_idx on public.service_combos (service_b);
create index service_combos_provider_idx on public.service_combos (provider_id);
alter table public.service_combos enable row level security;
grant select on public.service_combos to anon, authenticated;
-- Se ve si los dos servicios están publicados; el dueño y administración ven todo. Se escribe solo
-- con guardar_servicio.
create policy service_combos_ver on public.service_combos for select to anon, authenticated
  using (
    (exists (select 1 from public.services s where s.id = service_a and s.active)
     and exists (select 1 from public.services s where s.id = service_b and s.active))
    or private.owns_provider(provider_id) or (select private.is_admin()));

CREATE OR REPLACE FUNCTION public.guardar_servicio(p_servicio uuid, p_datos jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  dir jsonb;
  lugar_viejo text;
  lugar_nuevo text;
  paquete jsonb;
  otro uuid;
  descuento int;
  desde date;
  hasta date;
  dias int[];
  normales int := 0;
  yo uuid := (select auth.uid());
  negocio uuid;
  servicio uuid := p_servicio;
  categoria uuid;
  nombre text := trim(coalesce(p_datos ->> 'nombre', ''));
  tipo text := coalesce(p_datos ->> 'tipo', 'principal');
  publicar boolean := coalesce((p_datos ->> 'publicar')::boolean, false);
  pct int := nullif(p_datos ->> 'anticipo_pct', '')::int;
  tarifa jsonb;
  faltan int;
  monto numeric;
begin
  select id into negocio from public.providers where owner_id = yo order by created_at limit 1;
  if yo is null or negocio is null then
    raise exception 'Solo el dueño de un negocio puede guardar servicios' using errcode = '42501';
  end if;
  if servicio is not null and not exists (
    select 1 from public.services where id = servicio and provider_id = negocio
  ) then
    raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
  end if;
  if char_length(nombre) not between 2 and 80 then
    raise exception 'El nombre del servicio debe tener de 2 a 80 caracteres' using errcode = '22023';
  end if;
  if tipo not in ('principal', 'extra') then
    raise exception 'Tipo de servicio desconocido' using errcode = '22023';
  end if;
  select c.id into categoria from public.categories c
   where c.parent_id is null and c.slug = p_datos ->> 'categoria';
  if categoria is null then
    raise exception 'Elige la categoría del servicio' using errcode = '22023';
  end if;
  if pct is not null and pct not between 20 and 50 then
    raise exception 'El anticipo debe ser entre 20 %% y 50 %% del precio' using errcode = '22023';
  end if;
  if publicar and coalesce(jsonb_array_length(p_datos -> 'tarifas'), 0) = 0 then
    raise exception 'Agrega al menos una tarifa para publicar el servicio' using errcode = '22023';
  end if;

  if servicio is null then
    insert into public.services (provider_id, category_id, name) values (negocio, categoria, nombre)
    returning id into servicio;
  end if;

  update public.services set
    category_id = categoria,
    name = nombre,
    description = nullif(trim(coalesce(p_datos ->> 'descripcion', '')), ''),
    kind = tipo,
    capacity_max = nullif(p_datos ->> 'capacidad_max', '')::int,
    duration_min = (nullif(p_datos ->> 'duracion_horas', '')::numeric * 60)::int,
    included_items = coalesce(
      array(select jsonb_array_elements_text(coalesce(nullif(p_datos -> 'incluye', 'null'::jsonb), '[]'::jsonb))), '{}'),
    deposit_pct = pct,
    requires_deposit = (p_datos ->> 'exige_anticipo')::boolean,
    permit_answers = case when p_datos ? 'respuestas' then coalesce(nullif(p_datos -> 'respuestas', 'null'::jsonb), '{}'::jsonb) else permit_answers end,
    place = case when p_datos ? 'lugar' then nullif(trim(coalesce(p_datos ->> 'lugar', '')), '') else place end,
    -- Se publica solo con los permisos obligatorios aprobados; si no, queda "en revisión".
    active = false,
    publish_requested = publicar
  where id = servicio;

  -- Dirección del lugar en campos separados; `place` (la llave de los permisos por lugar) sale de
  -- ella. Si el servicio ya tenía otra dirección escrita a mano y ningún otro servicio la usa, sus
  -- permisos se pasan a la nueva para no perderlos.
  if jsonb_typeof(p_datos -> 'direccion') = 'object' then
    dir := p_datos -> 'direccion';
    if trim(coalesce(dir ->> 'calle', '')) = '' or trim(coalesce(dir ->> 'numero', '')) = ''
       or trim(coalesce(dir ->> 'colonia', '')) = '' or trim(coalesce(dir ->> 'municipio', '')) = ''
       or trim(coalesce(dir ->> 'estado', '')) = '' then
      raise exception 'Completa la dirección: calle, número, colonia, código postal, municipio y estado'
        using errcode = '22023';
    end if;
    if coalesce(dir ->> 'cp', '') !~ '^[0-9]{5}$' then
      raise exception 'El código postal lleva 5 números' using errcode = '22023';
    end if;
    select place into lugar_viejo from public.services where id = servicio;
    lugar_nuevo := private.texto_direccion(dir);
    update public.services set
      address_street = trim(dir ->> 'calle'),
      address_number = trim(dir ->> 'numero'),
      address_interior = nullif(trim(coalesce(dir ->> 'interior', '')), ''),
      address_colonia = trim(dir ->> 'colonia'),
      address_postal_code = dir ->> 'cp',
      address_municipality = trim(dir ->> 'municipio'),
      address_state = trim(dir ->> 'estado'),
      place = lugar_nuevo
    where id = servicio;
    if lugar_viejo is not null and lugar_viejo <> lugar_nuevo and not exists (
         select 1 from public.services o
         where o.provider_id = negocio and o.id <> servicio and o.place = lugar_viejo) then
      update public.provider_permits pp set place = lugar_nuevo
      where pp.provider_id = negocio and pp.place = lugar_viejo
        and not exists (select 1 from public.provider_permits q
                        where q.provider_id = negocio and q.requirement_id = pp.requirement_id
                          and q.place = lugar_nuevo);
    end if;
  end if;

  -- Tarifas: se reemplazan todas.
  delete from public.prices where service_id = servicio;
  for tarifa in select * from jsonb_array_elements(coalesce(nullif(p_datos -> 'tarifas', 'null'::jsonb), '[]'::jsonb)) loop
    monto := (tarifa ->> 'monto')::numeric;
    if monto is null or monto <= 0 then
      raise exception 'Cada tarifa necesita un precio mayor a cero' using errcode = '22023';
    end if;
    desde := nullif(tarifa ->> 'desde', '')::date;
    hasta := nullif(tarifa ->> 'hasta', '')::date;
    dias := nullif(array(select jsonb_array_elements_text(coalesce(nullif(tarifa -> 'dias', 'null'::jsonb), '[]'::jsonb))::int), '{}');
    if (desde is null) <> (hasta is null) then
      raise exception 'Pon la fecha de inicio y la de fin' using errcode = '22023';
    end if;
    if hasta < desde then
      raise exception 'La fecha final va después de la inicial' using errcode = '22023';
    end if;
    if coalesce((tarifa ->> 'cadaAnio')::boolean, false) and hasta - desde > 365 then
      raise exception 'Una fecha que se repite cada año dura menos de un año' using errcode = '22023';
    end if;
    if (desde is not null or dias is not null)
       and trim(coalesce(tarifa ->> 'temporada', '')) = '' then
      raise exception 'Ponle nombre a cada excepción (por ejemplo, "Semana Santa")' using errcode = '22023';
    end if;
    if desde is null and dias is null then
      normales := normales + 1;
      if normales > 1 then
        raise exception 'Solo puede haber un precio normal; las demás son excepciones con fechas o días' using errcode = '22023';
      end if;
    end if;
    insert into public.prices (service_id, unit, amount, season_name, season_start, season_end,
                               season_yearly, weekdays)
    values (servicio, coalesce(tarifa ->> 'unidad', 'fijo'), monto,
            nullif(trim(coalesce(tarifa ->> 'temporada', '')), ''), desde, hasta,
            desde is not null and coalesce((tarifa ->> 'cadaAnio')::boolean, false), dias);
  end loop;

  -- Paquetes con otros servicios del mismo negocio: el par se guarda una vez y se ve desde los dos.
  if p_datos ? 'paquetes' then
    delete from public.service_combos where service_a = servicio or service_b = servicio;
    for paquete in select * from jsonb_array_elements(coalesce(nullif(p_datos -> 'paquetes', 'null'::jsonb), '[]'::jsonb)) loop
      otro := nullif(paquete ->> 'servicio', '')::uuid;
      descuento := nullif(paquete ->> 'descuento', '')::int;
      if otro is null or otro = servicio or not exists (
           select 1 from public.services o where o.id = otro and o.provider_id = negocio) then
        raise exception 'Solo puedes armar paquetes con tus propios servicios' using errcode = '22023';
      end if;
      if descuento is null or descuento < 1 or descuento > 30 then
        raise exception 'El descuento del paquete va de 1 %% a 30 %%' using errcode = '22023';
      end if;
      insert into public.service_combos (provider_id, service_a, service_b, discount_pct)
      values (negocio, least(servicio, otro), greatest(servicio, otro), descuento)
      on conflict (service_a, service_b) do update set discount_pct = excluded.discount_pct;
    end loop;
  end if;

  -- Su propio espacio, para apartarse y aparecer en la búsqueda.
  if not exists (select 1 from public.service_resources where service_id = servicio) then
    with r as (
      insert into public.resources (provider_id, name) values (negocio, nombre) returning id
    )
    insert into public.service_resources (service_id, resource_id) select servicio, id from r;
  end if;

  if publicar then
    faltan := private.permisos_faltantes(servicio);
    if faltan > 0 then
      raise exception 'Sube los % permisos obligatorios para publicar', faltan using errcode = '22023';
    end if;
    if private.servicio_cumple(servicio) then
      update public.services set active = true, publish_requested = false where id = servicio;
    end if;
  end if;

  return servicio;
end;
$function$;

drop function public.mi_catalogo();
CREATE OR REPLACE FUNCTION public.mi_catalogo()
 RETURNS TABLE(id uuid, name text, description text, kind text, categoria text, active boolean, capacity_max integer, duration_min integer, included_items text[], deposit_pct integer, requires_deposit boolean, deposit_pct_efectivo integer, requires_deposit_efectivo boolean, price_from numeric, price_unit text, foto text, tarifas jsonb, estado text, place text, permit_answers jsonb, created_at timestamp with time zone, direccion jsonb, paquetes jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.id, s.name, s.description, s.kind, c.slug, s.active, s.capacity_max, s.duration_min,
         s.included_items, s.deposit_pct, s.requires_deposit,
         coalesce(s.deposit_pct, p.deposit_pct), coalesce(s.requires_deposit, p.requires_deposit_to_book),
         precio.amount, precio.unit,
         (select m.url from public.media m where m.service_id = s.id
           order by m.is_main desc, m.position, m.created_at limit 1),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'temporada', pr.season_name, 'desde', pr.season_start, 'hasta', pr.season_end,
                     'cadaAnio', pr.season_yearly, 'dias', pr.weekdays,
                     'unidad', pr.unit, 'monto', pr.amount)
                     order by pr.season_start is not null, pr.weekdays is not null, pr.season_start, pr.amount, pr.id)
                   from public.prices pr where pr.service_id = s.id), '[]'::jsonb),
         case when s.active then 'publicado' when s.publish_requested then 'en_revision' else 'borrador' end,
         s.place, s.permit_answers, s.created_at,
         case when s.address_street is null then null else jsonb_build_object(
           'calle', s.address_street, 'numero', s.address_number, 'interior', s.address_interior,
           'colonia', s.address_colonia, 'cp', s.address_postal_code,
           'municipio', s.address_municipality, 'estado', s.address_state) end,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'servicio', case when sc.service_a = s.id then sc.service_b else sc.service_a end,
                     'descuento', sc.discount_pct) order by sc.created_at)
                   from public.service_combos sc where s.id in (sc.service_a, sc.service_b)), '[]'::jsonb)
  from public.services s
  join public.providers p on p.id = s.provider_id
  join public.categories c on c.id = s.category_id
  left join lateral (
    select pr.amount, pr.unit from public.prices pr where pr.service_id = s.id
    order by pr.amount limit 1
  ) precio on true
  where p.owner_id = (select auth.uid())
  order by s.kind, s.created_at
$function$;

revoke execute on function public.mi_catalogo() from public;
grant execute on function public.mi_catalogo() to authenticated;


-- Direcciones que el negocio ya usó, para reutilizarlas en otro servicio.
create function public.mis_direcciones()
returns table (lugar text, direccion jsonb, servicio text)
language sql stable security definer set search_path = '' as $$
  select distinct on (s.place) s.place,
         jsonb_build_object('calle', s.address_street, 'numero', s.address_number,
           'interior', s.address_interior, 'colonia', s.address_colonia,
           'cp', s.address_postal_code, 'municipio', s.address_municipality,
           'estado', s.address_state),
         s.name
  from public.services s
  join public.providers p on p.id = s.provider_id
  where p.owner_id = (select auth.uid()) and s.address_street is not null
  order by s.place, s.created_at;
$$;
revoke execute on function public.mis_direcciones() from public, anon;
grant execute on function public.mis_direcciones() to authenticated;

-- Paquetes de un servicio para su ficha pública ("Apártalo junto con… y ahorra 10 %").
create function public.paquetes_del_servicio(p_servicio uuid)
returns table (servicio uuid, nombre text, categoria text, descuento int, precio numeric, foto text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name, c.slug, sc.discount_pct,
         (select pr.amount from public.prices pr
          where pr.service_id = o.id and pr.season_start is null and pr.weekdays is null limit 1),
         (select m.url from public.media m where m.service_id = o.id and m.type = 'foto'
          order by m.is_main desc, m.position limit 1)
  from public.service_combos sc
  join public.services o on o.id = case when sc.service_a = p_servicio then sc.service_b else sc.service_a end
  join public.categories c on c.id = o.category_id
  where p_servicio in (sc.service_a, sc.service_b)
    and ((o.active and exists (select 1 from public.services s where s.id = p_servicio and s.active))
         or private.owns_provider(sc.provider_id) or private.is_admin())
  order by sc.discount_pct desc, o.name;
$$;
grant execute on function public.paquetes_del_servicio(uuid) to anon, authenticated;
