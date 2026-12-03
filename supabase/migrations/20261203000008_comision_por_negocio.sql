-- Bloque B1 · RF-095: comisión por negocio que fija administración (decisión de Ricardo, 02/12/2026).
--
-- Por ahora no hay plan Premium: todos pagan la comisión general (`app_settings.comision_gratuito`,
-- 7 %), salvo los negocios a los que administración les pone una a mano (proveedores fundadores).
-- La comisión propia vive en `providers.commission_rate`; el dueño no la puede leer ni cambiar
-- directo (solo con `mis_cuotas()`), y cada cambio queda en la bitácora con su motivo.
--
-- Track A: al crear una reserva, la comisión del proveedor sale de `private.comision_de(negocio)`.

alter table public.providers
  add column commission_rate numeric(5, 4) check (commission_rate between 0 and 1);
comment on column public.providers.commission_rate is
  'Comisión propia que fija administración (proveedores fundadores). Vacía = la general de app_settings.';
-- Sin grant: ni el dueño ni el público la leen o la cambian directo.

-- Comisión que se le cobra a un negocio.
create function private.comision_de(p_negocio uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select commission_rate from public.providers where id = p_negocio),
    (select (value #>> '{}')::numeric from public.app_settings where key = 'comision_gratuito'));
$$;

-- mis_cuotas ya no mira Premium: la comisión propia o la general.
create or replace function public.mis_cuotas()
returns table (comision numeric, tarifa_servicio numeric, tarifa_servicio_activa boolean)
language sql stable security definer set search_path = '' as $$
  select private.comision_de(p.id),
         (select (value ->> 'porcentaje')::numeric from public.app_settings where key = 'tarifa_servicio'),
         (select (value ->> 'activa')::boolean from public.app_settings where key = 'tarifa_servicio')
  from public.providers p
  where p.owner_id = auth.uid();
$$;

-- ¿La cuenta es de administración? (para mostrarle su panel; los permisos los revisa cada función)
create function public.soy_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin();
$$;
revoke execute on function public.soy_admin() from public, anon;
grant execute on function public.soy_admin() to authenticated;

-- Negocios para el panel de administración, con su comisión.
create function public.admin_negocios()
returns table (id uuid, nombre text, municipio text, estado text, status text, dueno text,
  correo text, fundador boolean, comision numeric, comision_propia boolean, creado timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Solo administración' using errcode = '42501';
  end if;
  return query
    select p.id, p.name, p.municipality, p.state, p.status,
           trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, '')),
           u.email::text, p.is_founder, private.comision_de(p.id), p.commission_rate is not null,
           p.created_at
    from public.providers p
    left join public.profiles pr on pr.id = p.owner_id
    left join auth.users u on u.id = p.owner_id
    order by p.created_at desc;
end;
$$;
revoke execute on function public.admin_negocios() from public, anon;
grant execute on function public.admin_negocios() to authenticated;

-- Pone (o quita, con p_tasa vacía) la comisión propia de un negocio. Queda en la bitácora.
create function public.fijar_comision(p_negocio uuid, p_tasa numeric, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  antes public.providers;
  general numeric := (select (value #>> '{}')::numeric from public.app_settings
                      where key = 'comision_gratuito');
begin
  if not private.is_admin() then
    raise exception 'Solo administración' using errcode = '42501';
  end if;
  if p_tasa is not null and (p_tasa < 0 or p_tasa > general) then
    raise exception 'La comisión va de 0 %% a la general (%)', round(general * 100, 1) || ' %'
      using errcode = '22023';
  end if;
  if p_tasa is not null and length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Escribe el motivo (por ejemplo, "fundador")' using errcode = '22023';
  end if;
  select * into antes from public.providers where id = p_negocio for update;
  if not found then
    raise exception 'No existe ese negocio' using errcode = 'P0002';
  end if;

  update public.providers
  set commission_rate = p_tasa, is_founder = p_tasa is not null
  where id = p_negocio;

  insert into public.audit_logs (actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), 'fijar_comision', 'providers', p_negocio,
          jsonb_build_object('comision', antes.commission_rate, 'fundador', antes.is_founder),
          jsonb_build_object('comision', p_tasa, 'fundador', p_tasa is not null,
                             'motivo', nullif(trim(coalesce(p_motivo, '')), '')));
end;
$$;
revoke execute on function public.fijar_comision(uuid, numeric, text) from public, anon;
grant execute on function public.fijar_comision(uuid, numeric, text) to authenticated;
