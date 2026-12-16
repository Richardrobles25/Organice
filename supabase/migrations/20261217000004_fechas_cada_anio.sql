-- Bloque B2 · RF-064 · Fechas que el proveedor no trabaja y se repiten cada año: días festivos de
-- México o días propios ("mi aniversario"), por un año, varios o siempre.
--
-- Cada fecha se guarda como un bloqueo normal de los próximos 5 años (lo más lejos que se puede abrir
-- una fecha); una tarea diaria agrega los años que van entrando. Las reservas que ya existan ese día
-- se conservan: solo se cierra lo que queda libre.

create table public.yearly_closures (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers on delete cascade,
  holiday text,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  month int check (month between 1 and 12),
  day int check (day between 1 and 31),
  to_year int,
  filled_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, holiday),
  check ((holiday is null) = (month is not null and day is not null))
);
comment on table public.yearly_closures is
  'Fechas que un negocio no trabaja cada año. Sus bloqueos son calendar_blocks con group_id = id. Solo se usa con funciones.';
comment on column public.yearly_closures.holiday is 'Clave del día festivo (private.festivos); vacío = día propio (month y day).';
comment on column public.yearly_closures.to_year is 'Último año en que se cierra; vacío = siempre.';
comment on column public.yearly_closures.filled_until is 'Hasta qué fecha ya se crearon sus bloqueos: lo que el proveedor quite antes de ahí no regresa.';
alter table public.yearly_closures enable row level security;
revoke all on public.yearly_closures from anon, authenticated;
create trigger yearly_closures_updated_at before update on public.yearly_closures
  for each row execute function public.set_updated_at();

-- ============================================================ Días festivos de México
-- oficial = descanso obligatorio (Ley Federal del Trabajo, art. 74); costumbre = muchos no trabajan.
create function private.festivos() returns table (clave text, nombre text, oficial boolean)
language sql immutable set search_path = '' as $$
  values
    ('anio_nuevo', 'Año Nuevo', true),
    ('constitucion', 'Día de la Constitución (puente)', true),
    ('juarez', 'Natalicio de Benito Juárez (puente)', true),
    ('trabajo', 'Día del Trabajo', true),
    ('independencia', 'Día de la Independencia', true),
    ('revolucion', 'Día de la Revolución (puente)', true),
    ('navidad', 'Navidad', true),
    ('jueves_santo', 'Jueves Santo', false),
    ('viernes_santo', 'Viernes Santo', false),
    ('sabado_gloria', 'Sábado de Gloria', false),
    ('pascua', 'Domingo de Pascua', false),
    ('madres', 'Día de las Madres', false),
    ('padre', 'Día del Padre', false),
    ('grito', 'Noche del Grito', false),
    ('todos_santos', 'Día de Todos los Santos', false),
    ('muertos', 'Día de Muertos', false),
    ('guadalupe', 'Día de la Virgen de Guadalupe', false),
    ('nochebuena', 'Nochebuena', false),
    ('fin_anio', 'Fin de año', false)
$$;

