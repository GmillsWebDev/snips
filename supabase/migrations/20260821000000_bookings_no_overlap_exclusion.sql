-- Prevent double-booking under real concurrency, not just the common case.
--
-- The existing `enforce_booking_no_overlap` trigger (see
-- 20260414174423_booking_overlap_protection.sql) runs a plain
-- SELECT EXISTS(...) check before insert, which is not race-safe under
-- Postgres's default READ COMMITTED isolation: two concurrent transactions
-- can both pass the check before either has committed. Confirmed live
-- (2026-08-21) via two simultaneous guest bookings for the identical slot
-- on snips-test — both succeeded, producing two overlapping 'pending'
-- bookings for the same barber.
--
-- That same migration also created a create_booking() function using
-- pg_advisory_xact_lock to serialise concurrent requests for the same
-- barber+start_time — but the app never actually calls it. The real
-- booking-creation code path, (public)/book/[slug]/+page.server.ts's
-- `confirm` action, does a plain `.insert()`, so that lock has been dead
-- code since it was written.
--
-- Fix: enforce this at the database level with a GiST exclusion
-- constraint instead, so it's physically impossible regardless of which
-- code path performs the insert — current or future — rather than
-- depending on every insert site remembering to take a lock first.

create extension if not exists btree_gist;

alter table public.bookings
  add constraint bookings_no_overlap
  exclude using gist (
    barber_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  )
  where (status in ('pending', 'accepted'));

-- enforce_booking_no_overlap is left in place deliberately, not removed —
-- it still gives an immediate, friendlier 'BOOKING_OVERLAP' error in the
-- common (non-racing) case. This constraint is what actually closes the
-- race; the trigger remains a nicer first line of defence when there's no
-- race to begin with. On an actual race, the constraint is what fires,
-- surfacing as Postgres error code 23P01 — see the app-side handling
-- added alongside this migration in the booking confirm action.
