-- Regla P05 (decisión de Ricardo y Nicolás, 08/12/2026) · Hasta cuándo se paga el saldo.
-- Cada proveedor lo fija por servicio: "el saldo se paga hasta N días antes del evento", de 1 a 30
-- días (3 si no elige). El plazo se congela en la reserva al apartar: si el proveedor lo cambia
-- después, no afecta a quien ya apartó. Si no se paga a tiempo, la reserva se cancela con la
-- política de cancelación; ese cobro y esa cancelación llegan con la pasarela (bloque A3).

alter table public.services
  add column balance_due_days int check (balance_due_days between 1 and 30);
comment on column public.services.balance_due_days is
  'Días antes del evento en que vence el saldo (1 a 30). Vacío = 3 días.';
grant select (balance_due_days) on public.services to anon, authenticated;

alter table public.bookings add column balance_due_at timestamptz;
comment on column public.bookings.balance_due_at is
  'Hasta cuándo se paga el saldo: el inicio del evento menos los días que fijó el proveedor al apartar.';
grant select (balance_due_at) on public.bookings to authenticated;

-- Días del servicio (o 3) al apartar; después, los que quedaron en la reserva.
create function private.plazo_saldo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  dias int;
begin
  if tg_op = 'INSERT' then
    dias := coalesce((select balance_due_days from public.services where id = new.service_id), 3);
    new.policy_snapshot := coalesce(new.policy_snapshot, '{}'::jsonb) || jsonb_build_object('saldo_dias', dias);
  else
    dias := coalesce((new.policy_snapshot ->> 'saldo_dias')::int, 3);
  end if;
  new.balance_due_at := lower(new.during) - make_interval(days => dias);
  return new;
end;
$$;
revoke execute on function private.plazo_saldo() from public, anon, authenticated;

create trigger bookings_plazo_saldo before insert or update of during on public.bookings
  for each row execute function private.plazo_saldo();

-- Las reservas que ya existían toman el plazo de su servicio.
update public.bookings b
set policy_snapshot = coalesce(b.policy_snapshot, '{}'::jsonb)
      || jsonb_build_object('saldo_dias', coalesce(s.balance_due_days, 3)),
    balance_due_at = lower(b.during) - make_interval(days => coalesce(s.balance_due_days, 3))
from public.services s where s.id = b.service_id;

-- El proveedor lo fija desde la configuración de su servicio.
create function public.fijar_plazo_saldo(p_servicio uuid, p_dias int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.services s join public.providers p on p.id = s.provider_id
                 where s.id = p_servicio and p.owner_id = auth.uid()) then
    raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
  end if;
  if p_dias is not null and p_dias not between 1 and 30 then
    raise exception 'El saldo debe vencer entre 1 y 30 días antes del evento' using errcode = '22023';
  end if;
  update public.services set balance_due_days = p_dias where id = p_servicio;
end;
$$;
revoke execute on function public.fijar_plazo_saldo(uuid, int) from public, anon;
grant execute on function public.fijar_plazo_saldo(uuid, int) to authenticated;

-- Mis reservas ahora dice hasta cuándo se paga el saldo.
drop function public.mis_reservas();
create function public.mis_reservas()
returns table (
  id uuid, folio text, status public.booking_status, evento_id uuid, evento text,
  evento_fecha date, evento_invitados int, zona text, proveedor_id uuid, proveedor text,
  proveedor_slug text, servicio_id uuid, servicio text, foto text, dia date, turno text, inicio timestamptz,
  fin timestamptz, invitados int, notas text, total numeric, anticipo numeric, pagado numeric,
  anticipo_vence timestamptz, anticipo_pagado_el timestamptz, saldo_vence timestamptz, saldo_dias int, proveedor_cancela_hasta timestamptz,
  exige_anticipo boolean, creada timestamptz, cancelada_el timestamptz, cancelo text,
  motivo_cancelacion text, cambio_pendiente jsonb, telefono text, correo text)
language sql stable security definer set search_path = '' as $$
  select b.id, b.folio, b.status, e.id, e.name, e.date, e.guest_count, e.time_zone, p.id, p.name,
    p.slug, s.id, s.name,
    (select m.url from public.media m where m.provider_id = p.id and (m.service_id = s.id or m.service_id is null)
     order by m.is_main desc, (m.service_id = s.id) desc nulls last, m.position limit 1),
    (lower(b.during) at time zone p.time_zone)::date, sh.name, lower(b.during), upper(b.during),
    b.guest_count, b.notes, b.total, b.deposit_amount,
    case b.status when 'pagada' then b.total when 'completada' then b.total
                  when 'anticipo_pagado' then b.deposit_amount else 0 end,
    b.deposit_due_at, b.deposit_paid_at, b.balance_due_at,
    coalesce((b.policy_snapshot ->> 'saldo_dias')::int, 3), b.provider_free_cancel_until,
    coalesce((b.policy_snapshot ->> 'exige_anticipo')::boolean, true),
    b.created_at, b.cancelled_at, b.cancelled_by, b.cancel_reason,
    (select jsonb_build_object('id', c.id, 'fecha', c.after ->> 'date', 'turno',
            (select name from public.shifts where id = (c.after ->> 'shift_id')::uuid))
     from public.booking_changes c where c.booking_id = b.id and c.status = 'solicitado' limit 1),
    case when b.status in ('anticipo_pagado', 'pagada', 'completada') then o.phone end,
    case when b.status in ('anticipo_pagado', 'pagada', 'completada') then u.email::text end
  from public.bookings b
  join public.events e on e.id = b.event_id
  join public.providers p on p.id = b.provider_id
  join public.services s on s.id = b.service_id
  left join public.shifts sh on sh.id = b.shift_id
  left join public.profiles o on o.id = p.owner_id
  left join auth.users u on u.id = p.owner_id
  where b.user_id = auth.uid()
  order by lower(b.during)
$$;
revoke execute on function public.mis_reservas() from public, anon;
grant execute on function public.mis_reservas() to authenticated;
