-- =============================================
-- Security fix (H2, High): both "Customers can create bookings" (bookings
-- INSERT) and "Anyone can create a customer record" (customers INSERT) were
-- `with check (true)` — i.e. RLS imposed NO constraint on these inserts.
-- Confirmed live against jottem-staging: an anon-key INSERT with bogus
-- foreign keys returned 23503 (FK violation), not 42501 (RLS denied) — proving
-- RLS was letting the write through, and only referential integrity stopped
-- garbage rows. With real ids (all obtainable), an anon caller could insert
-- arbitrary bookings (calendar DoS — fill a competitor's open slots, which
-- the bookings_no_overlap exclusion constraint then uses to reject real
-- customers) or arbitrary customers rows (including with an attacker-chosen
-- user_id, folded in here as L4 — resolveCustomerRows claims rows by user_id,
-- so a planted row could surface under a victim's own dashboard).
--
-- Confirmed by grep before writing this migration: no code path anywhere in
-- app/src inserts into bookings or customers via the anon/authenticated
-- client — every insert (guest and authenticated booking, resolveCustomer,
-- manual admin booking entry) goes through createSupabaseAdminClient()
-- (service role, bypasses RLS entirely). These two policies were therefore
-- pure attack surface with zero legitimate use — tightening them changes
-- nothing about how the app actually works.
-- =============================================

drop policy if exists "Customers can create bookings" on public.bookings;
create policy "Customers can create bookings"
  on public.bookings for insert
  with check (
    customer_id in (select id from public.customers where user_id = auth.uid())
  );

drop policy if exists "Anyone can create a customer record" on public.customers;
create policy "Authenticated users can create their own customer record"
  on public.customers for insert
  with check (user_id = auth.uid());
