-- Pieza 1.11 · RF-122, RF-123, RF-124 y RF-008: roles del equipo interno (decisión de Ricardo y
-- Nicolás del 04/12/2026).
--
-- El rol único `admin` se divide en `dueno` (Ricardo y Nicolás), `soporte` y `finanzas`. Cada rol es
-- una lista de permisos (`role_permissions`) y cada regla de acceso o función del equipo revisa un
-- permiso con `private.tiene_permiso`, que además exige:
--   - que la persona esté activa en el equipo (`staff_members`), y
--   - que haya entrado con verificación en dos pasos (`aal2` en su sesión).
-- Los cambios delicados (equipo, comisiones) piden además haber escrito el código hace poco
-- (`private.codigo_reciente`).
--
-- Las cuentas del equipo llegan solo por invitación de un dueño (`staff_invitations`); el rol de
-- dueño no se da desde la app, solo con SQL. Las cuentas del equipo no abren negocio ni eventos.
-- Toda acción del equipo queda en `audit_logs` con los roles que tenía (`actor_roles`).

-- ============================================================ Roles
alter table public.user_roles drop constraint user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('usuario', 'proveedor', 'admin', 'dueno', 'soporte', 'finanzas'));

create table public.role_permissions (
  role text not null check (role in ('dueno', 'soporte', 'finanzas')),
  permission text not null,
  -- Si cambia algo (las cuentas "solo lectura" no lo tienen).
  escritura boolean not null default false,
  primary key (role, permission)
);
comment on table public.role_permissions is
  'Permisos de cada rol del equipo interno (RF-122). Solo se cambia con una migración.';
alter table public.role_permissions enable row level security;
grant select on public.role_permissions to authenticated;
create policy role_permissions_ver on public.role_permissions for select to authenticated using (true);

insert into public.role_permissions (role, permission, escritura)
select r.role, p.permission, p.escritura
from (values
  -- permiso,                 escritura, dueño, soporte, finanzas
  ('gestionar_equipo',         true,  true,  false, false),
  ('configurar',               true,  true,  false, false),
  ('bloquear',                 true,  true,  false, false),
  ('ver_bitacora',             false, true,  false, false),
  ('ver_bitacora_dinero',      false, true,  false, true),
  ('aprobar_negocios',         true,  true,  true,  false),
  ('atender_clientes',         false, true,  true,  false),
  ('leer_disputas',            false, true,  true,  false),
  ('moderar',                  true,  true,  true,  false),
  ('editar_contenido',         true,  true,  true,  false),
  ('suspender',                true,  true,  true,  false),
  ('solicitar_reembolsos',     true,  true,  true,  false),
  ('ver_dinero',               false, true,  false, true),
  ('reembolsar',               true,  true,  false, true),
  ('multar',                   true,  true,  false, true),
  ('cupones',                  true,  true,  false, true)
) as p(permission, escritura, dueno, soporte, finanzas)
cross join lateral (values ('dueno', p.dueno), ('soporte', p.soporte), ('finanzas', p.finanzas))
  as r(role, tiene)
where r.tiene;

-- ============================================================ Equipo e invitaciones
create table public.staff_members (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  status text not null default 'activo' check (status in ('activo', 'suspendido')),
  read_only boolean not null default false,
  invited_by uuid references public.profiles (id),
  joined_at timestamptz not null default now(),
  suspended_at timestamptz,
  suspended_reason text
);
comment on table public.staff_members is
  'Quién es del equipo interno y si está activo (RF-122, RF-123). Se escribe solo con funciones.';
alter table public.staff_members enable row level security;
-- Sin grant: se lee con mis_permisos() y equipo_lista().

create table public.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  full_name text,
  roles text[] not null check (roles <@ array['soporte', 'finanzas'] and cardinality(roles) > 0),
  read_only boolean not null default false,
  invited_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id),
  revoked_at timestamptz
);
comment on table public.staff_invitations is
  'Invitaciones al equipo (RF-123). El correo lo manda Supabase Auth; se acepta con la sesión de ese correo.';
create unique index staff_invitations_una_pendiente on public.staff_invitations (email)
  where accepted_at is null and revoked_at is null;
alter table public.staff_invitations enable row level security;
-- Sin grant: se lee con equipo_invitaciones().

