-- RF-064: las listas vacías dicen su tipo, como pide el analizador de la base (db lint).
-- Las funciones hacen exactamente lo mismo.

create or replace function public.block_dates(
  p_provider uuid, p_dates date[], p_shift uuid default null, p_service uuid default null,
  p_kind text default 'cerrado', p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.providers;
  grupo uuid := gen_random_uuid();
  dia date;
  bloqueo uuid;
  recurso uuid;
  horas tstzmultirange;
  nuevas int;
  hubo boolean;
  bloqueadas jsonb := '[]'::jsonb;
  ocupadas jsonb := '[]'::jsonb;
  repetidas jsonb := '[]'::jsonb;
begin
  p := private.negocio_para_bloquear(p_provider, p_shift, p_service);
  if p_dates is null or cardinality(p_dates) = 0 or array_position(p_dates, null) is not null then
    perform private.error_reserva('ORINV', 'Elige al menos una fecha');
  end if;
  if cardinality(p_dates) > 366 then
    perform private.error_reserva('ORINV', 'Puedes bloquear hasta un año a la vez');
  end if;
  if p_kind is null or p_kind not in ('cerrado', 'vendido_fuera') then
    perform private.error_reserva('ORINV', 'Tipo de bloqueo desconocido');
  end if;
  if char_length(btrim(p_reason)) > 120 then
    perform private.error_reserva('ORINV', 'El motivo puede tener hasta 120 letras');
  end if;
  if exists (select 1 from unnest(p_dates) d where d < (now() at time zone p.time_zone)::date) then
    perform private.error_reserva('ORINV', 'No puedes bloquear fechas que ya pasaron');
  end if;
  if not exists (select 1 from public.shifts where provider_id = p.id) then
    perform private.error_reserva('ORINV', 'Primero da de alta tus horarios');
  end if;
  if not exists (select 1 from private.recursos_de(p.id, p_service)) then
    perform private.error_reserva('ORINV', 'Primero publica un servicio');
  end if;
  perform private.expirar_reservas();

  for dia in select distinct d from unnest(p_dates) d order by d loop
    select range_agg(private.rango_turno(sh.id, dia)) into horas
    from public.shifts sh where sh.provider_id = p.id and (p_shift is null or sh.id = p_shift);
    hubo := false;
    begin
      insert into public.calendar_blocks (provider_id, group_id, service_id, kind, reason, day, shift_id)
      values (p.id, grupo, p_service, p_kind, nullif(btrim(p_reason), ''), dia, p_shift)
      returning id into bloqueo;
      for recurso in select * from private.recursos_de(p.id, p_service) loop
        if exists (select 1 from public.resource_slots rs
                   where rs.resource_id = recurso and rs.during && horas
                     and rs.kind in ('reserva', 'apartado_temporal')) then
          raise exclusion_violation;
        end if;
        -- Solo las horas que otro bloqueo no cubre ya.
        insert into public.resource_slots (resource_id, during, kind, block_id)
        select recurso, h, 'bloqueo', bloqueo
        from unnest(horas - coalesce(
          (select range_agg(rs.during) from public.resource_slots rs
           where rs.resource_id = recurso and rs.during && horas), '{}'::tstzmultirange)) h;
        get diagnostics nuevas = row_count;
        hubo := hubo or nuevas > 0;
        if p_shift is null and not exists (
          select 1 from public.availability a
          where a.resource_id = recurso and a.weekday is null and a.shift_id is null
            and a.from_date = dia and a.to_date = dia) then
          insert into public.availability (resource_id, from_date, to_date, block_id)
          values (recurso, dia, dia, bloqueo);
          hubo := true;
        end if;
      end loop;
      if hubo then
        bloqueadas := bloqueadas || jsonb_build_object('blockId', bloqueo, 'date', dia);
      else
        delete from public.calendar_blocks where id = bloqueo;
        repetidas := repetidas || to_jsonb(dia);
      end if;
    exception when exclusion_violation then
      -- Hay una reserva (quizá de este mismo instante): esa fecha queda como estaba.
      ocupadas := ocupadas || to_jsonb(dia);
    end;
  end loop;
  return jsonb_build_object('groupId', grupo, 'blocked', bloqueadas, 'conflicts', ocupadas,
                            'already', repetidas);
end;
$$;

create or replace function public.save_yearly_closures(p_provider uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  hoy date := (now() at time zone p.time_zone)::date;
  x record;
  y public.yearly_closures;
  quedan uuid[] := '{}'::uuid[];
  primera date;
  nuevas uuid[] := '{}'::uuid[];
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
