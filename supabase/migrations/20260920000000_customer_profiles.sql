-- =============================================
-- customer_profiles
-- One row per real person, keyed by their auth user id — NOT per-shop
-- like `customers` (a person can have multiple `customers` rows across
-- shops, but only one date of birth / home address). Captured at
-- registration time for two purposes: enforcing a minimum registration
-- age, and (later) a "shops near me" proximity search. No geocoding /
-- lat-lng yet — added when that search feature is actually built.
-- UK-only address shape, matching the rest of the app's UK-only scope.
-- =============================================
create table public.customer_profiles (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  date_of_birth  date not null,
  address_line1  text not null,
  address_line2  text,
  town_city      text not null,
  postcode       text not null,
  created_at     timestamptz not null default now()
);

alter table public.customer_profiles enable row level security;

create policy "Customers can manage their own profile"
  on public.customer_profiles for all
  using (user_id = auth.uid());
