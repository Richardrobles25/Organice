-- Bloque A5 · RF-040 · Agendar una visita al lugar antes de apartar.
--
-- El proveedor dice en qué horarios recibe visitas y cuánto dura cada una. El cliente elige una hora
-- libre, con 24 horas a 30 días de anticipación; la visita queda confirmada sola y le llega al
-- proveedor como aviso y en su calendario. No bloquea la fecha para fiestas: solo esa hora, para que
-- no lleguen dos visitas a la vez. Las dos partes la pueden cambiar de hora o cancelar, y a las dos
-- les llega un recordatorio un día antes.
--
-- El horario de siempre va por día de la semana (visit_hours). Un día suelto se puede abrir, cambiar
-- de horario o cerrar solo para visitas (visit_days): cuando una fecha tiene filas ahí, mandan sobre
-- el horario de siempre.
--
-- Todo pasa por funciones: la tabla ya no se escribe directo.

-- ============================================================ Tablas
alter table public.providers
  add column visit_minutes int not null default 60 check (visit_minutes in (30, 45, 60, 90));
comment on column public.providers.visit_minutes is 'Cuánto dura cada visita al lugar (RF-040).';

alter table public.visits
  add column service_id uuid references public.services on delete set null,
  add column ends_at timestamptz,
  add column people int not null default 2 check (people between 1 and 10),
  add column note text check (char_length(note) <= 300),
  add column cancelled_by text check (cancelled_by in ('cliente', 'proveedor')),
  add column cancel_reason text check (char_length(cancel_reason) <= 200),
  add column reminded_at timestamptz;
update public.visits set ends_at = scheduled_at + interval '1 hour' where ends_at is null;
alter table public.visits
  alter column ends_at set not null,
  add constraint visits_fin_despues check (ends_at > scheduled_at),
  add constraint visits_quien_cancelo check ((status = 'cancelada') = (cancelled_by is not null)),
  -- Dos visitas confirmadas del mismo negocio no se enciman, aunque se pidan al mismo tiempo.
  add constraint visits_sin_traslape exclude using gist (
    provider_id with =, tstzrange(scheduled_at, ends_at) with &&) where (status = 'confirmada');
comment on column public.visits.service_id is 'El lugar que va a conocer.';
comment on column public.visits.reminded_at is 'Cuándo se mandó el recordatorio de un día antes.';
create index visits_user_idx on public.visits (user_id, scheduled_at);
create index visits_provider_idx on public.visits (provider_id, scheduled_at);

-- Se escriben solo con las funciones de abajo.
drop policy visits_crear on public.visits;
drop policy visits_editar on public.visits;
revoke insert, update on public.visits from authenticated;

-- Días especiales: con horas, ese día se recibe en esos horarios; una fila sin horas, ese día no
-- se reciben visitas (sin cerrar la fecha para fiestas).
create table public.visit_days (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers on delete cascade,
  day date not null,
  start_time time,
  end_time time,
  created_at timestamptz not null default now(),
  constraint visit_days_horas check ((start_time is null) = (end_time is null)),
  constraint visit_days_orden check (end_time > start_time)
);
comment on table public.visit_days is
  'RF-040 · Fechas con horario de visitas distinto al de siempre. Sin horas: ese día no hay visitas.';
create index visit_days_provider_idx on public.visit_days (provider_id, day);
alter table public.visit_days enable row level security;
-- Se leen y escriben solo con las funciones de abajo.
revoke all on public.visit_days from anon, authenticated;

-- ============================================================ Ayudantes
-- Los horarios de visita de un día: los de esa fecha, si tiene; si no, los de siempre.
create function private.horarios_visita(p_provider uuid, p_dia date)
returns table (inicio time, fin time) language sql stable security definer set search_path = '' as $$
  select d.start_time, d.end_time from public.visit_days d
  where d.provider_id = p_provider and d.day = p_dia and d.start_time is not null
  union all
  select vh.start_time, vh.end_time from public.visit_hours vh
  where vh.provider_id = p_provider and vh.weekday = extract(dow from p_dia)
    and not exists (select 1 from public.visit_days d where d.provider_id = p_provider and d.day = p_dia)
$$;

create function private.texto_visita(v public.visits, p public.providers) returns text
language sql stable set search_path = '' as $$
  select to_char(v.scheduled_at at time zone p.time_zone, 'YYYY-MM-DD"T"HH24:MI')
$$;

