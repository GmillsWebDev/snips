-- =============================================
-- Security fix (C1, Critical): handle_new_user() granted an 'owner' role for
-- ANY shop_id found in raw_user_meta_data — which is fully attacker-controlled
-- (populated straight from the public POST /auth/v1/signup `data` object, no
-- app-layer validation in between). A direct signup call with
-- data:{role:"owner", shop_id:"<any shop>"} made the caller a full owner of
-- that shop: every customer's name/email/phone, bookings, the CSV export,
-- loyalty balances, discount codes, schedule. Confirmed live against
-- jottem-staging (see securityTest.md) — user_roles row was created for an
-- attacker-supplied shop_id with zero legitimate authorization.
--
-- Owner roles are already created explicitly during manual onboarding
-- (see onboarding.md Step 3 — a hand-run `insert into user_roles`). This
-- trigger branch was never exercised by the app itself (register/+page.server.ts
-- only ever sends {first_name, last_name} in signup metadata) — it was pure
-- attack surface, not a used feature. Removed entirely rather than gated,
-- since there is no legitimate signup-time need for it.
-- =============================================

create or replace function public.handle_new_user()
returns trigger as $$
begin
  return new;
end;
$$ language plpgsql security definer set search_path = '';

-- =============================================
-- Hardening (L5): SECURITY DEFINER functions without SET search_path are a
-- search-path-hijacking risk in general (a malicious role could create
-- shadowing objects earlier in the resolution path). These already
-- schema-qualify every object they touch (public.*), so this was low risk in
-- practice — but it costs nothing to close while these functions are already
-- being touched, and is the standard hardening Postgres/Supabase recommend
-- for every SECURITY DEFINER function.
-- =============================================

create or replace function public.handle_new_shop()
returns trigger as $$
declare
  v_barber_id uuid;
begin
  if new.plan_type = 'solo' then
    insert into public.barbers (shop_id, user_id, name, is_active)
    values (new.id, new.owner_id, 'Owner', true)
    returning id into v_barber_id;

    insert into public.chairs (shop_id, barber_id, label, is_active)
    values (new.id, v_barber_id, 'Chair 1', true);
  end if;

  return new;
end;
$$ language plpgsql security definer set search_path = '';

create or replace function public.get_my_shop_id()
returns uuid as $$
  select id from public.shops where owner_id = auth.uid() limit 1;
$$ language sql security definer stable set search_path = '';

create or replace function public.get_my_role(p_shop_id uuid)
returns text as $$
  select role from public.user_roles
  where user_id = auth.uid() and shop_id = p_shop_id
  limit 1;
$$ language sql security definer stable set search_path = '';

create or replace function public.is_shop_owner(p_shop_id uuid)
returns boolean as $$
  select exists (
    select 1 from public.shops
    where id = p_shop_id and owner_id = auth.uid()
  );
$$ language sql security definer stable set search_path = '';

create or replace function public.is_shop_barber(p_shop_id uuid)
returns boolean as $$
  select exists (
    select 1 from public.barbers
    where shop_id = p_shop_id and user_id = auth.uid() and is_active = true
  );
$$ language sql security definer stable set search_path = '';

create or replace function public.is_shop_staff(p_shop_id uuid)
returns boolean as $$
  select public.is_shop_owner(p_shop_id) or public.is_shop_barber(p_shop_id);
$$ language sql security definer stable set search_path = '';