-- Quien ya era `admin` pasa a dueño para no quedarse sin nadie que administre. Al pasarlo a la nube:
-- primero se crean las dos cuentas de dueño y hasta después se le quita a la cuenta anterior.
insert into public.user_roles (profile_id, role)
select profile_id, 'dueno' from public.user_roles where role = 'admin'
on conflict do nothing;
insert into public.staff_members (profile_id)
select profile_id from public.user_roles where role = 'admin'
on conflict do nothing;
delete from public.user_roles where role = 'admin';

alter table public.user_roles drop constraint user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('usuario', 'proveedor', 'dueno', 'soporte', 'finanzas'));

-- ============================================================ Revisar permisos
-- ¿La cuenta es del equipo (activa o no)?
create function private.es_del_equipo(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff_members where profile_id = p_cuenta)
$$;

-- ¿La sesión entró con verificación en dos pasos?
create function private.con_dos_pasos() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- ¿Escribió su código de dos pasos en los últimos minutos? (para los cambios delicados)
create function private.codigo_reciente(p_minutos int default 10) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
    where a ->> 'method' = 'totp'
      and to_timestamp((a ->> 'timestamp')::double precision) > now() - make_interval(mins => p_minutos))
$$;

-- El permiso que revisan las reglas de acceso y las funciones del equipo.
create function private.tiene_permiso(p_permiso text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.con_dos_pasos() and exists (
    select 1
    from public.staff_members m
    join public.user_roles ur on ur.profile_id = m.profile_id
    join public.role_permissions rp on rp.role = ur.role
    where m.profile_id = (select auth.uid())
      and m.status = 'activo'
      and rp.permission = p_permiso
      and (not m.read_only or not rp.escritura or ur.role = 'dueno'))
$$;

-- Igual que tiene_permiso, pero con un error que la app sabe leer.
--   42501: no es del equipo o su rol no lo permite.
--   ER2FA: le falta escribir su código de dos pasos (o volver a escribirlo, si p_reciente).
create function private.exigir(p_permiso text, p_reciente boolean default false) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.staff_members
                 where profile_id = (select auth.uid()) and status = 'activo') then
    raise exception 'Solo el equipo de ORGANICE' using errcode = '42501';
  end if;
  if not private.con_dos_pasos() then
    raise exception 'Escribe tu código de verificación' using errcode = 'ER2FA';
  end if;
  if not private.tiene_permiso(p_permiso) then
    raise exception 'Tu rol no permite esto' using errcode = '42501';
  end if;
  if p_reciente and not private.codigo_reciente() then
    raise exception 'Vuelve a escribir tu código de verificación para hacer este cambio'
      using errcode = 'ER2FA';
  end if;
end;
$$;

grant execute on function private.tiene_permiso(text), private.codigo_reciente(int),
  private.con_dos_pasos() to authenticated;

-- ============================================================ Reglas de acceso
-- Cada regla que decía "o es admin" pasa a "o tiene este permiso". La lista cubre las 68; si falta
-- una, la migración falla.
do $$
declare
  r record;
  nuevo_using text;
  nuevo_check text;
  sentencia text;
