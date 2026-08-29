-- =============================================
-- client_types — global reference list of shop
-- specializations (e.g. "what kind of clientele
-- does this shop serve"). Not shop-scoped: one
-- shared list every shop's client_type_id points
-- into. Managed via migration, not an admin UI —
-- add new rows with a follow-up migration as the
-- app grows into new verticals.
-- =============================================

create table public.client_types (
  id         uuid        primary key default gen_random_uuid(),
  code       text        not null unique,   -- '001', '002', ... — display/reference number, not the FK target
  name       text        not null,          -- 'Male hair', 'Female hair', 'Unisex hair'
  created_at timestamptz not null default now()
);

-- Fixed UUIDs (not gen_random_uuid()) so this migration is reproducible
-- across environments and shops.client_type_id's default below can
-- reference a known id.
insert into public.client_types (id, code, name) values
  ('c1000000-0000-0000-0000-000000000001', '001', 'Male hair'),
  ('c1000000-0000-0000-0000-000000000002', '002', 'Female hair'),
  ('c1000000-0000-0000-0000-000000000003', '003', 'Unisex hair');

-- =====================
-- RLS
-- =====================
alter table public.client_types enable row level security;

-- Public reference data — needed for booking pages, future shop
-- directory/filtering, etc. No write policy: this table is managed
-- by migration only, not through the app.
create policy "Anyone can view client types"
  on public.client_types for select
  using (true);

-- =============================================
-- shops.client_type_id
-- =============================================

-- Add nullable first so existing rows don't need a value up front...
alter table public.shops
  add column client_type_id uuid references public.client_types(id);

-- ...backfill every existing shop to Male hair (001)...
update public.shops
  set client_type_id = 'c1000000-0000-0000-0000-000000000001'
  where client_type_id is null;

-- ...then lock it down: every shop must have a client type going
-- forward, defaulting new shops to Male hair (001) unless set otherwise.
alter table public.shops
  alter column client_type_id set not null,
  alter column client_type_id set default 'c1000000-0000-0000-0000-000000000001';
