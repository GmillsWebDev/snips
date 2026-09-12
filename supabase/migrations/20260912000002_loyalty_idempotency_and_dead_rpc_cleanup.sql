-- =============================================
-- Security fix (H1 part 2, High): awardLoyaltyPoints in on-booking-updated
-- is not idempotent — it inserts a loyalty_points_log row and does
-- loyalty_points = old + points on every call, with nothing stopping a
-- replayed/forged webhook call (see the shared-secret fix shipped alongside
-- this migration) from stacking the award again. A unique partial index is
-- the DB-level backstop, matching this project's own established pattern of
-- closing races at the database rather than trusting app-level
-- check-then-insert logic (see bookings_no_overlap, 20260821000000).
-- awardLoyaltyPoints() must catch the resulting 23505 as "already awarded,
-- skip" rather than surfacing it as an error.
-- =============================================

create unique index if not exists loyalty_points_log_one_completion_award
  on public.loyalty_points_log (booking_id)
  where reason = 'booking_completed';

-- =============================================
-- Security fix (M4, Medium): public.create_booking(...) is a SECURITY
-- DEFINER function (bypasses RLS entirely) exposed to anon/authenticated as
-- POST /rest/v1/rpc/create_booking, per PostgREST's default behaviour of
-- exposing every public-schema function. Confirmed dead: the app has never
-- called this RPC (booking creation goes through createSupabaseAdminClient()
-- inserts, not this function) — it was leftover from an early design that
-- was superseded before ever being wired up. Dropped outright rather than
-- just revoking EXECUTE, since it's unused and removing it removes the
-- attack surface entirely instead of leaving a disabled-but-present target.
-- =============================================

drop function if exists public.create_booking(uuid, uuid, uuid, uuid, uuid, timestamptz, timestamptz, text);

-- =============================================
-- Security fix (M5, Medium): "Owners can manage their shop" was `for all
-- using (owner_id = auth.uid())`, which implicitly grants INSERT to any
-- authenticated user (WITH CHECK defaults to the USING clause when omitted,
-- and owner_id = auth.uid() is trivially satisfiable by setting owner_id to
-- yourself). Any logged-in user could self-provision a shops row, firing
-- handle_new_shop() (auto barber+chair) and immediately passing
-- is_shop_owner() for it. This project's model is manual-onboarding-only
-- (see onboarding.md) — shop creation is meant to happen via the service
-- role during that process, never via a user's own authenticated session.
-- Split the policy: SELECT/UPDATE/DELETE keep the existing ownership check;
-- INSERT is explicitly denied for anon/authenticated (the service-role
-- admin client bypasses RLS, so onboarding is unaffected).
-- =============================================

drop policy if exists "Owners can manage their shop" on public.shops;

create policy "Owners can view and update their shop"
  on public.shops for select
  using (owner_id = auth.uid());

create policy "Owners can update their shop"
  on public.shops for update
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "Owners can delete their shop"
  on public.shops for delete
  using (owner_id = auth.uid());

-- Deliberately no INSERT policy for anon/authenticated — shop creation is
-- service-role-only (manual onboarding), matching this project's actual
-- operating model. The pre-existing "Anyone can view active shops by slug"
-- SELECT policy is untouched.

-- =============================================
-- Security fix (M3, Medium): "Anyone can view availability rules" / "Anyone
-- can view blocked slots" were `using (true)` — readable by any anonymous
-- caller across every shop on the platform, not just the one being viewed.
-- Confirmed live: anon SELECT on availability_rules returned real barber ids
-- + working hours (securityTest.md). blocked_slots.reason is free text an
-- owner types (can be more specific than "Holiday") and was exposed the same
-- way. Confirmed by grep before writing this migration: no client-side code
-- anywhere in app/src reads either table directly — the public booking flow
-- gets availability exclusively through get-available-slots, which already
-- runs as the service role. Dropped both anon SELECT policies outright
-- rather than narrowing them; owners/staff already have full access via the
-- existing "Owners can manage..." policies, and admin routes use the
-- service-role admin client regardless of RLS.
-- =============================================

drop policy if exists "Anyone can view availability rules" on public.availability_rules;
drop policy if exists "Anyone can view blocked slots" on public.blocked_slots;
