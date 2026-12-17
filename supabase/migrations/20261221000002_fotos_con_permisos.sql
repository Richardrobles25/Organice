-- RF-085, RF-094 · Las fotos de un servicio que todavía no se publica se revisan junto con sus permisos
-- (decisión de Ricardo, 16/12/2026). `primera` las distingue de las que se agregan a un servicio ya
-- publicado, que se quedan en la cola de Fotos.
drop function public.admin_fotos();
create function public.admin_fotos()
returns table (id uuid, url text, seccion text, principal boolean, subida timestamptz,
               negocio uuid, nombre_negocio text, servicio uuid, nombre_servicio text, primera boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('moderar');
  return query
    select m.id, m.url, m.section, m.is_main, m.created_at, p.id, p.name, s.id, s.name,
           coalesce(not s.active, false)
    from public.media m
    join public.providers p on p.id = m.provider_id and p.status = 'aprobado'
    left join public.services s on s.id = m.service_id
    where m.type = 'foto' and m.moderation_status = 'pendiente'
      and (m.service_id is null or s.active or s.publish_requested)
    order by m.created_at, m.id;
end;
$$;
revoke execute on function public.admin_fotos() from public, anon;
grant execute on function public.admin_fotos() to authenticated;
