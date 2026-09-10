-- =============================================
-- platform_feature_flags — platform-wide (not
-- shop-scoped) operational kill switches for
-- third-party integrations. Read only via the
-- service-role admin client from server code —
-- no anon/authenticated access, since this is an
-- ops-level control, not a shop-owner setting
-- (compare shop_preferences, which is per-shop
-- and owner-editable).
--
-- Kept deliberately minimal (key + enabled) —
-- add more flags as rows, not more columns, until
-- there's a concrete need for anything beyond
-- on/off.
-- =============================================

create table public.platform_feature_flags (
  id          uuid        primary key default gen_random_uuid(),
  key         text        not null unique,
  enabled     boolean     not null default true,
  description text,
  updated_at  timestamptz not null default now()
);

insert into public.platform_feature_flags (key, enabled, description) values
  ('turnstile_enabled', true, 'Cloudflare Turnstile bot protection on login, register, and public booking. Disable if Turnstile itself is degraded/unavailable and blocking real users.');

-- =====================
-- RLS
-- =====================
alter table public.platform_feature_flags enable row level security;

-- No policies — the service-role admin client bypasses RLS entirely, which
-- is the only client ever meant to touch this table. Never expose read or
-- write access to anon/authenticated roles.

-- =============================================
-- updated_at trigger — reuses handle_updated_at()
-- defined in 20260418000000_create_client_branding.sql
-- =============================================
create trigger set_platform_feature_flags_updated_at
  before update on public.platform_feature_flags
  for each row execute function public.handle_updated_at();