begin
  create temp table mapa (politica text primary key, permiso text not null) on commit drop;
  insert into mapa values
    -- Negocios y catálogo sin publicar: Soporte los revisa (RF-085)
    ('providers_ver', 'aprobar_negocios'), ('provider_documents_ver', 'aprobar_negocios'),
    ('provider_permits_ver', 'aprobar_negocios'), ('provider_permits_revisar', 'aprobar_negocios'),
    ('permit_requirements_ver', 'aprobar_negocios'), ('provider_categories_ver', 'aprobar_negocios'),
    ('provider_contacts_ver', 'aprobar_negocios'), ('services_ver', 'aprobar_negocios'),
    ('prices_ver', 'aprobar_negocios'), ('resources_ver', 'aprobar_negocios'),
    ('service_addons_ver', 'aprobar_negocios'), ('service_amenities_ver', 'aprobar_negocios'),
    ('service_combos_ver', 'aprobar_negocios'), ('service_resources_ver', 'aprobar_negocios'),
    ('shifts_ver', 'aprobar_negocios'), ('visit_hours_ver', 'aprobar_negocios'),
    ('visit_questions_ver', 'aprobar_negocios'), ('availability_ver', 'aprobar_negocios'),
    ('privado_leer', 'aprobar_negocios'),
    -- Contenido de la plataforma (RF-062, RF-096, RF-098)
    ('amenities_admin', 'editar_contenido'), ('banners_admin', 'editar_contenido'),
    ('categories_admin', 'editar_contenido'), ('event_templates_admin', 'editar_contenido'),
    ('invitation_templates_admin', 'editar_contenido'),
    ('notification_templates_admin', 'editar_contenido'),
    ('permit_requirements_admin', 'editar_contenido'),
    -- Atención a clientes, sin dinero (RF-082, RF-083)
    ('profiles_ver', 'atender_clientes'), ('user_roles_ver', 'atender_clientes'),
    ('consents_ver', 'atender_clientes'), ('privacy_requests_ver', 'atender_clientes'),
    ('activity_events_ver', 'atender_clientes'), ('events_ver', 'atender_clientes'),
    ('event_items_ver', 'atender_clientes'), ('event_tasks_ver', 'atender_clientes'),
    ('guests_ver', 'atender_clientes'), ('invitations_ver', 'atender_clientes'),
    ('invitation_sends_ver', 'atender_clientes'), ('floor_plans_ver', 'atender_clientes'),
    ('quote_requests_ver', 'atender_clientes'), ('visits_ver', 'atender_clientes'),
    ('resource_slots_ver', 'atender_clientes'), ('booking_changes_ver', 'atender_clientes'),
    ('calendar_connections_ver', 'atender_clientes'), ('user_sanctions_ver', 'atender_clientes'),
    -- Moderación (RF-093, RF-094)
    ('reviews_ver', 'moderar'), ('review_reports_ver', 'moderar'),
    ('client_reviews_ver', 'moderar'), ('media_ver', 'moderar'),
    -- Disputas (RF-088)
    ('disputes_ver', 'leer_disputas'), ('dispute_evidence_ver', 'leer_disputas'),
    -- Suspensiones (RF-084)
    ('user_sanctions_admin', 'suspender'),
    -- Dinero: reservas con montos, pagos, facturas, multas (RF-087, RF-089 a RF-091)
    ('bookings_ver', 'ver_dinero'), ('booking_addons_ver', 'ver_dinero'),
    ('payments_ver', 'ver_dinero'), ('payouts_ver', 'ver_dinero'), ('invoices_ver', 'ver_dinero'),
    ('provider_billing_ver', 'ver_dinero'), ('billing_profiles_ver', 'ver_dinero'),
    ('provider_penalties_ver', 'ver_dinero'), ('claims_ver', 'ver_dinero'),
    ('coupon_redemptions_ver', 'ver_dinero'), ('subscriptions_ver', 'ver_dinero'),
    ('provider_contracts_ver', 'ver_dinero'),
    ('coupons_admin', 'cupones'),
    -- Configuración e integraciones (RF-095, RF-117, RF-118)
    ('app_settings_admin', 'configurar'), ('api_keys_ver', 'configurar'),
    ('webhooks_ver', 'configurar'),
    -- Bitácora (RF-124)
    ('audit_logs_ver', 'ver_bitacora');

  for r in
    select p.schemaname, p.tablename, p.policyname, p.qual, p.with_check, m.permiso
    from pg_policies p left join mapa m on m.politica = p.policyname
    where coalesce(p.qual, '') || coalesce(p.with_check, '') like '%private.is_admin()%'
  loop
    if r.permiso is null then
      raise exception 'La regla % de %.% no tiene permiso asignado', r.policyname, r.schemaname, r.tablename;
    end if;
    nuevo_using := replace(r.qual, 'private.is_admin()', format('private.tiene_permiso(%L::text)', r.permiso));
    nuevo_check := replace(r.with_check, 'private.is_admin()', format('private.tiene_permiso(%L::text)', r.permiso));
    sentencia := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if nuevo_using is not null then sentencia := sentencia || format(' using (%s)', nuevo_using); end if;
    if nuevo_check is not null then sentencia := sentencia || format(' with check (%s)', nuevo_check); end if;
    execute sentencia;
  end loop;
end $$;

-- Finanzas lee la configuración (comisiones y tarifa de servicio) sin cambiarla.
create policy app_settings_finanzas on public.app_settings for select to authenticated
  using ((select private.tiene_permiso('ver_dinero')));

-- ============================================================ Funciones que ya existían
-- Las que solo cambian "es admin" por un permiso.
do $$
declare
  r record;
  definicion text;