-- Domingo de Pascua (calendario gregoriano).
create function private.pascua(p_anio int) returns date
language plpgsql immutable set search_path = '' as $$
declare
  a int := p_anio % 19;
  b int := p_anio / 100;
  c int := p_anio % 100;
  h int := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
  l int := (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
  m int := (a + 11 * h + 22 * l) / 451;
  n int := h + l - 7 * m + 114;
begin
  return make_date(p_anio, n / 31, n % 31 + 1);
end;
$$;

-- El n-ésimo día de la semana (1 = lunes … 7 = domingo) de un mes.
create function private.enesimo(p_anio int, p_mes int, p_dia int, p_n int) returns date
language sql immutable set search_path = '' as $$
  select make_date(p_anio, p_mes, 1)
    + (p_dia - extract(isodow from make_date(p_anio, p_mes, 1))::int + 7) % 7 + (p_n - 1) * 7
$$;

-- En qué fecha cae ese año. El 29 de febrero pasa al 28 si el año no es bisiesto.
create function private.fecha_anual(p_clave text, p_mes int, p_dia int, p_anio int) returns date
language sql immutable set search_path = '' as $$
  select case p_clave
    when 'anio_nuevo' then make_date(p_anio, 1, 1)
    when 'constitucion' then private.enesimo(p_anio, 2, 1, 1)
    when 'juarez' then private.enesimo(p_anio, 3, 1, 3)
    when 'trabajo' then make_date(p_anio, 5, 1)
    when 'independencia' then make_date(p_anio, 9, 16)
    when 'revolucion' then private.enesimo(p_anio, 11, 1, 3)
    when 'navidad' then make_date(p_anio, 12, 25)
    when 'jueves_santo' then private.pascua(p_anio) - 3
    when 'viernes_santo' then private.pascua(p_anio) - 2
    when 'sabado_gloria' then private.pascua(p_anio) - 1
    when 'pascua' then private.pascua(p_anio)
    when 'madres' then make_date(p_anio, 5, 10)
    when 'padre' then private.enesimo(p_anio, 6, 7, 3)
    when 'grito' then make_date(p_anio, 9, 15)
    when 'todos_santos' then make_date(p_anio, 11, 1)
    when 'muertos' then make_date(p_anio, 11, 2)
    when 'guadalupe' then make_date(p_anio, 12, 12)
    when 'nochebuena' then make_date(p_anio, 12, 24)
    when 'fin_anio' then make_date(p_anio, 12, 31)
    else least(make_date(p_anio, p_mes, 1) + p_dia - 1,
               (make_date(p_anio, p_mes, 1) + interval '1 month')::date - 1)
  end
$$;

-- ============================================================ Crear los bloqueos que falten
create function private.llenar_anuales(p_closure uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  y public.yearly_closures;
  hoy date;
  tope date;
  f date;
  bloqueo uuid;
begin
  select * into y from public.yearly_closures where id = p_closure for update;
  select (now() at time zone p.time_zone)::date into hoy from public.providers p where p.id = y.provider_id;
  tope := (hoy + interval '5 years')::date;
  if y.to_year is not null then
    tope := least(tope, make_date(y.to_year, 12, 31));
  end if;
  for f in
    select x.f from generate_series(extract(year from hoy)::int, extract(year from tope)::int) a
    cross join lateral (select private.fecha_anual(y.holiday, y.month, y.day, a) as f) x
    where x.f >= hoy and x.f <= tope and (y.filled_until is null or x.f > y.filled_until)
  loop
    insert into public.calendar_blocks (provider_id, group_id, kind, reason, day, yearly)
    values (y.provider_id, y.id, 'cerrado', y.name, f, true)
    returning id into bloqueo;
    insert into public.availability (resource_id, from_date, to_date, block_id)
    select r, f, f, bloqueo from private.recursos_de(y.provider_id, null) r;
  end loop;
  update public.yearly_closures set filled_until = greatest(filled_until, tope) where id = y.id;
end;
$$;

create function private.llenar_todos_anuales() returns void
language plpgsql security definer set search_path = '' as $$
declare
  y uuid;
begin
  -- Las que ya terminaron salen de la lista; sus bloqueos pasados quedan como historial.
  delete from public.yearly_closures where to_year < extract(year from current_date)::int;
  for y in select id from public.yearly_closures
           where filled_until is null or (to_year is null or to_year > extract(year from filled_until))
  loop
    perform private.llenar_anuales(y);
  end loop;
end;
$$;
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('llenar-fechas-anuales', '15 9 * * *', 'select private.llenar_todos_anuales()');
  end if;
end;
$$;

-- Un servicio nuevo también cierra los días que el negocio completo tiene cerrados: copia los
-- cierres que ya tienen sus demás recursos.
create function private.heredar_cierres() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.availability (resource_id, weekday, shift_id, from_date, to_date, block_id)
  select distinct new.resource_id, a.weekday, a.shift_id, a.from_date, a.to_date, a.block_id
  from public.resources r
  join public.calendar_blocks c on c.provider_id = r.provider_id and c.service_id is null
  join public.availability a on a.block_id = c.id and a.resource_id <> r.id
  where r.id = new.resource_id and coalesce(a.to_date, current_date) >= current_date - 1
    and not exists (select 1 from public.availability x where x.resource_id = r.id and x.block_id = c.id);
  return null;
end;
$$;
create trigger service_resources_heredar after insert on public.service_resources
  for each row execute function private.heredar_cierres();

-- ============================================================ Lo que ve y guarda el proveedor
-- Toda la lista: los días festivos y los propios, con la próxima fecha y si los cierra.
create function public.list_yearly_closures(p_provider uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  hoy date := (now() at time zone p.time_zone)::date;
  anio int := extract(year from hoy)::int;
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', z.id, 'clave', z.clave, 'nombre', z.nombre, 'grupo', z.grupo, 'mes', z.month, 'dia', z.day,
      'proxima', z.proxima, 'activo', z.id is not null, 'hasta', z.to_year)
      order by z.proxima, z.nombre), '[]')
    from (
      select x.*, case when private.fecha_anual(x.clave, x.month, x.day, anio) >= hoy
                       then private.fecha_anual(x.clave, x.month, x.day, anio)
                       else private.fecha_anual(x.clave, x.month, x.day, anio + 1) end as proxima
      from (
        select y.id, f.clave, f.nombre, case when f.oficial then 'oficial' else 'costumbre' end as grupo,
               null::int as month, null::int as day, y.to_year
        from private.festivos() f
        left join public.yearly_closures y on y.provider_id = p.id and y.holiday = f.clave
        union all
        select y.id, null, y.name, 'propio', y.month, y.day, y.to_year
        from public.yearly_closures y where y.provider_id = p.id and y.holiday is null) x) z);
