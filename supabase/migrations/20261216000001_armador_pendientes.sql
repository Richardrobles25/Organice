-- Bloque A4 · Armador de fiesta en 6 pasos (RF-027) y lista de pendientes por tipo de evento (RF-028).
-- Cada tipo de evento tiene una plantilla editable por administración (`event_templates`). La
-- primera vez que el cliente abre su lista, se copia la plantilla a `event_tasks` de su evento; ahí
-- marca lo que ya resolvió. Un pendiente con categoría se da por resuelto en la pantalla cuando el
-- evento ya tiene un servicio de esa categoría.

alter table public.event_tasks
  add column category_slug text,
  add column position int not null default 0,
  add column from_template text;
comment on column public.event_tasks.category_slug is
  'Categoría de servicio que resuelve el pendiente (salones, catering…), si la hay.';
comment on column public.event_tasks.position is 'Orden del pendiente en la lista.';
comment on column public.event_tasks.from_template is
  'Tipo de evento de la plantilla de la que salió; nulo si lo escribió el cliente.';

-- Una sola copia de cada pendiente por evento, aunque se pidan dos veces al mismo tiempo.
create unique index event_tasks_titulo_unico on public.event_tasks (event_id, title);

-- ============================================================ Plantillas
-- `items`: lista de { titulo, esencial, categoria? }. Administración las cambia desde la tabla.
insert into public.event_templates (event_type, items) values
('xv', '[
  {"titulo": "Salón", "esencial": true, "categoria": "salones"},
  {"titulo": "Banquete", "esencial": true, "categoria": "catering"},
  {"titulo": "Pastel", "esencial": true, "categoria": "pasteleria"},
  {"titulo": "Música o DJ", "esencial": true, "categoria": "espectaculos"},
  {"titulo": "Fotografía y video", "esencial": true, "categoria": "fotografia"},
  {"titulo": "Decoración", "esencial": false, "categoria": "decoracion"},
  {"titulo": "Mobiliario", "esencial": false, "categoria": "mobiliario"},
  {"titulo": "Mandar las invitaciones", "esencial": false},
  {"titulo": "Ensayar el vals", "esencial": false}
]'),
('boda', '[
  {"titulo": "Salón", "esencial": true, "categoria": "salones"},
  {"titulo": "Banquete", "esencial": true, "categoria": "catering"},
  {"titulo": "Música o DJ", "esencial": true, "categoria": "espectaculos"},
  {"titulo": "Fotografía y video", "esencial": true, "categoria": "fotografia"},
  {"titulo": "Pastel", "esencial": true, "categoria": "pasteleria"},
  {"titulo": "Decoración", "esencial": false, "categoria": "decoracion"},
  {"titulo": "Mobiliario", "esencial": false, "categoria": "mobiliario"},
  {"titulo": "Mandar las invitaciones", "esencial": false},
  {"titulo": "Apartar la ceremonia", "esencial": false}
]'),
('cumpleanos', '[
  {"titulo": "Salón", "esencial": true, "categoria": "salones"},
  {"titulo": "Comida", "esencial": true, "categoria": "catering"},
  {"titulo": "Pastel", "esencial": true, "categoria": "pasteleria"},
  {"titulo": "Espectáculo o animación", "esencial": false, "categoria": "espectaculos"},
  {"titulo": "Decoración", "esencial": false, "categoria": "decoracion"},
  {"titulo": "Mobiliario", "esencial": false, "categoria": "mobiliario"},
  {"titulo": "Fotografía", "esencial": false, "categoria": "fotografia"},
  {"titulo": "Mandar las invitaciones", "esencial": false}
]'),
('bautizo', '[
  {"titulo": "Salón", "esencial": true, "categoria": "salones"},
  {"titulo": "Comida", "esencial": true, "categoria": "catering"},
  {"titulo": "Pastel", "esencial": true, "categoria": "pasteleria"},
  {"titulo": "Decoración", "esencial": false, "categoria": "decoracion"},
  {"titulo": "Mobiliario", "esencial": false, "categoria": "mobiliario"},
  {"titulo": "Fotografía", "esencial": false, "categoria": "fotografia"},
  {"titulo": "Música", "esencial": false, "categoria": "espectaculos"},
  {"titulo": "Confirmar la fecha en la parroquia", "esencial": true},
  {"titulo": "Mandar las invitaciones", "esencial": false}
]'),
('otro', '[
  {"titulo": "Salón", "esencial": true, "categoria": "salones"},
  {"titulo": "Comida", "esencial": true, "categoria": "catering"},
  {"titulo": "Pastel", "esencial": false, "categoria": "pasteleria"},
  {"titulo": "Espectáculo", "esencial": false, "categoria": "espectaculos"},
  {"titulo": "Decoración", "esencial": false, "categoria": "decoracion"},
  {"titulo": "Mobiliario", "esencial": false, "categoria": "mobiliario"},
  {"titulo": "Fotografía", "esencial": false, "categoria": "fotografia"},
  {"titulo": "Mandar las invitaciones", "esencial": false}
]')
on conflict (event_type) do nothing;

-- El Armador pasa de 3 a 6 pasos: el paso 3 de antes (resumen) ahora es el 6.
update public.events set wizard_step = 6 where status = 'borrador' and wizard_step = 3;

-- ============================================================ armador_pendientes
-- Los pendientes del evento. La primera vez los copia de la plantilla de su tipo. Si el cliente
-- cambió el tipo de evento y no ha marcado nada de la plantilla anterior, la cambia por la nueva.
create function public.armador_pendientes(p_event uuid) returns setof public.event_tasks
language plpgsql security definer set search_path = '' as $$
declare
  ev public.events := private.mi_evento(p_event);
  tipo text;
begin
  tipo := case when exists (select 1 from public.event_templates where event_type = ev.type)
               then ev.type else 'otro' end;

  delete from public.event_tasks
  where event_id = ev.id and from_template is not null and from_template <> tipo
    and not exists (select 1 from public.event_tasks t
                    where t.event_id = ev.id and t.from_template is not null and t.done_at is not null);

  if not exists (select 1 from public.event_tasks where event_id = ev.id and from_template is not null) then
    insert into public.event_tasks (event_id, title, essential, category_slug, position, from_template)
    select ev.id, i.item ->> 'titulo', coalesce((i.item ->> 'esencial')::boolean, false),
           i.item ->> 'categoria', i.n, tipo
    from public.event_templates tp
    cross join lateral jsonb_array_elements(tp.items) with ordinality as i (item, n)
    where tp.event_type = tipo and coalesce(i.item ->> 'titulo', '') <> ''
    on conflict (event_id, title) do nothing;
  end if;

  return query
  select * from public.event_tasks where event_id = ev.id
  order by position, created_at, title;
end;
$$;

revoke execute on function public.armador_pendientes(uuid) from public, anon;
grant execute on function public.armador_pendientes(uuid) to authenticated;
