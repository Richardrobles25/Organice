-- Bloque B2 · RF-064 · "Avísame cuando abra": un cliente espera una fecha que el proveedor todavía no
-- abre. Cuando abre, recibe un aviso en la app. Esperar no aparta nada.

create table public.date_waits (
  user_id uuid not null references public.profiles on delete cascade,
  service_id uuid not null references public.services on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, service_id, day)
);
comment on table public.date_waits is
  'Clientes que esperan una fecha sin abrir. Cada quien ve solo las suyas; el proveedor, solo cuántas personas. Se borra al avisar.';
create index date_waits_service_idx on public.date_waits (service_id, day);
alter table public.date_waits enable row level security;
revoke all on public.date_waits from anon, authenticated;
grant select on public.date_waits to authenticated;
create policy date_waits_ver on public.date_waits for select to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================ El cliente pide o quita el aviso
create function public.wait_date(p_service uuid, p_day date, p_wait boolean default true) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
begin
  if yo is null then
    perform private.error_reserva('ORFBD', 'Inicia sesión para que te avisemos');
  end if;
  if p_wait is false then
    delete from public.date_waits where user_id = yo and service_id = p_service and day = p_day;
    return false;
  end if;
  if exists (select 1 from public.services s join public.providers p on p.id = s.provider_id
             where s.id = p_service and p.owner_id = yo) then
    perform private.error_reserva('ORFBD', 'Este negocio es tuyo: ábrela en tu calendario');
  end if;
  if p_day is null or p_day > (current_date + interval '5 years')::date then
    perform private.error_reserva('ORINV', 'Elige una fecha de los próximos 5 años');
  end if;
  if not exists (select 1 from public.service_calendar(p_service, p_day, p_day) c
                 where c.state = 'sin_abrir') then
    perform private.error_reserva('ORNAL', 'Esa fecha ya no está por abrir. Recarga la página');
  end if;
  if (select count(*) from public.date_waits where user_id = yo) >= 30 then
    perform private.error_reserva('ORINV', 'Puedes esperar hasta 30 fechas a la vez');
  end if;
  insert into public.date_waits (user_id, service_id, day) values (yo, p_service, p_day)
  on conflict do nothing;
  return true;
end;
$$;

-- ============================================================ Avisar
-- Saca de la espera las fechas que ya abrieron y avisa solo de las que tienen algún horario libre.
-- Un solo aviso por persona y servicio, aunque se abran varias fechas juntas.
create function private.avisar_fechas_abiertas(p_provider uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  with abiertas as (
    delete from public.date_waits w
    using public.services s, public.providers p
    where s.id = w.service_id and p.id = s.provider_id
      and (p_provider is null or p.id = p_provider)
      and p.status = 'aprobado' and s.active
      and private.fecha_abierta(p.id, w.day)
    returning w.user_id, w.service_id, w.day, p.name, p.slug
  ),
  avisos as (
    select a.user_id, a.service_id, a.name, a.slug, count(*) as fechas, min(a.day) as primera
    from abiertas a
    where exists (select 1 from public.service_calendar(a.service_id, a.day, a.day) c where c.state = 'libre')
    group by a.user_id, a.service_id, a.name, a.slug
  )
  insert into public.notifications (user_id, category, type, data)
  select a.user_id, 'reservas', 'fecha_abierta', jsonb_build_object(
    'negocio', a.name, 'dia', a.primera, 'fechas', a.fechas,
    'enlace', '/negocio/' || a.slug || '?servicio=' || a.service_id || '&fecha=' || a.primera)
  from avisos a;
  get diagnostics n = row_count;
  return n;
end;
$$;

create function private.al_abrir_fechas() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p uuid;
begin
  for p in select distinct provider_id from nuevas loop
    perform private.avisar_fechas_abiertas(p);
  end loop;
  return null;
end;
$$;
create trigger provider_open_dates_avisar after insert on public.provider_open_dates
  referencing new table as nuevas for each statement execute function private.al_abrir_fechas();

create function private.al_cambiar_anticipacion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar_fechas_abiertas(new.id);
  return null;
end;
$$;
create trigger providers_anticipacion_avisar after update of booking_window_months on public.providers
  for each row when (new.booking_window_months > old.booking_window_months)
  execute function private.al_cambiar_anticipacion();

-- Cada mañana: las que abrieron con el paso de los días; y se borran las que ya pasaron.
create function private.avisar_esperas() returns int
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.date_waits where day < current_date - 1;
  return private.avisar_fechas_abiertas();
end;
$$;
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- 16:05 UTC = 9:05 de la mañana en Tepic.
    perform cron.schedule('avisar-fechas-abiertas', '5 16 * * *', 'select private.avisar_esperas()');
  end if;
end;
$$;

-- Al borrar una cuenta el perfil queda anónimo: sus esperas se van.
create function private.borrar_esperas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.date_waits where user_id = new.id;
  return null;
end;
$$;
create trigger profiles_borrar_esperas after update of status on public.profiles
  for each row when (new.status = 'eliminada') execute function private.borrar_esperas();

-- ============================================================ El proveedor ve cuántos esperan
create or replace function public.booking_window(p_provider uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  hasta date := private.abre_hasta(p.id);
begin
  return jsonb_build_object('meses', p.booking_window_months, 'hasta', hasta,
    'abiertas', (select coalesce(jsonb_agg(o.day order by o.day), '[]')
                 from public.provider_open_dates o where o.provider_id = p.id and o.day > hasta),
    'esperan', (select coalesce(jsonb_agg(jsonb_build_object('dia', x.day, 'personas', x.n) order by x.day), '[]')
                from (select w.day, count(distinct w.user_id) as n
                      from public.date_waits w join public.services s on s.id = w.service_id
                      where s.provider_id = p.id and s.active and not private.fecha_abierta(p.id, w.day)
                      group by w.day) x));
end;
$$;

revoke execute on function public.wait_date(uuid, date, boolean) from public, anon;
grant execute on function public.wait_date(uuid, date, boolean) to authenticated;
revoke execute on function private.avisar_fechas_abiertas(uuid), private.avisar_esperas(),
  private.al_abrir_fechas(), private.al_cambiar_anticipacion(), private.borrar_esperas()
  from public, anon, authenticated;