-- La visita para quien la ve: el cliente ve el lugar y su dirección; el proveedor, solo el nombre
-- del cliente (sus datos de contacto se ven hasta que haya un anticipo pagado).
create function private.json_visita(v public.visits, p_para text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id,
    'inicio', private.texto_visita(v, p),
    'fin', to_char(v.ends_at at time zone p.time_zone, 'YYYY-MM-DD"T"HH24:MI'),
    'estado', case when v.status = 'confirmada' and v.ends_at < now() then 'realizada' else v.status end,
    'personas', v.people,
    'nota', v.note,
    'canceladaPor', v.cancelled_by,
    'motivo', v.cancel_reason,
    'servicio', case when s.id is null then null else jsonb_build_object('id', s.id, 'nombre', s.name) end,
    'negocio', jsonb_build_object('id', p.id, 'nombre', p.name, 'slug', p.slug),
    'direccion', case when p_para = 'cliente' and s.id is not null then public.direccion_salon(s.id) end,
    'colonia', case when p_para = 'cliente' then s.address_colonia end,
    'cliente', case when p_para = 'proveedor'
      then coalesce(nullif(split_part(btrim(pr.full_name), ' ', 1), ''), 'Cliente') end)
  from public.providers p
  left join public.services s on s.id = v.service_id
  left join public.profiles pr on pr.id = v.user_id
  where p.id = v.provider_id
$$;

