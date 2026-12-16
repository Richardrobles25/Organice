-- Bloque B3 · Equipo del evento, etapa 1 (RF-125): los proveedores de una misma fiesta se ven entre
-- sí para coordinarse. Nunca se enseñan precios, pagos, notas, teléfonos ni correos. El cliente lo
-- apaga cuando quiera desde su evento.

alter table public.events
  add column providers_coordinate boolean not null default true;
comment on column public.events.providers_coordinate is
  'El cliente deja que los proveedores confirmados de su fiesta se vean entre ellos (RF-125). Encendido por defecto.';
grant update (providers_coordinate) on public.events to authenticated;

-- ============================================================ equipo_evento
-- Los demás proveedores apartados de la misma fiesta, vistos desde una reserva de mi negocio.
-- `esperando_pago` no cuenta: esa fecha todavía se puede liberar sola. Si mi reserva ya no está
-- apartada, si soy el único proveedor o si el cliente lo apagó, la respuesta es `null`, sin decir
-- cuál de las tres: que el cliente lo apagó es cosa suya.
create function public.equipo_evento(p_booking uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bookings;
  ev public.events;
  apartadas constant public.booking_status[] :=
    array['confirmada', 'anticipo_pagado', 'pagada', 'completada']::public.booking_status[];
  equipo jsonb;
  lugar record;
begin
  b := private.reserva_de_mi_negocio(p_booking);
  select * into ev from public.events where id = b.event_id;
  if not ev.providers_coordinate or not (b.status = any (apartadas)) then
    return null;
  end if;

  select jsonb_agg(jsonb_build_object(
           'id', x.id, 'negocio', p.name, 'categoria', c.name,
           -- Texto libre del proveedor: se le quitan teléfonos, correos y redes.
           'servicio', private.ocultar_contacto(s.name),
           'dia', (lower(x.during) at time zone ev.time_zone)::date,
           'turno', private.ocultar_contacto(sh.name),
           'inicio', lower(x.during), 'fin', upper(x.during))
           order by lower(x.during), p.name, s.name)
    into equipo
  from public.bookings x
  join public.providers p on p.id = x.provider_id
  join public.services s on s.id = x.service_id
  join public.categories c on c.id = s.category_id
  left join public.shifts sh on sh.id = x.shift_id
  where x.event_id = b.event_id and x.provider_id <> b.provider_id and x.status = any (apartadas);
  if equipo is null then
    return null;
  end if;

  -- Dónde es: el salón apartado, con la colonia que ya es pública. La calle no se enseña. Si hay
  -- varios (fiesta de dos días, o misa en un jardín y cena en un salón), el que coincide con mi
  -- horario; entre esos, el mío; y si ninguno coincide, el más cercano a mi hora.
  select p.name as nombre, coalesce(s.address_colonia, p.colonia) as colonia,
         x.provider_id = b.provider_id as es_mio, x.guest_count as invitados,
         (lower(x.during) at time zone ev.time_zone)::date as dia
    into lugar
  from public.bookings x
  join public.providers p on p.id = x.provider_id
  join public.services s on s.id = x.service_id
  join public.categories c on c.id = s.category_id
  where x.event_id = b.event_id and c.slug = 'salones' and x.status = any (apartadas)
  order by x.during && b.during desc, x.provider_id = b.provider_id desc,
           abs(extract(epoch from lower(x.during) - lower(b.during))), x.id
  limit 1;

  return jsonb_build_object(
    'zona', ev.time_zone,
    -- Mi día en la hora del evento, para compararlo con el de los demás.
    'miDia', (lower(b.during) at time zone ev.time_zone)::date,
    -- Lo acordado con el salón es lo más reciente: el número del evento no cambia al modificar.
    'invitados', coalesce(lugar.invitados, ev.guest_count),
    'lugar', case when lugar.nombre is not null then
               jsonb_build_object('nombre', lugar.nombre, 'colonia', lugar.colonia,
                                  'esMio', lugar.es_mio, 'dia', lugar.dia) end,
    'proveedores', equipo);
end;
$$;
revoke execute on function public.equipo_evento(uuid) from public, anon;
grant execute on function public.equipo_evento(uuid) to authenticated;