begin
  for r in
    select p.oid, x.permiso
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
    join (values ('admin_solicitudes', 'aprobar_negocios'), ('admin_negocio', 'aprobar_negocios'),
                 ('admin_revisar_negocio', 'aprobar_negocios'), ('admin_permisos', 'aprobar_negocios'),
                 ('admin_revisar_permiso', 'aprobar_negocios'),
                 ('paquetes_del_servicio', 'aprobar_negocios'),
                 ('booking_client', 'atender_clientes'),
                 ('provider_booking_commissions', 'ver_dinero'),
                 ('admin_read_conversation', 'leer_disputas')) as x(nombre, permiso)
      on x.nombre = p.proname
  loop
    definicion := pg_get_functiondef(r.oid);
    -- En las de plpgsql, el "if not es admin then error" pasa a private.exigir, que distingue
    -- "te falta el código de dos pasos" (ER2FA) de "tu rol no puede" (42501).
    definicion := regexp_replace(definicion,
      'if not private\.is_admin\(\) then\s+raise exception ''Solo administración'' using errcode = ''42501'';\s+end if;',
      format('perform private.exigir(%L);', r.permiso));
    -- En las de SQL, la condición queda dentro de la consulta.
    definicion := replace(definicion, 'private.is_admin()', format('private.tiene_permiso(%L)', r.permiso));
    execute definicion;
  end loop;
end $$;

-- Tasas internas: Soporte y Finanzas; la cuenta de pago, solo Finanzas.
create or replace function public.my_provider_internal(p_provider uuid)
returns table (cancel_rate numeric, closing_rate numeric, payment_account_id text)
language sql stable security definer set search_path = '' as $$
  select p.cancel_rate, p.closing_rate,
         case when private.owns_provider(p_provider) or private.tiene_permiso('ver_dinero')
              then p.payment_account_id end
  from public.providers p
  where p.id = p_provider
    and (private.owns_provider(p_provider) or private.tiene_permiso('aprobar_negocios')
         or private.tiene_permiso('ver_dinero'))
$$;

-- Negocios: Soporte los ve sin comisión; Finanzas y el dueño, con ella.
create or replace function public.admin_negocios()
returns table (id uuid, nombre text, municipio text, estado text, status text, dueno text,
  correo text, fundador boolean, comision numeric, comision_propia boolean, creado timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  dinero boolean := private.tiene_permiso('ver_dinero');
begin
  if not dinero then
    perform private.exigir('aprobar_negocios');
  end if;
  return query
    select p.id, p.name, p.municipality, p.state, p.status,
           trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, '')),
           u.email::text,
           case when dinero then p.is_founder end,
           case when dinero then private.comision_de(p.id) end,
           case when dinero then p.commission_rate is not null end,
           p.created_at
    from public.providers p
    left join public.profiles pr on pr.id = p.owner_id
    left join auth.users u on u.id = p.owner_id
    order by p.created_at desc;
end;
$$;

-- La comisión de un negocio solo la cambia un dueño, con su código reciente.
create or replace function public.fijar_comision(p_negocio uuid, p_tasa numeric, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  antes public.providers;
  general numeric := (select (value #>> '{}')::numeric from public.app_settings
                      where key = 'comision_gratuito');
begin
  perform private.exigir('configurar', true);
  if p_tasa is not null and (p_tasa < 0 or p_tasa > general) then
    raise exception 'La comisión va de 0 %% a la general (%)', round(general * 100, 1) || ' %'
      using errcode = '22023';
  end if;
  if p_tasa is not null and length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Escribe el motivo (por ejemplo, "fundador")' using errcode = '22023';
  end if;
  select * into antes from public.providers where id = p_negocio for update;
  if not found then
    raise exception 'No existe ese negocio' using errcode = 'P0002';
  end if;

  update public.providers
  set commission_rate = p_tasa, is_founder = p_tasa is not null
  where id = p_negocio;

  insert into public.audit_logs (actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), 'fijar_comision', 'providers', p_negocio,
          jsonb_build_object('comision', antes.commission_rate, 'fundador', antes.is_founder),
          jsonb_build_object('comision', p_tasa, 'fundador', p_tasa is not null,
                             'motivo', nullif(trim(coalesce(p_motivo, '')), '')));
end;
$$;

-- `soy_admin` se reemplaza por `mis_permisos`.
drop function public.soy_admin();

do $$
begin
  if exists (select 1 from pg_policies
             where coalesce(qual, '') || coalesce(with_check, '') like '%private.is_admin()%') then
    raise exception 'Todavía hay reglas que usan private.is_admin()';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname in ('public', 'private') and p.proname <> 'is_admin'
               and p.prosrc like '%private.is_admin()%') then
    raise exception 'Todavía hay funciones que usan private.is_admin()';
  end if;
