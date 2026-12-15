-- RF-067 · Nombres fijos de los turnos: Mañana, Tarde, Noche, Día completo u otro que escriba el
-- proveedor (decisión de Ricardo, 15/12/2026). Antes nacían como Matutino y Vespertino.

create or replace function private.crear_turnos_iniciales(p_negocio uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.shifts (provider_id, name, start_time, end_time)
  select p_negocio, t.name, t.start_time, t.end_time
  from (values
    ('Mañana', time '10:00', time '15:00'),
    ('Noche', time '18:00', time '01:00')  -- termina después de medianoche
  ) as t(name, start_time, end_time)
  where not exists (select 1 from public.shifts s where s.provider_id = p_negocio)
$$;

-- Los que ya existen cambian solo de nombre, según la hora en que empiezan. Si el negocio ya usa
-- ese nombre en otro turno, el suyo se queda como está.
with nuevos as (
  select s.id, s.provider_id,
    case when s.start_time < time '12:00' then 'Mañana'
         when s.start_time < time '18:00' then 'Tarde'
         else 'Noche' end as nombre
  from public.shifts s
  where s.name in ('Matutino', 'Vespertino')
)
update public.shifts s set name = n.nombre
from nuevos n
where s.id = n.id
  and not exists (
    select 1 from public.shifts o where o.provider_id = n.provider_id and o.name = n.nombre)
  and not exists (
    select 1 from nuevos o
    where o.provider_id = n.provider_id and o.nombre = n.nombre and o.id < n.id);
