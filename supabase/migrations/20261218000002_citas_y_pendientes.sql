-- Bloque B2 · RF-064 · Citas y pendientes del proveedor: una visita, una degustación, cobrar un saldo.
--
-- Son solo para su organización: NO ocupan horario ni espacio, así que la fecha se sigue pudiendo
-- apartar. Lo que sí ocupa va en `own_events`.

create table public.agenda_items (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers on delete cascade,
  kind text not null check (kind in ('cita', 'pendiente')),
  title text not null check (char_length(title) between 1 and 80),
  day date not null,
  start_time time,
  end_time time,
  client_name text check (char_length(client_name) <= 80),
  client_phone text check (char_length(client_phone) <= 20),
  place text check (char_length(place) <= 160),
  notes text check (char_length(notes) <= 1000),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'pendiente' or (start_time is not null and done_at is null)),
  check (end_time is null or end_time > start_time)
);
comment on table public.agenda_items is
  'Citas y pendientes del proveedor. No ocupan horario. Tiene datos personales de sus clientes: solo los ve él, con funciones.';
comment on column public.agenda_items.start_time is 'Hora local del negocio. Obligatoria en las citas.';
comment on column public.agenda_items.done_at is 'Cuándo marcó hecho un pendiente; las citas no se marcan.';
create index agenda_items_provider_idx on public.agenda_items (provider_id, day);

alter table public.agenda_items enable row level security;
revoke all on public.agenda_items from anon, authenticated;
create trigger agenda_items_updated_at before update on public.agenda_items
  for each row execute function public.set_updated_at();

create function private.json_agenda_item(i public.agenda_items) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', i.id, 'tipo', i.kind, 'titulo', i.title, 'dia', i.day,
    'inicio', to_char(i.start_time, 'HH24:MI'), 'fin', to_char(i.end_time, 'HH24:MI'),
    'cliente', i.client_name, 'telefono', i.client_phone, 'lugar', i.place, 'notas', i.notes,
    'hecho', i.done_at is not null)
$$;

