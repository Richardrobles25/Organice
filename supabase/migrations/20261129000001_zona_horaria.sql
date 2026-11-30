-- Cimiento 1.8 · Zona horaria del lugar donde pasa cada cosa.
--
-- Regla: las horas se muestran y se calculan en la zona del LUGAR, no en la de quien mira la app.
--   - Cada EVENTO (la fiesta) tiene la zona de donde se celebra. Todos sus servicios (salón,
--     banquete, mariachi, fotógrafo…) se muestran en esa misma hora, aunque el proveedor venga de
--     otra ciudad.
--   - Cada PROVEEDOR tiene la zona de su negocio: es la que se usa para su agenda y, si el cliente
--     va al proveedor (un salón), también para el evento.
--
-- Hoy todo es Tepic, pero incluso en Nayarit hay dos zonas: Bahía de Banderas (Nuevo Vallarta)
-- usa la hora del centro, una hora más que Tepic, igual que Puerto Vallarta en Jalisco.

-- Solo zonas de México (base de datos de zonas horarias IANA).
create domain public.mx_time_zone as text
  check (value in (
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

-- ============================================================ Proveedor
alter table public.providers
  add column time_zone public.mx_time_zone not null default 'America/Mazatlan';

comment on column public.providers.time_zone is
  'Zona horaria del negocio (B1 la llena según su ubicación en el mapa). Se usa para su agenda.';

-- Pública, como la colonia.
grant select (time_zone) on public.providers to anon, authenticated;
grant insert (time_zone), update (time_zone) on public.providers to authenticated;

-- ============================================================ Evento
alter table public.events
  add column time_zone public.mx_time_zone not null default 'America/Mazatlan';

comment on column public.events.time_zone is
  'Zona horaria del lugar de la fiesta. Al apartar un salón toma la del salón; si es en otro lugar, '
  'la de ese lugar (A4). Todas las reservas del evento se muestran y calculan en esta zona.';

grant insert (time_zone), update (time_zone) on public.events to authenticated;