end;
$$;

-- Guarda la lista completa: lo que no venga se quita. `hasta` = último año; vacío = siempre.
-- Devuelve las fechas que ya tienen reserva (la reserva se conserva).
create function public.save_yearly_closures(p_provider uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  hoy date := (now() at time zone p.time_zone)::date;
  x record;
  y public.yearly_closures;
  quedan uuid[] := '{}';
  primera date;
  nuevas uuid[] := '{}';
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 60 then
    perform private.error_reserva('ORINV', 'Puedes tener hasta 60 fechas');
  end if;
  if jsonb_array_length(p_items) > 0 and not exists (select 1 from private.recursos_de(p.id, null)) then
    perform private.error_reserva('ORINV', 'Primero publica un servicio');
  end if;
  -- Dos guardados a la vez se hacen uno después del otro.
  perform 1 from public.providers where id = p.id for update;

  for x in select * from jsonb_to_recordset(p_items)
                as t(id uuid, clave text, nombre text, mes int, dia int, hasta int) loop
    if x.clave is not null then
      select f.nombre into x.nombre from private.festivos() f where f.clave = x.clave;
      if x.nombre is null then
        perform private.error_reserva('ORINV', 'Día festivo desconocido');
      end if;
      x.mes := null;
      x.dia := null;
    else
      if char_length(btrim(coalesce(x.nombre, ''))) not between 1 and 60 then
        perform private.error_reserva('ORINV', 'Escribe un nombre de hasta 60 letras para tu fecha');
      end if;
      -- 2028 es bisiesto: acepta el 29 de febrero y rechaza el 31 de abril.
      if x.mes is null or x.mes not between 1 and 12 or x.dia is null or x.dia < 1
         or x.dia > extract(day from make_date(2028, x.mes, 1) + interval '1 month - 1 day') then
        perform private.error_reserva('ORINV', 'Esa fecha no existe en el calendario');
      end if;
    end if;
    primera := private.fecha_anual(x.clave, x.mes, x.dia, extract(year from hoy)::int);
    if primera < hoy then
      primera := private.fecha_anual(x.clave, x.mes, x.dia, extract(year from hoy)::int + 1);
    end if;
    if x.hasta is not null and (x.hasta < extract(year from primera) or x.hasta > extract(year from hoy) + 10) then
      perform private.error_reserva('ORINV', 'Elige hasta qué año cierras ' || x.nombre);
    end if;

    y := null;
    if x.clave is not null then
      select * into y from public.yearly_closures where provider_id = p.id and holiday = x.clave;
    elsif x.id is not null then
      select * into y from public.yearly_closures
      where provider_id = p.id and id = x.id and month = x.mes and day = x.dia;
    end if;
    if y.id is null then
      insert into public.yearly_closures (provider_id, holiday, name, month, day, to_year)
      values (p.id, x.clave, btrim(x.nombre), x.mes, x.dia, x.hasta)
      on conflict (provider_id, holiday) do update set to_year = excluded.to_year
      returning * into y;
      nuevas := nuevas || y.id;
    else
      update public.yearly_closures set name = btrim(x.nombre), to_year = x.hasta,
        -- Si se acorta, lo que sobra se borra y podrá volver a crearse si luego se alarga.
        filled_until = case when x.hasta is null then filled_until
                            else least(filled_until, make_date(x.hasta, 12, 31)) end
      where id = y.id;
      delete from public.calendar_blocks
      where group_id = y.id and yearly and day > make_date(x.hasta, 12, 31);
      update public.calendar_blocks set reason = btrim(x.nombre)
      where group_id = y.id and yearly and reason is distinct from btrim(x.nombre);
    end if;
    quedan := quedan || y.id;
    perform private.llenar_anuales(y.id);
  end loop;

  delete from public.calendar_blocks c using public.yearly_closures q
  where c.group_id = q.id and c.yearly and q.provider_id = p.id and q.id <> all (quedan) and c.day >= hoy;
  delete from public.yearly_closures where provider_id = p.id and id <> all (quedan);

  return jsonb_build_object('guardadas', cardinality(quedan), 'conflicts', (
    select coalesce(jsonb_agg(distinct c.day order by c.day), '[]')
    from public.calendar_blocks c
    join public.bookings b on b.provider_id = p.id
      and b.status in ('esperando_pago', 'confirmada', 'anticipo_pagado', 'pagada')
      and (lower(b.during) at time zone p.time_zone)::date = c.day
    where c.group_id = any (nuevas)));
end;
$$;

-- Quitar desde el calendario: un solo año, o (p_group) la fecha completa de la lista.
create or replace function public.unblock_dates(p_block uuid, p_group boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare
  grupo uuid;
  n int;
begin
  select c.group_id into grupo
  from public.calendar_blocks c join public.providers p on p.id = c.provider_id
  where c.id = p_block and p.owner_id = auth.uid();
  if grupo is null then
    perform private.error_reserva('ORNFD', 'Ese bloqueo ya no existe');
  end if;
  delete from public.calendar_blocks
  where id = p_block or (p_group and group_id = grupo);
  get diagnostics n = row_count;
  -- Si era la única vez que quedaba, también sale de la lista.
  delete from public.yearly_closures y
  where y.id = grupo and (p_group or (y.to_year is not null and not exists (
    select 1 from public.calendar_blocks c where c.group_id = grupo and c.day >= current_date - 1)));
  return n;
end;
$$;

revoke execute on function private.festivos(), private.pascua(int), private.enesimo(int, int, int, int),
  private.fecha_anual(text, int, int, int), private.llenar_anuales(uuid), private.llenar_todos_anuales(),
  private.heredar_cierres() from public, anon, authenticated;
revoke execute on function public.list_yearly_closures(uuid) from public, anon;
revoke execute on function public.save_yearly_closures(uuid, jsonb) from public, anon;
grant execute on function public.list_yearly_closures(uuid) to authenticated;
grant execute on function public.save_yearly_closures(uuid, jsonb) to authenticated;