end $$;
drop function private.is_admin();

-- ============================================================ Bitácora con los roles de quien actúa
alter table public.audit_logs add column actor_roles text[];
comment on column public.audit_logs.actor_roles is
  'Roles del equipo que tenía quien hizo la acción (RF-124). Lo llena la base.';

create function private.audit_logs_roles() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.actor_roles is null and new.actor_id is not null then
    new.actor_roles := (select array_agg(role order by role) from public.user_roles
                        where profile_id = new.actor_id and role in ('dueno', 'soporte', 'finanzas'));
  end if;
  return new;
end;
$$;
create trigger audit_logs_roles before insert on public.audit_logs
  for each row execute function private.audit_logs_roles();

-- ============================================================ Cuentas del equipo, solo para trabajar
create function private.sin_cuentas_del_equipo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- providers lleva owner_id y events user_id.
  if private.es_del_equipo(coalesce(to_jsonb(new) ->> 'owner_id', to_jsonb(new) ->> 'user_id')::uuid) then
    raise exception 'Las cuentas del equipo son solo para trabajar. Usa tu cuenta personal.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger providers_sin_equipo before insert on public.providers
  for each row execute function private.sin_cuentas_del_equipo();
create trigger events_sin_equipo before insert on public.events
  for each row execute function private.sin_cuentas_del_equipo();

-- ============================================================ Funciones para la app
-- Roles y permisos de la cuenta (vacío si no es del equipo). No pide los dos pasos: la app lo usa
-- para saber si tiene que pedir el código antes de abrir el panel.
create function public.mis_permisos()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'roles', coalesce((select jsonb_agg(ur.role order by ur.role) from public.user_roles ur
                       where ur.profile_id = m.profile_id and ur.role in ('dueno', 'soporte', 'finanzas')),
                      '[]'::jsonb),
    'permisos', coalesce((select jsonb_agg(distinct rp.permission)
                          from public.user_roles ur
                          join public.role_permissions rp on rp.role = ur.role
                          where ur.profile_id = m.profile_id
                            and (not m.read_only or not rp.escritura or ur.role = 'dueno')),
                         '[]'::jsonb),
    'estado', m.status,
    'solo_lectura', m.read_only)
  from public.staff_members m
  where m.profile_id = (select auth.uid())
$$;

-- Equipo (RF-123): solo los dueños.
create function public.equipo_lista()
returns table (id uuid, nombre text, correo text, roles text[], estado text, solo_lectura boolean,
  ingreso timestamptz, ultimo_acceso timestamptz, dos_pasos boolean, motivo text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('gestionar_equipo');
  return query
    select m.profile_id,
           trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, '')),
           u.email::text,
           (select array_agg(ur.role order by ur.role) from public.user_roles ur
            where ur.profile_id = m.profile_id and ur.role in ('dueno', 'soporte', 'finanzas')),
           m.status, m.read_only, m.joined_at, u.last_sign_in_at,
           exists (select 1 from auth.mfa_factors f where f.user_id = m.profile_id and f.status = 'verified'),
           m.suspended_reason
    from public.staff_members m
    join public.profiles pr on pr.id = m.profile_id
    left join auth.users u on u.id = m.profile_id
    order by (m.status = 'activo') desc, m.joined_at;
end;
$$;

create function public.equipo_invitaciones()
returns table (id uuid, correo text, nombre text, roles text[], solo_lectura boolean,
  invitado timestamptz, vence timestamptz, invito text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('gestionar_equipo');
  return query
    select i.id, i.email, i.full_name, i.roles, i.read_only, i.created_at, i.expires_at,
           trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, ''))
    from public.staff_invitations i
    left join public.profiles pr on pr.id = i.invited_by
    where i.accepted_at is null and i.revoked_at is null
    order by i.created_at desc;
end;
$$;

