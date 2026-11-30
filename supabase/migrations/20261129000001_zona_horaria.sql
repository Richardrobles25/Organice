-- Cimiento 1.8 · Zona horaria de cada proveedor.
-- Las horas de un evento se muestran y se calculan en la zona del lugar donde ocurre, no en la de
-- quien mira la app. Hoy todo es Tepic, pero incluso en Nayarit hay dos zonas: Bahía de Banderas
-- (Nuevo Vallarta) usa la hora del centro, una hora más que Tepic.
--
-- Solo se permiten las zonas de México (base de datos de zonas horarias IANA).

alter table public.providers
  add column time_zone text not null default 'America/Mazatlan'
    check (time_zone in (
      'America/Tijuana',        -- Baja California
      'America/Hermosillo',     -- Sonora
      'America/Mazatlan',       -- Nayarit (Tepic), Sinaloa, Baja California Sur
      'America/Bahia_Banderas', -- Bahía de Banderas, Nayarit
      'America/Chihuahua',      -- Chihuahua
      'America/Ciudad_Juarez',  -- Ciudad Juárez
      'America/Ojinaga',        -- Ojinaga
      'America/Mexico_City',    -- Centro del país
      'America/Monterrey',      -- Nuevo León, Coahuila, Tamaulipas
      'America/Matamoros',      -- Matamoros y frontera de Tamaulipas
      'America/Merida',         -- Yucatán y Campeche
      'America/Cancun'          -- Quintana Roo
    ));

comment on column public.providers.time_zone is
  'Zona horaria del negocio. Las fechas y horas de sus servicios y reservas se muestran y calculan aquí.';

-- Es información pública, como la colonia: la ve cualquiera y el dueño la elige al dar de alta su negocio.
grant select (time_zone) on public.providers to anon, authenticated;
grant insert (time_zone), update (time_zone) on public.providers to authenticated;