-- ¿Está libre esa hora? Dentro de sus horarios de visita, con la anticipación permitida, sin otra
-- visita, sin cerrar el día, sin un evento o bloqueo en el lugar y sin una cita suya a esa hora.
create function private.visita_libre(
  p public.providers, p_service uuid, p_inicio timestamptz, p_sin uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  with h as (
    select p_inicio as ini, p_inicio + make_interval(mins => p.visit_minutes) as fin,
      (p_inicio at time zone p.time_zone)::date as dia,
      (p_inicio at time zone p.time_zone)::time as hora
  )
  select
    h.ini >= now() + interval '24 hours'
    and h.ini <= now() + interval '30 days'
    -- Empieza en un horario de visitas y cabe completa.
    and exists (
      select 1 from private.horarios_visita(p.id, h.dia) vh
      where h.hora >= vh.inicio
        and h.hora + make_interval(mins => p.visit_minutes) <= vh.fin
        and h.hora + make_interval(mins => p.visit_minutes) > h.hora)
    and not exists (
      select 1 from public.visits v
      where v.provider_id = p.id and v.status = 'confirmada' and v.id is distinct from p_sin
        and tstzrange(v.scheduled_at, v.ends_at) && tstzrange(h.ini, h.fin))
    -- Día cerrado, por fecha o por día de la semana.
    and not exists (
      select 1 from public.calendar_blocks b
      where b.provider_id = p.id and b.kind = 'cerrado' and b.shift_id is null
        and (b.service_id is null or b.service_id = p_service)
        and (b.day = h.dia
          or (b.weekday = extract(dow from h.dia)
              and (b.from_date is null or b.from_date <= h.dia)
              and (b.to_date is null or b.to_date >= h.dia))))
    -- Hay una fiesta o un bloqueo en el lugar.
    and not exists (
      select 1 from public.resource_slots rs
      where rs.resource_id in (select private.recursos_de(p.id, p_service))
        and rs.during && tstzrange(h.ini, h.fin)
        and (rs.kind <> 'apartado_temporal' or rs.expires_at > now()))
    -- El proveedor tiene otra cita a esa hora.
    and not exists (
      select 1 from public.agenda_items a
      where a.provider_id = p.id and a.kind = 'cita' and a.day = h.dia
        and (a.day + a.start_time) at time zone p.time_zone < h.fin
        and (a.day + coalesce(a.end_time, a.start_time + interval '1 hour')) at time zone p.time_zone > h.ini)
  from h
$$;

-- El lugar, si se puede visitar.
create function private.lugar_para_visitar(p_service uuid) returns public.services
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.services;
begin
  select sv.* into s from public.services sv
  join public.providers pr on pr.id = sv.provider_id and pr.status = 'aprobado'
  where sv.id = p_service and sv.active;
  if s.id is null then
    perform private.error_reserva('ORNFD', 'Ese lugar ya no está disponible');
  end if;
  return s;
end;
$$;

create function private.avisar_visita(p_persona uuid, p_tipo text, v public.visits, p_para text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, category, type, data)
  select p_persona, 'reservas', p_tipo, jsonb_build_object(
    'visita', v.id, 'negocio', p.name, 'servicio', s.name, 'cuando', private.texto_visita(v, p),
    'cliente', case when p_para = 'proveedor'
      then coalesce(nullif(split_part(btrim(pr.full_name), ' ', 1), ''), 'Un cliente') end,
    'motivo', v.cancel_reason,
    'enlace', case when p_para = 'proveedor'
      then '/proveedor/calendario?dia=' || (v.scheduled_at at time zone p.time_zone)::date
      else '/visitas' end)
  from public.providers p
  left join public.services s on s.id = v.service_id
  left join public.profiles pr on pr.id = v.user_id
  where p.id = v.provider_id
$$;

-- ============================================================ Horarios de visitas (proveedor)
create type private.hora_visita as (dia int, inicio time, fin time);

create function public.visit_settings(p_provider uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
begin
  return jsonb_build_object(
    'minutos', p.visit_minutes,
    'horarios', coalesce((
      select jsonb_agg(jsonb_build_object('dia', h.weekday, 'inicio', to_char(h.start_time, 'HH24:MI'),
        'fin', to_char(h.end_time, 'HH24:MI')) order by h.weekday, h.start_time)
      from public.visit_hours h where h.provider_id = p.id), '[]'));
end;
$$;

-- Que cada horario tenga sus horas, quepa al menos una visita y no se encime con otro del mismo día.
create function private.validar_horas_visita(horas private.hora_visita[], p_minutes int) returns void
language plpgsql stable set search_path = '' as $$
begin
  if exists (select 1 from unnest(horas) h
             where h.dia is null or h.dia not between 0 and 6 or h.inicio is null or h.fin is null) then
    perform private.error_reserva('ORINV', 'A cada horario le falta el día o las horas');
  end if;
  if exists (select 1 from unnest(horas) h
             where h.fin <= h.inicio or h.fin - h.inicio < make_interval(mins => p_minutes)) then
    perform private.error_reserva('ORINV', 'Cada horario debe durar al menos una visita');
  end if;
  if exists (select 1 from unnest(horas) with ordinality a(dia, inicio, fin, i)
             join unnest(horas) with ordinality b(dia, inicio, fin, i)
               on a.dia = b.dia and a.i < b.i and a.inicio < b.fin and b.inicio < a.fin) then
    perform private.error_reserva('ORINV', 'Dos horarios del mismo día se enciman');
  end if;
end;
$$;

-- Cambia todos los horarios de una vez. Sin horarios, el negocio deja de recibir visitas nuevas;
-- las que ya están agendadas se conservan.
create function public.save_visit_settings(p_provider uuid, p_minutes int, p_hours jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  horas private.hora_visita[];
begin
  if p_minutes is null or p_minutes not in (30, 45, 60, 90) then
    perform private.error_reserva('ORINV', 'Elige cuánto dura cada visita');
  end if;
  if jsonb_typeof(p_hours) is distinct from 'array' or jsonb_array_length(p_hours) > 28 then
    perform private.error_reserva('ORINV', 'Revisa los horarios');
  end if;
  begin
    select coalesce(array_agg(row(x.dia, x.inicio, x.fin)::private.hora_visita), '{}') into horas
    from jsonb_to_recordset(p_hours) as x(dia int, inicio time, fin time);
  exception when data_exception then
    perform private.error_reserva('ORINV', 'Revisa las horas');
  end;
  perform private.validar_horas_visita(horas, p_minutes);

  update public.providers set visit_minutes = p_minutes where id = p.id;
  delete from public.visit_hours where provider_id = p.id;
  insert into public.visit_hours (provider_id, weekday, start_time, end_time)
    select p.id, h.dia, h.inicio, h.fin from unnest(horas) h;
  return public.visit_settings(p.id);
end;
$$;

-- Un día suelto: el horario que tiene, y si es distinto al de siempre.
create function private.json_dia_visitas(p_provider uuid, p_dia date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'dia', p_dia,
    'especial', exists (select 1 from public.visit_days d where d.provider_id = p_provider and d.day = p_dia),
    'horarios', coalesce((
      select jsonb_agg(jsonb_build_object('inicio', to_char(h.inicio, 'HH24:MI'),
        'fin', to_char(h.fin, 'HH24:MI')) order by h.inicio)
      from private.horarios_visita(p_provider, p_dia) h), '[]'))
$$;

-- Los horarios de visita de cada día entre dos fechas (hasta 62 días), para el calendario.
create function public.visit_calendar(p_provider uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
begin
  return jsonb_build_object(
    'minutos', p.visit_minutes,
    'dias', (
      select coalesce(jsonb_agg(private.json_dia_visitas(p.id, d::date) order by d), '[]')
      from generate_series(p_from, least(p_to, p_from + 62), interval '1 day') d));
end;
$$;

-- Cambia el horario de visitas de una fecha. `null`: vuelve al horario de siempre; `[]`: ese día no
-- hay visitas; con horarios: ese día se reciben en esos. Las visitas ya agendadas se conservan.
create function public.save_visit_day(p_provider uuid, p_day date, p_hours jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  horas private.hora_visita[];
begin
  if p_day is null or p_day < (now() at time zone p.time_zone)::date then
    perform private.error_reserva('ORINV', 'Ese día ya pasó');
  end if;
  if p_day > (now() at time zone p.time_zone)::date + 400 then
    perform private.error_reserva('ORINV', 'Elige un día dentro del próximo año');
  end if;
  if p_hours is not null and p_hours <> 'null'::jsonb then
    if jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 4 then
      perform private.error_reserva('ORINV', 'Revisa los horarios');
    end if;
    begin
      select coalesce(array_agg(row(extract(dow from p_day)::int, x.inicio, x.fin)::private.hora_visita), '{}')
        into horas
      from jsonb_to_recordset(p_hours) as x(inicio time, fin time);
    exception when data_exception then
      perform private.error_reserva('ORINV', 'Revisa las horas');
    end;
    perform private.validar_horas_visita(horas, p.visit_minutes);
  end if;

  delete from public.visit_days where provider_id = p.id and day = p_day;
  if p_hours is not null and p_hours <> 'null'::jsonb then
    if cardinality(horas) = 0 then
      insert into public.visit_days (provider_id, day) values (p.id, p_day);
    else
      insert into public.visit_days (provider_id, day, start_time, end_time)
        select p.id, p_day, h.inicio, h.fin from unnest(horas) h;
    end if;
  end if;
  return private.json_dia_visitas(p.id, p_day);
end;
$$;

-- ============================================================ Horas libres (cliente)
-- Las horas en que se puede visitar ese lugar entre dos fechas, cada media hora. `null` si el
-- negocio no recibe visitas. Al cambiar la hora, `p_visit` es la visita propia que se mueve: su
-- hora actual no estorba.
create function public.visit_slots(p_service uuid, p_from date, p_to date, p_visit uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers;
  s public.services;
  hoy date;
  dias jsonb := '[]'::jsonb;
  dia date;
  horas jsonb;
  mia uuid;
begin
  s := private.lugar_para_visitar(p_service);
  select v.id into mia from public.visits v where v.id = p_visit and v.user_id = auth.uid();
  select * into p from public.providers where id = s.provider_id;
  hoy := (now() at time zone p.time_zone)::date;
  if not exists (select 1 from public.visit_hours where provider_id = p.id)
     and not exists (select 1 from public.visit_days d
                     where d.provider_id = p.id and d.day >= hoy and d.start_time is not null) then
    return null;
  end if;
  for dia in
    select d::date from generate_series(greatest(p_from, hoy), least(p_to, hoy + 31, greatest(p_from, hoy) + 62),
                                        interval '1 day') d
  loop
    select coalesce(jsonb_agg(to_char(t.hora, 'HH24:MI') order by t.hora), '[]') into horas
    from (
      select distinct g::time as hora
      from private.horarios_visita(p.id, dia) vh,
        generate_series(dia + vh.inicio, dia + vh.fin - make_interval(mins => p.visit_minutes),
                        interval '30 minutes') g
    ) t
    where private.visita_libre(p, s.id, (dia + t.hora) at time zone p.time_zone, mia);
    if jsonb_array_length(horas) > 0 then
      dias := dias || jsonb_build_object('dia', dia, 'horas', horas);
    end if;
  end loop;
  return jsonb_build_object('minutos', p.visit_minutes, 'dias', dias);
end;
$$;

-- ============================================================ Agendar, cambiar y cancelar
-- `p_inicio` es la fecha y hora local del lugar, como la devuelve visit_slots ('2027-02-13T11:00').
create function private.inicio_local(p public.providers, p_inicio text) returns timestamptz
language plpgsql stable set search_path = '' as $$
begin
  return p_inicio::timestamp at time zone p.time_zone;
exception when others then
  perform private.error_reserva('ORINV', 'Elige el día y la hora');
  return null;
end;
$$;

create function public.book_visit(p_service uuid, p_inicio text, p_people int default 2, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  p public.providers;
  s public.services;
  ini timestamptz;
  v public.visits;
begin
  if yo is null then
    perform private.error_reserva('ORFBD', 'Inicia sesión para agendar una visita');
  end if;
  s := private.lugar_para_visitar(p_service);
  select * into p from public.providers where id = s.provider_id;
  if p.owner_id = yo then
    perform private.error_reserva('ORINV', 'Este lugar es tuyo');
  end if;
  if p_people is null or p_people not between 1 and 10 then
    perform private.error_reserva('ORINV', 'Pueden ir de 1 a 10 personas');
  end if;
  if char_length(btrim(p_note)) > 300 then
    perform private.error_reserva('ORINV', 'La nota puede tener hasta 300 letras');
  end if;
  if exists (select 1 from public.visits where user_id = yo and provider_id = p.id
             and status = 'confirmada' and ends_at > now()) then
    perform private.error_reserva('ORDUP', 'Ya tienes una visita con este negocio: cámbiala de hora si la necesitas');
  end if;
  if (select count(*) from public.visits where user_id = yo and status = 'confirmada' and ends_at > now()) >= 5 then
    perform private.error_reserva('ORINV', 'Puedes tener hasta 5 visitas agendadas a la vez');
  end if;
  ini := private.inicio_local(p, p_inicio);
  -- Una a la vez por negocio, para que dos personas no tomen la misma hora.
  perform pg_advisory_xact_lock(hashtext('visitas:' || p.id));
  if not private.visita_libre(p, s.id, ini) then
    perform private.error_reserva('ORTKN', 'Esa hora ya no está libre. Elige otra');
  end if;
  insert into public.visits (user_id, provider_id, service_id, scheduled_at, ends_at, people, note)
  values (yo, p.id, s.id, ini, ini + make_interval(mins => p.visit_minutes), p_people,
          nullif(btrim(p_note), ''))
  returning * into v;
  perform private.avisar_visita(p.owner_id, 'visita_nueva', v, 'proveedor');
  return private.json_visita(v, 'cliente');
end;
$$;

-- La visita, si es de quien llama (el cliente o el dueño del negocio), bloqueada para cambiarla.
create function private.visita_mia(p_visit uuid) returns public.visits
language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
begin
  select x.* into v from public.visits x join public.providers pr on pr.id = x.provider_id
  where x.id = p_visit and (x.user_id = auth.uid() or pr.owner_id = auth.uid())
  for update of x;
  if v.id is null then
    perform private.error_reserva('ORNFD', 'Esa visita ya no existe');
  end if;
  return v;
end;
$$;

create function public.reschedule_visit(p_visit uuid, p_inicio text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
  p public.providers;
  rol text;
  ini timestamptz;
begin
  v := private.visita_mia(p_visit);
  select * into p from public.providers where id = v.provider_id;
  rol := case when v.user_id = auth.uid() then 'cliente' else 'proveedor' end;
  if v.status <> 'confirmada' or v.scheduled_at <= now() then
    perform private.error_reserva('ORINV', 'Esta visita ya no se puede cambiar');
  end if;
  ini := private.inicio_local(p, p_inicio);
  perform pg_advisory_xact_lock(hashtext('visitas:' || p.id));
  if not private.visita_libre(p, v.service_id, ini, v.id) then
    perform private.error_reserva('ORTKN', 'Esa hora ya no está libre. Elige otra');
  end if;
  update public.visits
  set scheduled_at = ini, ends_at = ini + make_interval(mins => p.visit_minutes), reminded_at = null
  where id = v.id returning * into v;
  if rol = 'cliente' then
    perform private.avisar_visita(p.owner_id, 'visita_cambiada', v, 'proveedor');
  else
    perform private.avisar_visita(v.user_id, 'visita_cambiada', v, 'cliente');
  end if;
  return private.json_visita(v, rol);
end;
$$;

create function public.cancel_visit(p_visit uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
  p public.providers;
  rol text;
begin
  v := private.visita_mia(p_visit);
  select * into p from public.providers where id = v.provider_id;
  rol := case when v.user_id = auth.uid() then 'cliente' else 'proveedor' end;
  if v.status <> 'confirmada' or v.ends_at <= now() then
    perform private.error_reserva('ORINV', 'Esta visita ya no se puede cancelar');
  end if;
  if char_length(btrim(p_reason)) > 200 then
    perform private.error_reserva('ORINV', 'El motivo puede tener hasta 200 letras');
  end if;
  update public.visits
  set status = 'cancelada', cancelled_by = rol, cancel_reason = nullif(btrim(p_reason), '')
  where id = v.id returning * into v;
  if rol = 'cliente' then
    perform private.avisar_visita(p.owner_id, 'visita_cancelada', v, 'proveedor');
  else
    perform private.avisar_visita(v.user_id, 'visita_cancelada', v, 'cliente');
  end if;
  return private.json_visita(v, rol);
end;
$$;

-- ============================================================ Leer
-- Las del cliente: las que vienen y las últimas que ya pasaron o se cancelaron.
create function public.my_visits() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.json_visita(v, 'cliente')
    order by (v.status = 'confirmada' and v.ends_at > now()) desc,
             case when v.status = 'confirmada' and v.ends_at > now() then v.scheduled_at end,
             v.scheduled_at desc), '[]')
  from (
    (select * from public.visits where user_id = auth.uid() and status = 'confirmada' and ends_at > now())
    union all
    (select * from public.visits where user_id = auth.uid() and not (status = 'confirmada' and ends_at > now())
     order by scheduled_at desc limit 10)
  ) v
$$;

-- Las del negocio entre dos fechas (en su hora local), para su calendario.
create function public.list_visits(p_provider uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
begin
  return (
    select coalesce(jsonb_agg(private.json_visita(v, 'proveedor') order by v.scheduled_at), '[]')
    from public.visits v
    where v.provider_id = p.id and v.status <> 'cancelada'
      and (v.scheduled_at at time zone p.time_zone)::date between p_from and least(p_to, p_from + 400));
end;
$$;

-- ============================================================ Recordatorios
-- Un día antes, a las dos partes. Se llama cada 15 minutos.
create function private.recordar_visitas() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
  n int := 0;
begin
  for v in
    select * from public.visits
    where status = 'confirmada' and reminded_at is null
      and scheduled_at between now() and now() + interval '24 hours'
    for update skip locked
  loop
    perform private.avisar_visita(v.user_id, 'visita_recordatorio', v, 'cliente');
    perform private.avisar_visita((select owner_id from public.providers where id = v.provider_id),
                                  'visita_recordatorio', v, 'proveedor');
    update public.visits set reminded_at = now() where id = v.id;
    n := n + 1;
  end loop;
  update public.visits set status = 'realizada' where status = 'confirmada' and ends_at < now();
  return n;
end;
$$;
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('recordar-visitas', '*/15 * * * *', 'select private.recordar_visitas()');
  end if;
end;
$$;

-- ============================================================ Permisos
revoke execute on function
  private.texto_visita(public.visits, public.providers), private.json_visita(public.visits, text),
  private.visita_libre(public.providers, uuid, timestamptz, uuid), private.lugar_para_visitar(uuid),
  private.avisar_visita(uuid, text, public.visits, text), private.inicio_local(public.providers, text),
  private.visita_mia(uuid), private.recordar_visitas(), private.horarios_visita(uuid, date),
  private.json_dia_visitas(uuid, date), private.validar_horas_visita(private.hora_visita[], int)
  from public, anon, authenticated;
revoke execute on function
  public.visit_settings(uuid), public.save_visit_settings(uuid, int, jsonb),
  public.visit_slots(uuid, date, date, uuid), public.book_visit(uuid, text, int, text),
  public.reschedule_visit(uuid, text), public.cancel_visit(uuid, text), public.my_visits(),
  public.list_visits(uuid, date, date), public.visit_calendar(uuid, date, date),
  public.save_visit_day(uuid, date, jsonb)
  from public;
grant execute on function public.visit_slots(uuid, date, date, uuid) to anon, authenticated;
grant execute on function
  public.visit_settings(uuid), public.save_visit_settings(uuid, int, jsonb),
  public.book_visit(uuid, text, int, text), public.reschedule_visit(uuid, text),
  public.cancel_visit(uuid, text), public.my_visits(), public.list_visits(uuid, date, date),
  public.visit_calendar(uuid, date, date), public.save_visit_day(uuid, date, jsonb)
  to authenticated;
