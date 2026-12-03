-- Bloque B1 · RF-057, RF-062 y RF-085: permisos por categoría de servicio (nivel 2 del alta).
--
-- - `permit_requirements`: la lista de documentos legales por categoría, editable por
--   administración (obligatorio u opcional, pregunta de sí o no que lo activa, si va por lugar y
--   en qué estado o municipio aplica). Se carga con la propuesta de RF-062; hay que confirmarla con
--   un abogado y con el Ayuntamiento de Tepic.
-- - `provider_permits`: lo que sube cada proveedor. Un permiso sirve para todos sus servicios de esa
--   categoría; los que van "por lugar" (licencia de un salón) sirven para los servicios del mismo
--   lugar (`services.place`).
-- - Un servicio se publica (`services.active`) solo con sus permisos obligatorios aprobados. Si
--   pidió publicar y falta aprobar alguno, queda "en revisión" (`publish_requested`) y se publica
--   solo cuando administración lo aprueba.
-- - Los archivos van al cubo privado: `proveedores/<negocio>/documentos/permisos/…`.

create table public.permit_requirements (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories on delete cascade,
  code text not null,
  name text not null,
  issuer text,
  required boolean not null default true,
  question_key text,
  question text,
  per_location boolean not null default false,
  state text,
  municipality text,
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category_id, code),
  check ((question_key is null) = (question is null))
);
comment on table public.permit_requirements is
  'Documentos legales por categoría de servicio (RF-062). Editable por administración.';

create table public.provider_permits (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers on delete cascade,
  requirement_id uuid not null references public.permit_requirements on delete cascade,
  place text not null default '',
  file_path text not null,
  file_name text,
  size_bytes integer check (size_bytes is null or size_bytes between 0 and 10485760),
  status text not null default 'en_revision' check (status in ('en_revision', 'aprobado', 'correcciones')),
  notes text,
  reviewed_by uuid references public.profiles,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, requirement_id, place)
);

alter table public.services
  add column permit_answers jsonb not null default '{}',
  add column place text,
  add column publish_requested boolean not null default false;
comment on column public.services.place is
  'Lugar del servicio (para salones): los permisos "por lugar" se comparten entre servicios del mismo lugar';
grant select (permit_answers, place, publish_requested) on public.services to anon, authenticated;

create trigger permit_requirements_updated_at before update on public.permit_requirements
  for each row execute function public.set_updated_at();
create trigger provider_permits_updated_at before update on public.provider_permits
  for each row execute function public.set_updated_at();

-- RLS: la lista la leen todos; la edita administración. Los permisos los ve su dueño y
-- administración; se escriben solo con las funciones de abajo (o administración).
alter table public.permit_requirements enable row level security;
alter table public.provider_permits enable row level security;
grant select on public.permit_requirements to anon, authenticated;
create policy permit_requirements_ver on public.permit_requirements for select to anon, authenticated
  using (active or (select private.is_admin()));
grant insert, update, delete on public.permit_requirements to authenticated;
create policy permit_requirements_admin on public.permit_requirements for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
grant select on public.provider_permits to authenticated;
create policy provider_permits_ver on public.provider_permits for select to authenticated
  using (private.owns_provider(provider_id) or (select private.is_admin()));
