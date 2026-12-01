-- Home address is no longer collected at /register (decided 2026-12-01).
-- Nothing in the app reads it yet, and the purpose it was collected for —
-- a "shops near home" proximity search — isn't built, so requiring it failed
-- UK GDPR data minimisation / purpose limitation. /register now creates a
-- customer_profiles row with just date_of_birth + phone; the address is an
-- optional, self-service addition via /account's "Home address" card, which
-- can also clear it again.
--
-- When proximity search is built, it only needs a postcode (or its outward
-- code) — collect that, optionally, alongside the feature itself.
alter table public.customer_profiles
  alter column address_line1 drop not null,
  alter column town_city drop not null,
  alter column postcode drop not null;
