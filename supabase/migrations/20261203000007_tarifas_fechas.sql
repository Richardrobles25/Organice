-- Bloque B1 · RF-062: tarifas con fechas especiales (decisión de Ricardo, 02/12/2026).
--
-- Cada servicio tiene un **precio normal** (sin fechas ni días) y **excepciones**: un rango de
-- fechas (Semana Santa, 14 de febrero, diciembre), que puede repetirse cada año, y/o ciertos días
-- de la semana (fines de semana). Sustituye las temporadas fijas por meses (`season_months`).
--
-- Precio de una fecha (`precio_de_fecha`): gana la tarifa más específica que le aplique.
--   1. Una con fechas le gana a una sin fechas; entre dos con fechas, gana el rango más corto.
--   2. Con lo anterior igual, una con días de la semana le gana a una sin días.
--   3. Si aún empatan, la más cara.
-- Track A la usa al calcular el total de una reserva (create_booking).
--
-- La comisión y la tarifa de servicio viven en `app_settings`, que solo lee administración;
-- `mis_cuotas()` le dice al proveedor las que le tocan para mostrarle cuánto le queda.

alter table public.prices add column season_yearly boolean not null default false;
comment on column public.prices.season_yearly is
  'Las fechas season_start a season_end se repiten cada año (se compara mes y día; el rango puede cruzar el fin de año).';
grant select (season_yearly) on public.prices to anon, authenticated;

-- Las tarifas por meses pasan a fechas que se repiten cada año.
update public.prices
set season_start = make_date(2026, (select min(m) from unnest(season_months) m), 1),
    season_end = (make_date(2026, (select max(m) from unnest(season_months) m), 1)
                  + interval '1 month - 1 day')::date,
    season_yearly = true
where season_months is not null and season_start is null;

alter table public.prices drop column season_months;
alter table public.prices add constraint prices_fechas_check check (
  (season_start is null) = (season_end is null) and (season_end is null or season_end >= season_start));


CREATE OR REPLACE FUNCTION public.guardar_servicio(p_servicio uuid, p_datos jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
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
 RETURNS TABLE(id uuid, name text, description text, kind text, categoria text, active boolean, capacity_max integer, duration_min integer, included_items text[], deposit_pct integer, requires_deposit boolean, deposit_pct_efectivo integer, requires_deposit_efectivo boolean, price_from numeric, price_unit text, foto text, tarifas jsonb, estado text, place text, permit_answers jsonb, created_at timestamp with time zone)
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
         s.place, s.permit_answers, s.created_at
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

-- ¿La tarifa aplica en esa fecha? (las fechas que se repiten comparan mes y día)
create function private.tarifa_aplica(pr public.prices, p_fecha date)
returns boolean language sql immutable set search_path = '' as $$
  select (pr.weekdays is null or extract(dow from p_fecha)::int = any (pr.weekdays))
     and (pr.season_start is null
          or (not pr.season_yearly and p_fecha between pr.season_start and pr.season_end)
          or (pr.season_yearly and (
                case when to_char(pr.season_start, 'MMDD') <= to_char(pr.season_end, 'MMDD')
                  then to_char(p_fecha, 'MMDD') between to_char(pr.season_start, 'MMDD')
                                                    and to_char(pr.season_end, 'MMDD')
                  else to_char(p_fecha, 'MMDD') >= to_char(pr.season_start, 'MMDD')
                    or to_char(p_fecha, 'MMDD') <= to_char(pr.season_end, 'MMDD')
                end)));
$$;

create function public.precio_de_fecha(p_servicio uuid, p_fecha date)
returns table (monto numeric, unidad text, tarifa text)
language sql stable security invoker set search_path = '' as $$
  select pr.amount, pr.unit, coalesce(pr.season_name, 'Precio normal')
  from public.prices pr
  where pr.service_id = p_servicio and private.tarifa_aplica(pr, p_fecha)
  order by pr.season_start is null, (pr.season_end - pr.season_start), pr.weekdays is null,
           pr.amount desc
  limit 1;
$$;
grant execute on function private.tarifa_aplica(public.prices, date) to anon, authenticated;
grant execute on function public.precio_de_fecha(uuid, date) to anon, authenticated;

-- Lo que le cobra ORGANICE al proveedor y lo que paga el cliente encima (RF-095).
create function public.mis_cuotas()
returns table (comision numeric, tarifa_servicio numeric, tarifa_servicio_activa boolean)
language sql stable security definer set search_path = '' as $$
  select case
           when p.is_founder then 0
           when exists (select 1 from public.subscriptions su
                        where su.provider_id = p.id and su.plan = 'premium' and su.status = 'activa')
             then (select value #>> '{}' from public.app_settings where key = 'comision_premium')::numeric
           else (select value #>> '{}' from public.app_settings where key = 'comision_gratuito')::numeric
         end,
         (select (value ->> 'porcentaje')::numeric from public.app_settings where key = 'tarifa_servicio'),
         (select (value ->> 'activa')::boolean from public.app_settings where key = 'tarifa_servicio')
  from public.providers p
  where p.owner_id = auth.uid();
$$;
revoke execute on function public.mis_cuotas() from public, anon;
grant execute on function public.mis_cuotas() to authenticated;