-- Revisa y guarda los roles pedidos: Soporte y/o Finanzas; "solo lectura" solo para Finanzas sola.
create function private.roles_validos(p_roles text[], p_solo_lectura boolean) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  roles text[] := (select array_agg(distinct x order by x) from unnest(p_roles) x);
begin
  if roles is null or not roles <@ array['soporte', 'finanzas'] then
    raise exception 'Elige Soporte, Finanzas o los dos' using errcode = '22023';
  end if;
  if p_solo_lectura and roles <> array['finanzas'] then
    raise exception 'Solo lectura es solo para Finanzas' using errcode = '22023';
  end if;
  return roles;
end;
$$;

-- Registra la invitación (vence en 24 horas, como el enlace del correo). El correo lo manda la
-- función de servidor `equipo` con Supabase Auth.
create function public.invitar_al_equipo(p_correo text, p_nombre text, p_roles text[],
  p_solo_lectura boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  correo text := lower(btrim(coalesce(p_correo, '')));
  roles text[];
  nueva uuid;
begin
  perform private.exigir('gestionar_equipo', true);
  roles := private.roles_validos(p_roles, p_solo_lectura);
  if correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Escribe un correo válido' using errcode = '22023';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = correo
             and (u.email_confirmed_at is not null
                  or not exists (select 1 from public.staff_invitations i where i.email = correo))) then
    raise exception 'Ese correo ya tiene cuenta en ORGANICE. Las cuentas del equipo van aparte: usa otro correo.'
      using errcode = '23505';
  end if;
  -- Una invitación pendiente por correo: la nueva reemplaza a la anterior (por ejemplo, si venció
  -- el enlace y la cuenta invitada sigue sin confirmar).
  update public.staff_invitations set revoked_at = now()
  where email = correo and accepted_at is null and revoked_at is null;

  insert into public.staff_invitations (email, full_name, roles, read_only, invited_by)
  values (correo, nullif(btrim(coalesce(p_nombre, '')), ''), roles, p_solo_lectura, auth.uid())
  returning id into nueva;

  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'invitar_al_equipo', 'staff_invitations', nueva,
          jsonb_build_object('correo', correo, 'roles', roles, 'solo_lectura', p_solo_lectura));
  return nueva;
end;
$$;

create function public.revocar_invitacion(p_invitacion uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir('gestionar_equipo');
  update public.staff_invitations set revoked_at = now()
  where id = p_invitacion and accepted_at is null and revoked_at is null;
  if not found then
    raise exception 'Esa invitación ya no está pendiente' using errcode = 'P0002';
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id)
  values (auth.uid(), 'revocar_invitacion', 'staff_invitations', p_invitacion);
end;
$$;

-- Quien recibió la invitación la acepta con su sesión, después de activar los dos pasos.
create function public.aceptar_invitacion()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  correo text := (select lower(email) from auth.users where id = yo and email_confirmed_at is not null);
  inv public.staff_invitations;
begin
  if yo is null or correo is null then
    raise exception 'Abre el enlace de tu invitación' using errcode = '42501';
  end if;
  if private.es_del_equipo(yo) then
    return public.mis_permisos();
  end if;
  select * into inv from public.staff_invitations
  where email = correo and accepted_at is null and revoked_at is null
  order by created_at desc limit 1
  for update;
  if not found then
    raise exception 'No hay una invitación pendiente para este correo' using errcode = 'P0002';
  end if;
  if inv.expires_at < now() then
    raise exception 'Tu invitación venció. Pide otra a quien te invitó.' using errcode = '22023';
  end if;
  if not private.con_dos_pasos() then
    raise exception 'Activa la verificación en dos pasos para entrar al equipo' using errcode = 'ER2FA';
  end if;
  if exists (select 1 from public.providers where owner_id = yo)
     or exists (select 1 from public.events where user_id = yo) then
    raise exception 'Esta cuenta ya tiene negocio o eventos. Las cuentas del equipo van aparte.'
      using errcode = '42501';
  end if;

  -- Cuenta solo para trabajar: sin modo cliente ni proveedor.
  delete from public.user_roles where profile_id = yo and role in ('usuario', 'proveedor');
  insert into public.user_roles (profile_id, role) select yo, unnest(inv.roles);
  insert into public.staff_members (profile_id, read_only, invited_by)
  values (yo, inv.read_only, inv.invited_by);
  update public.staff_invitations set accepted_at = now(), accepted_by = yo where id = inv.id;
  update public.profiles set full_name = coalesce(full_name, inv.full_name) where id = yo;

  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (yo, 'aceptar_invitacion', 'staff_invitations', inv.id,
          jsonb_build_object('roles', inv.roles, 'solo_lectura', inv.read_only));
  return public.mis_permisos();
