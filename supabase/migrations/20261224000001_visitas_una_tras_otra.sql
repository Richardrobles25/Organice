-- Bloque A5 · RF-040 · Las visitas empiezan una tras otra según lo que dura cada una.
--
-- Antes se ofrecía una hora cada media hora aunque la visita durara 1 hora. Ahora el negocio lo
-- define con la duración que elige: con visitas de 1 hora y horario de 10:00 a 12:00 salen las
-- 10:00 y las 11:00; con visitas de 30 minutos, cada media hora. Las ya agendadas se quedan como están.

create or replace function private.visita_libre(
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
        -- Una tras otra desde que abre el horario: con visitas de 1 hora, a las 10:00, 11:00…
        and extract(epoch from h.hora - vh.inicio)::int % (p.visit_minutes * 60) = 0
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

create or replace function public.visit_slots(p_service uuid, p_from date, p_to date, p_visit uuid default null)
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
                        make_interval(mins => p.visit_minutes)) g
    ) t
    where private.visita_libre(p, s.id, (dia + t.hora) at time zone p.time_zone, mia);
    if jsonb_array_length(horas) > 0 then
      dias := dias || jsonb_build_object('dia', dia, 'horas', horas);
    end if;
  end loop;
  return jsonb_build_object('minutos', p.visit_minutes, 'dias', dias);
end;
$$;