grant update (status, notes, reviewed_by, reviewed_at) on public.provider_permits to authenticated;
create policy provider_permits_revisar on public.provider_permits for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ============================================================ reglas
-- Requisitos que le tocan a un servicio: su categoría, sus respuestas y la ubicación del negocio.
create function private.requisitos_aplicables(p_servicio uuid)
returns table (requisito uuid, obligatorio boolean, lugar text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.required, case when r.per_location then coalesce(s.place, '') else '' end
  from public.services s
  join public.providers p on p.id = s.provider_id
  join public.permit_requirements r on r.category_id = s.category_id and r.active
  where s.id = p_servicio
    and (r.question_key is null or coalesce((s.permit_answers ->> r.question_key)::boolean, false))
    and (r.state is null or r.state = p.state)
    and (r.municipality is null or r.municipality = p.municipality);
$$;

-- Obligatorios sin ningún archivo subido.
create function private.permisos_faltantes(p_servicio uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from private.requisitos_aplicables(p_servicio) a
  join public.services s on s.id = p_servicio
  where a.obligatorio and not exists (
    select 1 from public.provider_permits pp
    where pp.provider_id = s.provider_id and pp.requirement_id = a.requisito and pp.place = a.lugar);
$$;

-- ¿Tiene aprobados todos sus obligatorios?
create function private.servicio_cumple(p_servicio uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from private.requisitos_aplicables(p_servicio) a
    join public.services s on s.id = p_servicio
    where a.obligatorio and not exists (
      select 1 from public.provider_permits pp
      where pp.provider_id = s.provider_id and pp.requirement_id = a.requisito
        and pp.place = a.lugar and pp.status = 'aprobado'));
$$;

-- Al aprobar un permiso, se publican los servicios que lo esperaban y ya cumplen.
create function private.publicar_pendientes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'aprobado' and old.status is distinct from 'aprobado' then
    update public.services s set active = true, publish_requested = false
     where s.provider_id = new.provider_id and s.publish_requested and private.servicio_cumple(s.id);
  end if;
  return new;
end;
$$;
create trigger provider_permits_publicar after update of status on public.provider_permits
  for each row execute function private.publicar_pendientes();

-- ============================================================ funciones de la app
-- Lo que pide un servicio (paso 4 del asistente), con lo que ya subió el proveedor.
create function public.requisitos_servicio(p_servicio uuid)
returns table (id uuid, codigo text, nombre text, emisor text, obligatorio boolean,
  por_lugar boolean, pregunta_clave text, permiso uuid, ruta text, archivo text, estado text, nota text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.code, r.name, r.issuer, r.required, r.per_location, r.question_key,
         pp.id, pp.file_path, pp.file_name, pp.status, pp.notes
  from public.services s
  join private.requisitos_aplicables(s.id) a on true
  join public.permit_requirements r on r.id = a.requisito
  left join public.provider_permits pp
    on pp.provider_id = s.provider_id and pp.requirement_id = r.id and pp.place = a.lugar
  where s.id = p_servicio and private.owns_provider(s.provider_id)
  order by r.required desc, r.position, r.name;
$$;

-- Las preguntas de sí o no de una categoría.
create function public.preguntas_categoria(p_categoria text)
returns table (clave text, texto text)
language sql stable security definer set search_path = '' as $$
  select distinct on (r.question_key) r.question_key, r.question
  from public.permit_requirements r join public.categories c on c.id = r.category_id
  where c.slug = p_categoria and r.active and r.question_key is not null
  order by r.question_key, r.position;
$$;

-- Los lugares que ya usan los servicios del negocio (para reutilizar sus permisos).
create function public.mis_lugares() returns setof text
language sql stable security definer set search_path = '' as $$
  select distinct s.place from public.services s join public.providers p on p.id = s.provider_id
  where p.owner_id = (select auth.uid()) and s.place is not null order by 1;
$$;

-- Registra un permiso ya subido; si reemplaza otro, devuelve su ruta para borrarlo del cubo.
create function public.guardar_permiso(p_servicio uuid, p_requisito uuid, p_ruta text,
  p_nombre text, p_tamano integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  negocio uuid;
  lugar text;
  anterior text;
begin
  select s.provider_id into negocio from public.services s where s.id = p_servicio;
  if negocio is null or not private.owns_provider(negocio) then
    raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
  end if;
  select a.lugar into lugar from private.requisitos_aplicables(p_servicio) a where a.requisito = p_requisito;
  if lugar is null then
    raise exception 'Ese documento no se pide para este servicio' using errcode = '22023';
  end if;
  if p_ruta is null or p_ruta not like 'proveedores/' || negocio || '/documentos/permisos/%' then
    raise exception 'El archivo no está en la carpeta de tu negocio' using errcode = '42501';
  end if;
  select file_path into anterior from public.provider_permits
   where provider_id = negocio and requirement_id = p_requisito and place = lugar;
  insert into public.provider_permits (provider_id, requirement_id, place, file_path, file_name, size_bytes)
  values (negocio, p_requisito, lugar, p_ruta, left(coalesce(p_nombre, ''), 200), p_tamano)
  on conflict (provider_id, requirement_id, place) do update
    set file_path = excluded.file_path, file_name = excluded.file_name, size_bytes = excluded.size_bytes,
        status = 'en_revision', notes = null, reviewed_by = null, reviewed_at = null;
  return anterior;
end;
$$;

-- Quita un permiso que aún no está aprobado. Devuelve su ruta para borrarlo del cubo.
create function public.quitar_permiso(p_servicio uuid, p_requisito uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  negocio uuid;
  lugar text;
  ruta text;
begin
  select s.provider_id into negocio from public.services s where s.id = p_servicio;
  if negocio is null or not private.owns_provider(negocio) then
    raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
  end if;
  select a.lugar into lugar from private.requisitos_aplicables(p_servicio) a where a.requisito = p_requisito;
  delete from public.provider_permits
   where provider_id = negocio and requirement_id = p_requisito and place = coalesce(lugar, '')
     and status <> 'aprobado'
  returning file_path into ruta;
  return ruta;
end;
$$;

-- guardar_servicio: misma lógica que 20261203000001, más respuestas, lugar y la regla de publicación.
create or replace function public.guardar_servicio(p_servicio uuid, p_datos jsonb) returns uuid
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
$$;

-- mi_catalogo devuelve también el estado (publicado, en revisión, borrador), el lugar y las respuestas.
drop function public.mi_catalogo();
create function public.mi_catalogo()
returns table (id uuid, name text, description text, kind text, categoria text, active boolean,
  capacity_max int, duration_min int, included_items text[], deposit_pct int,
  requires_deposit boolean, deposit_pct_efectivo int, requires_deposit_efectivo boolean,
  price_from numeric, price_unit text, foto text, tarifas jsonb, estado text, place text,
  permit_answers jsonb, created_at timestamptz)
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
$$;

revoke execute on function public.mi_catalogo() from public;
grant execute on function public.mi_catalogo() to authenticated;

revoke execute on function private.requisitos_aplicables(uuid), private.permisos_faltantes(uuid),
  private.servicio_cumple(uuid) from public;
revoke execute on function public.requisitos_servicio(uuid), public.preguntas_categoria(text),
  public.mis_lugares(), public.guardar_permiso(uuid, uuid, text, text, integer),
  public.quitar_permiso(uuid, uuid) from public;
grant execute on function public.requisitos_servicio(uuid), public.mis_lugares(),
  public.guardar_permiso(uuid, uuid, text, text, integer), public.quitar_permiso(uuid, uuid) to authenticated;
grant execute on function public.preguntas_categoria(text) to anon, authenticated;

-- ============================================================ lista inicial (RF-062)
insert into public.permit_requirements (category_id, code, name, issuer, required, question_key, question, per_location, position)
select c.id, v.code, v.name, v.issuer, v.required, v.qk, v.q, v.lugar, v.pos
from (values
  ('salones', 'licencia_funcionamiento', 'Licencia de funcionamiento municipal', 'Ayuntamiento', true, null, null, true, 1),
  ('salones', 'proteccion_civil', 'Dictamen o visto bueno de Protección Civil, con el aforo', 'Protección Civil municipal', true, null, null, true, 2),
  ('salones', 'seguro_rc', 'Seguro de responsabilidad civil', 'Aseguradora · obligatorio si Protección Civil lo pide por el aforo', false, null, null, true, 3),
  ('salones', 'licencia_alcoholes', 'Licencia de alcoholes', 'Ayuntamiento o Estado', true, 'alcohol', '¿Vendes o sirves bebidas alcohólicas?', true, 4),
  ('catering', 'aviso_sanitario', 'Aviso de funcionamiento sanitario', 'COFEPRIS (Digipris) o Secretaría de Salud de Nayarit', true, null, null, false, 1),
  ('catering', 'curso_nom251', 'Constancia del curso de manejo higiénico de alimentos (NOM-251)', 'En algunos estados es obligatoria para quien prepara alimentos', false, null, null, false, 2),
  ('catering', 'distintivo_h', 'Distintivo H', 'Secretaría de Turismo', false, null, null, false, 3),
  ('catering', 'licencia_local', 'Licencia de funcionamiento del local', 'Ayuntamiento', true, 'local_propio', '¿Cocinas en un local propio?', false, 4),
  ('catering', 'licencia_alcoholes', 'Licencia de alcoholes', 'Ayuntamiento o Estado', true, 'alcohol', '¿Vendes o sirves bebidas alcohólicas?', false, 5),
  ('pasteleria', 'aviso_sanitario', 'Aviso de funcionamiento sanitario', 'COFEPRIS (Digipris) o Secretaría de Salud de Nayarit', true, null, null, false, 1),
  ('pasteleria', 'curso_nom251', 'Constancia del curso de manejo higiénico de alimentos (NOM-251)', 'Curso en línea o presencial', false, null, null, false, 2),
  ('pasteleria', 'licencia_local', 'Licencia de funcionamiento', 'Ayuntamiento', true, 'local_publico', '¿Tienes local o venta al público?', false, 3),
  ('espectaculos', 'seguro_rc', 'Seguro de responsabilidad civil', 'Aseguradora', false, null, null, false, 1),
  ('espectaculos', 'permiso_sedena', 'Permiso de la Defensa (SEDENA) de quien maneja la pirotecnia', 'Secretaría de la Defensa', true, 'pirotecnia', '¿Usas pirotecnia o efectos especiales?', false, 2),
  ('espectaculos', 'pc_pirotecnia', 'Visto bueno de Protección Civil para la pirotecnia', 'Protección Civil municipal', true, 'pirotecnia', '¿Usas pirotecnia o efectos especiales?', false, 3),
  ('espectaculos', 'pc_juegos', 'Visto bueno de Protección Civil de los juegos', 'Protección Civil municipal', true, 'juegos', '¿Rentas juegos inflables o mecánicos?', false, 4),
  ('espectaculos', 'seguro_terceros', 'Seguro de daños a terceros', 'Aseguradora', true, 'juegos', '¿Rentas juegos inflables o mecánicos?', false, 5),
  ('mobiliario', 'seguro_rc', 'Seguro de responsabilidad civil', 'Aseguradora', false, null, null, false, 1),
  ('decoracion', 'pc_fuego', 'Visto bueno de Protección Civil', 'Protección Civil municipal', true, 'fuego', '¿Usas chisperos, pirotecnia fría o fuego?', false, 1),
  ('fotografia', 'registro_afac', 'Registro del dron ante la AFAC (NOM-107-SCT3-2019)', 'Agencia Federal de Aviación Civil', true, 'dron', '¿Usas dron de más de 250 g?', false, 1)
) as v(slug, code, name, issuer, required, qk, q, lugar, pos)
join public.categories c on c.slug = v.slug and c.parent_id is null;