end;
$$;

-- Revisa que la cuenta sea del equipo y no sea de un dueño (a los dueños solo se les cambia con SQL).
create function private.miembro_cambiable(p_cuenta uuid) returns public.staff_members
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.staff_members;
begin
  select * into m from public.staff_members where profile_id = p_cuenta;
  if not found then
    raise exception 'Esa cuenta no es del equipo' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.user_roles where profile_id = p_cuenta and role = 'dueno') then
    raise exception 'A una cuenta de dueño no se le cambia nada desde la app' using errcode = '42501';
  end if;
  return m;
end;
$$;

create function public.cambiar_roles(p_cuenta uuid, p_roles text[], p_solo_lectura boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.staff_members;
  roles text[];
  antes text[];
begin
  perform private.exigir('gestionar_equipo', true);
  m := private.miembro_cambiable(p_cuenta);
  roles := private.roles_validos(p_roles, p_solo_lectura);
  antes := (select array_agg(role order by role) from public.user_roles
            where profile_id = p_cuenta and role in ('soporte', 'finanzas'));
  delete from public.user_roles where profile_id = p_cuenta and role in ('soporte', 'finanzas');
  insert into public.user_roles (profile_id, role) select p_cuenta, unnest(roles);
  update public.staff_members set read_only = p_solo_lectura where profile_id = p_cuenta;
  insert into public.audit_logs (actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), 'cambiar_roles', 'staff_members', p_cuenta,
          jsonb_build_object('roles', antes, 'solo_lectura', m.read_only),
          jsonb_build_object('roles', roles, 'solo_lectura', p_solo_lectura));
end;
$$;

-- Suspendida, la cuenta pierde todos sus permisos al instante (tiene_permiso pide estar activa).
create function public.suspender_del_equipo(p_cuenta uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  perform private.exigir('gestionar_equipo', true);
  perform private.miembro_cambiable(p_cuenta);
  if motivo is null or length(motivo) < 5 then
    raise exception 'Escribe el motivo' using errcode = '22023';
  end if;
  update public.staff_members
  set status = 'suspendido', suspended_at = now(), suspended_reason = motivo
  where profile_id = p_cuenta and status = 'activo';
  if not found then
    raise exception 'Esa cuenta ya está suspendida' using errcode = '22023';
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'suspender_del_equipo', 'staff_members', p_cuenta,
          jsonb_build_object('motivo', motivo));
end;
$$;

create function public.reactivar_en_equipo(p_cuenta uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir('gestionar_equipo', true);
  perform private.miembro_cambiable(p_cuenta);
  update public.staff_members
  set status = 'activo', suspended_at = null, suspended_reason = null
  where profile_id = p_cuenta and status = 'suspendido';
  if not found then
    raise exception 'Esa cuenta ya está activa' using errcode = '22023';
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id)
  values (auth.uid(), 'reactivar_en_equipo', 'staff_members', p_cuenta);
end;
$$;

-- Revisa el permiso y lo anota; los factores los borra la función de servidor `equipo`.
create function public.reiniciar_verificacion(p_cuenta uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir('gestionar_equipo', true);
  perform private.miembro_cambiable(p_cuenta);
  insert into public.audit_logs (actor_id, action, entity, entity_id)
  values (auth.uid(), 'reiniciar_verificacion', 'staff_members', p_cuenta);
end;
$$;

-- Bitácora (RF-124): los dueños la ven completa; Finanzas, solo lo de dinero.
create function public.bitacora(p_desde timestamptz default null, p_hasta timestamptz default null,
  p_actor uuid default null, p_accion text default null, p_limite int default 200)
returns table (id uuid, cuando timestamptz, actor uuid, nombre text, correo text, roles text[],
  accion text, entidad text, entidad_id uuid, antes jsonb, despues jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  todo boolean := private.tiene_permiso('ver_bitacora');
begin
  if not todo then
    perform private.exigir('ver_bitacora_dinero');
  end if;
  return query
    select a.id, a.created_at, a.actor_id,
           trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, '')), u.email::text,
           a.actor_roles, a.action, a.entity, a.entity_id, a.before, a.after
    from public.audit_logs a
    left join public.profiles pr on pr.id = a.actor_id
    left join auth.users u on u.id = a.actor_id
    where (p_desde is null or a.created_at >= p_desde)
      and (p_hasta is null or a.created_at < p_hasta)
      and (p_actor is null or a.actor_id = p_actor)
      and (p_accion is null or a.action = p_accion)
      and (todo or a.action = 'fijar_comision' or a.action like 'reembols%' or a.action like 'multa%'
           or a.action like 'cupon%' or a.entity in ('payments', 'payouts', 'invoices', 'coupons',
                                                      'provider_penalties', 'app_settings'))
    order by a.created_at desc
    limit least(greatest(coalesce(p_limite, 200), 1), 1000);
