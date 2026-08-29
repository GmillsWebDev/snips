-- Two-tier cancellation policy, admin-configurable per shop. See
-- PROJECT-LOG.md / barbershop-booking-app-plan.md for the full design —
-- there is no payment integration yet, so the "charge" itself is never
-- something the app can execute; this only gates self-service cancellation
-- timing and lets the admin describe the real-world consequence in their
-- own words.
--
-- cancellation_charge_hours — tier 1 ("charge window"). Self-cancel still
--   works; the customer sees a confirm-before-cancel warning.
-- cancellation_block_hours  — tier 2 ("block window"). 0 means "no hard
--   block tier configured" (a shop can run tier-1-only). When > 0,
--   self-cancel is disabled entirely inside this window and the customer
--   must contact the shop directly.
-- cancellation_policy_wording — free text, admin-authored, shown to
--   customers both at booking time and at cancel time. No structured
--   charge percentage is stored anywhere.
ALTER TABLE shop_preferences
  ADD COLUMN IF NOT EXISTS cancellation_policy_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancellation_charge_hours integer NOT NULL DEFAULT 24,
  ADD COLUMN IF NOT EXISTS cancellation_block_hours integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cancellation_policy_wording text NULL;