-- ============================================================ Leer
-- Lo de esas fechas y, aunque quede fuera de ellas, los pendientes atrasados y lo próximo.
create function public.list_agenda_items(p_provider uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  hoy date := (now() at time zone p.time_zone)::date;
begin
  return (
    with suyos as (select * from public.agenda_items where provider_id = p.id),
    ids as (
      select id from suyos where day between p_from and least(p_to, p_from + 366)
      union
      (select id from suyos where kind = 'pendiente' and done_at is null and day < hoy
       order by day desc limit 20)
      union
      (select id from suyos where done_at is null and day >= hoy
       order by day, start_time nulls first, created_at limit 10)
    )
    select coalesce(jsonb_agg(private.json_agenda_item(i)
      order by i.day, i.start_time nulls first, i.created_at), '[]')
    from public.agenda_items i where i.id in (select id from ids));
end;
$$;

-- ============================================================ Guardar
-- Crea (p_item vacío) o cambia. `p_data`: tipo, titulo, dia, inicio (obligatorio en citas).
-- Opcionales: fin, cliente, telefono, lugar, notas.
create function public.save_agenda_item(p_provider uuid, p_item uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  hoy date := (now() at time zone p.time_zone)::date;
  i public.agenda_items;
  antes public.agenda_items;
  d record;
begin
  if jsonb_typeof(p_data) is distinct from 'object' then
    perform private.error_reserva('ORINV', 'Faltan los datos');
  end if;
  begin
    select x.tipo, nullif(btrim(x.titulo), '') as titulo, x.dia, x.inicio, x.fin,
      nullif(btrim(x.cliente), '') as cliente, nullif(btrim(x.telefono), '') as telefono,
      nullif(btrim(x.lugar), '') as lugar, nullif(btrim(x.notas), '') as notas
    into d
    from jsonb_to_record(p_data) as x(tipo text, titulo text, dia date, inicio time, fin time,
      cliente text, telefono text, lugar text, notas text);
  exception when data_exception then
    perform private.error_reserva('ORINV', 'Revisa la fecha y las horas');
  end;
  if p_item is not null then
    select * into antes from public.agenda_items where id = p_item and provider_id = p.id for update;
    if antes.id is null then
      perform private.error_reserva('ORNFD', 'Eso ya no está en tu calendario');
    end if;
    d.tipo := antes.kind;
  end if;

  if d.tipo is null or d.tipo not in ('cita', 'pendiente') then
    perform private.error_reserva('ORINV', 'Elige si es una cita o un pendiente');
  end if;
  if d.titulo is null or char_length(d.titulo) > 80 then
    perform private.error_reserva('ORINV', 'Escribe de qué se trata (hasta 80 letras)');
  end if;
  if d.dia is null then
    perform private.error_reserva('ORINV', 'Elige la fecha');
  end if;
  if d.dia is distinct from antes.day and d.dia < hoy then
    perform private.error_reserva('ORINV', 'Esa fecha ya pasó');
  end if;
  if d.dia is distinct from antes.day and d.dia > hoy + 1830 then
    perform private.error_reserva('ORINV', 'Puedes anotar hasta 5 años adelante');
  end if;
  if d.tipo = 'cita' and d.inicio is null then
    perform private.error_reserva('ORINV', 'Pon la hora de la cita');
  end if;
  if d.fin is not null and (d.inicio is null or d.fin <= d.inicio) then
    perform private.error_reserva('ORINV', 'La hora en que termina debe ser después de la de inicio');
  end if;
  if char_length(d.cliente) > 80 then
    perform private.error_reserva('ORINV', 'El nombre puede tener hasta 80 letras');
  end if;
  if d.telefono is not null and (d.telefono !~ '^\+?[0-9 ()-]{8,19}$'
     or char_length(regexp_replace(d.telefono, '\D', '', 'g')) not between 8 and 15) then
    perform private.error_reserva('ORINV', 'Revisa el teléfono: usa solo números');
  end if;
  if char_length(d.lugar) > 160 then
    perform private.error_reserva('ORINV', 'El lugar puede tener hasta 160 letras');
  end if;
  if char_length(d.notas) > 1000 then
    perform private.error_reserva('ORINV', 'Las notas pueden tener hasta 1,000 letras');
  end if;

  if antes.id is null then
    insert into public.agenda_items (provider_id, kind, title, day, start_time, end_time,
      client_name, client_phone, place, notes)
    values (p.id, d.tipo, d.titulo, d.dia, d.inicio, d.fin, d.cliente, d.telefono, d.lugar, d.notas)
    returning * into i;
  else
    update public.agenda_items set title = d.titulo, day = d.dia, start_time = d.inicio,
      end_time = d.fin, client_name = d.cliente, client_phone = d.telefono, place = d.lugar,
      notes = d.notas
    where id = antes.id returning * into i;
  end if;
  return private.json_agenda_item(i);
end;
$$;

-- ============================================================ Marcar hecho y eliminar
create function public.set_agenda_item_done(p_item uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.agenda_items i
  set done_at = case when p_done then coalesce(i.done_at, now()) end
  from public.providers p
  where i.id = p_item and i.kind = 'pendiente' and p.id = i.provider_id and p.owner_id = auth.uid();
  if not found then
    perform private.error_reserva('ORNFD', 'Ese pendiente ya no existe');
  end if;
end;
$$;

create function public.delete_agenda_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.agenda_items i using public.providers p
  where i.id = p_item and p.id = i.provider_id and p.owner_id = auth.uid();
  if not found then
    perform private.error_reserva('ORNFD', 'Eso ya no está en tu calendario');
  end if;
end;
$$;

revoke execute on function private.json_agenda_item(public.agenda_items) from public, anon, authenticated;
revoke execute on function public.list_agenda_items(uuid, date, date) from public, anon;
revoke execute on function public.save_agenda_item(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.set_agenda_item_done(uuid, boolean) from public, anon;
revoke execute on function public.delete_agenda_item(uuid) from public, anon;
grant execute on function public.list_agenda_items(uuid, date, date) to authenticated;
grant execute on function public.save_agenda_item(uuid, uuid, jsonb) to authenticated;
grant execute on function public.set_agenda_item_done(uuid, boolean) to authenticated;
grant execute on function public.delete_agenda_item(uuid) to authenticated;