end;
$$;

revoke execute on function public.mis_permisos(), public.equipo_lista(), public.equipo_invitaciones(),
  public.invitar_al_equipo(text, text, text[], boolean), public.revocar_invitacion(uuid),
  public.aceptar_invitacion(), public.cambiar_roles(uuid, text[], boolean),
  public.suspender_del_equipo(uuid, text), public.reactivar_en_equipo(uuid),
  public.reiniciar_verificacion(uuid), public.bitacora(timestamptz, timestamptz, uuid, text, int)
  from public, anon;
grant execute on function public.mis_permisos(), public.equipo_lista(), public.equipo_invitaciones(),
  public.invitar_al_equipo(text, text, text[], boolean), public.revocar_invitacion(uuid),
  public.aceptar_invitacion(), public.cambiar_roles(uuid, text[], boolean),
  public.suspender_del_equipo(uuid, text), public.reactivar_en_equipo(uuid),
  public.reiniciar_verificacion(uuid), public.bitacora(timestamptz, timestamptz, uuid, text, int)
  to authenticated;

-- Configuración general (RF-095): la ven Finanzas y los dueños; solo un dueño la cambia, con su código
-- reciente, y cada cambio queda en la bitácora con su motivo.
create function public.configuracion_general()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.tiene_permiso('ver_dinero') then
    perform private.exigir('configurar');
  end if;
  return jsonb_build_object(
    'comision_general', (select (value #>> '{}')::numeric from public.app_settings where key = 'comision_gratuito'),
    'tarifa_servicio', (select value from public.app_settings where key = 'tarifa_servicio'));
end;
$$;

create function public.cambiar_comision_general(p_tasa numeric, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  antes numeric := (select (value #>> '{}')::numeric from public.app_settings where key = 'comision_gratuito');
  motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  perform private.exigir('configurar', true);
  if p_tasa is null or p_tasa < 0 or p_tasa > 0.3 then
    raise exception 'La comisión general va de 0 %% a 30 %%' using errcode = '22023';
  end if;
  if motivo is null or length(motivo) < 5 then
    raise exception 'Escribe el motivo del cambio' using errcode = '22023';
  end if;
  update public.app_settings set value = to_jsonb(p_tasa) where key = 'comision_gratuito';
  insert into public.audit_logs (actor_id, action, entity, before, after)
  values (auth.uid(), 'cambiar_comision_general', 'app_settings',
          jsonb_build_object('comision', antes), jsonb_build_object('comision', p_tasa, 'motivo', motivo));
end;
$$;

create function public.cambiar_tarifa_servicio(p_activa boolean, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := (select value from public.app_settings where key = 'tarifa_servicio');
  motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  perform private.exigir('configurar', true);
  if motivo is null or length(motivo) < 5 then
    raise exception 'Escribe el motivo del cambio' using errcode = '22023';
  end if;
  update public.app_settings set value = jsonb_set(value, '{activa}', to_jsonb(coalesce(p_activa, false)))
  where key = 'tarifa_servicio';
  insert into public.audit_logs (actor_id, action, entity, before, after)
  values (auth.uid(), 'cambiar_tarifa_servicio', 'app_settings',
          jsonb_build_object('activa', antes -> 'activa'),
          jsonb_build_object('activa', coalesce(p_activa, false), 'motivo', motivo));
end;
$$;

revoke execute on function public.configuracion_general(), public.cambiar_comision_general(numeric, text),
  public.cambiar_tarifa_servicio(boolean, text) from public, anon;
grant execute on function public.configuracion_general(), public.cambiar_comision_general(numeric, text),
  public.cambiar_tarifa_servicio(boolean, text) to authenticated;
