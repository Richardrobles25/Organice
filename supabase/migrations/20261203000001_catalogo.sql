-- Bloque B1 · RF-062 y RF-063: catálogo de servicios y precios del proveedor.
--
-- - Servicio publicado = `services.active` (lo que ya usan la búsqueda y las reservas); borrador =
--   inactivo. Un borrador nunca se ve en público.
-- - Tipo: "principal" (salón, banquete…) o "extra" (DJ, meseros…), para agruparlos en el catálogo.
-- - Anticipo por servicio (opcional): si el servicio no tiene el suyo, usa el del negocio
--   (`providers.deposit_pct` y `requires_deposit_to_book`, del contrato `get_provider_public`).
--   Regla de CLAUDE.md: 20 % a 50 %; el mínimo de $500 se aplica al calcular el anticipo.
-- - Tarifas: días de la semana y meses en listas, para "lun a jue" o "temporada alta (nov y dic)"
--   que se repiten cada año. Las columnas viejas (`weekday`, `season_start`, `season_end`) siguen
--   ahí para no romper lo que ya las lee.
-- - Cada servicio nuevo tiene su propio espacio (`resources`) para poder apartarse y aparecer en la
--   búsqueda. Paquetes que comparten espacios y cantidades (sillas, mesas): mejora siguiente.

alter table public.services
  add column kind text not null default 'principal' check (kind in ('principal', 'extra')),
  add column deposit_pct int check (deposit_pct between 20 and 50),
  add column requires_deposit boolean;

comment on column public.services.deposit_pct is
  'Anticipo del servicio (20 a 50 %). Vacío = usa el del negocio (providers.deposit_pct).';

alter table public.prices
  add column season_name text,
  add column season_months int[] check (season_months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]),
  add column weekdays int[] check (weekdays <@ array[0,1,2,3,4,5,6]);

comment on column public.prices.weekdays is 'Días que aplica (0 = domingo … 6 = sábado). Vacío = todos.';
comment on column public.prices.season_months is 'Meses que aplica (1 a 12), cada año. Vacío = todo el año.';

grant select (kind, deposit_pct, requires_deposit) on public.services to anon, authenticated;
grant select (season_name, season_months, weekdays) on public.prices to anon, authenticated;

-- Un borrador no es público (antes bastaba con que el negocio estuviera aprobado).
create or replace function private.service_is_public(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.services x join public.providers p on p.id = x.provider_id
                 where x.id = s and x.active and p.status = 'aprobado')
$$;

-- Guarda un servicio completo en una sola operación: datos, tarifas y su espacio.
-- p_servicio vacío = nuevo. Devuelve el id del servicio.
--
-- p_datos: { "nombre", "descripcion", "categoria" (slug), "tipo" ("principal"|"extra"),
--   "capacidad_max", "duracion_horas", "incluye": [texto], "anticipo_pct" (20-50 o null),
--   "exige_anticipo" (bool o null), "publicar" (bool),
--   "tarifas": [{ "temporada": texto|null, "meses": [1..12]|null, "dias": [0..6]|null,
--                 "unidad": "fijo"|"persona"|"hora"|"dia", "monto": número }] }
create function public.guardar_servicio(p_servicio uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  negocio uuid;
  servicio uuid := p_servicio;
  categoria uuid;
  nombre text := trim(coalesce(p_datos ->> 'nombre', ''));
  tipo text := coalesce(p_datos ->> 'tipo', 'principal');
  publicar boolean := coalesce((p_datos ->> 'publicar')::boolean, false);
  pct int := nullif(p_datos ->> 'anticipo_pct', '')::int;
  tarifa jsonb;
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
    active = publicar
  where id = servicio;

  -- Tarifas: se reemplazan todas.
  delete from public.prices where service_id = servicio;
  for tarifa in select * from jsonb_array_elements(coalesce(nullif(p_datos -> 'tarifas', 'null'::jsonb), '[]'::jsonb)) loop
    monto := (tarifa ->> 'monto')::numeric;
    if monto is null or monto <= 0 then
      raise exception 'Cada tarifa necesita un precio mayor a cero' using errcode = '22023';
    end if;
    insert into public.prices (service_id, unit, amount, season_name, season_months, weekdays)
    values (servicio, coalesce(tarifa ->> 'unidad', 'fijo'), monto,
            nullif(trim(coalesce(tarifa ->> 'temporada', '')), ''),
            nullif(array(select jsonb_array_elements_text(coalesce(nullif(tarifa -> 'meses', 'null'::jsonb), '[]'::jsonb))::int), '{}'),
            nullif(array(select jsonb_array_elements_text(coalesce(nullif(tarifa -> 'dias', 'null'::jsonb), '[]'::jsonb))::int), '{}'));
  end loop;

  -- Su propio espacio, para apartarse y aparecer en la búsqueda.
  if not exists (select 1 from public.service_resources where service_id = servicio) then
    with r as (
      insert into public.resources (provider_id, name) values (negocio, nombre) returning id
    )
    insert into public.service_resources (service_id, resource_id) select servicio, id from r;
  end if;

  return servicio;
end;
$$;

revoke execute on function public.guardar_servicio(uuid, jsonb) from public;
grant execute on function public.guardar_servicio(uuid, jsonb) to authenticated;

-- El catálogo del negocio de quien está dentro (borradores incluidos), con su precio "desde",
-- su foto principal y su anticipo efectivo.
create function public.mi_catalogo()
returns table (id uuid, name text, description text, kind text, categoria text, active boolean,
  capacity_max int, duration_min int, included_items text[], deposit_pct int,
  requires_deposit boolean, deposit_pct_efectivo int, requires_deposit_efectivo boolean,
  price_from numeric, price_unit text, foto text, tarifas jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.description, s.kind, c.slug, s.active, s.capacity_max, s.duration_min,
         s.included_items, s.deposit_pct, s.requires_deposit,
         coalesce(s.deposit_pct, p.deposit_pct), coalesce(s.requires_deposit, p.requires_deposit_to_book),
         precio.amount, precio.unit,
         (select m.url from public.media m where m.service_id = s.id
           order by m.is_main desc, m.position, m.created_at limit 1),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'temporada', pr.season_name, 'meses', pr.season_months, 'dias', pr.weekdays,
                     'unidad', pr.unit, 'monto', pr.amount)
                     order by pr.season_months is not null, pr.amount, pr.id)
                   from public.prices pr where pr.service_id = s.id), '[]'::jsonb)
  from public.services s
  join public.providers p on p.id = s.provider_id
  join public.categories c on c.id = s.category_id
  left join lateral (
    select pr.amount, pr.unit from public.prices pr where pr.service_id = s.id
    order by pr.amount limit 1
  ) precio on true
  where p.owner_id = (select auth.uid())
  order by s.kind, s.created_at
$$;

revoke execute on function public.mi_catalogo() from public;
grant execute on function public.mi_catalogo() to authenticated;
