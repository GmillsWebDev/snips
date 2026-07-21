-- =====================
-- notification_log: support waitlist notifications
-- =====================

-- A waitlist notification has no booking yet (that's the whole point —
-- the customer is being invited to book a slot that just opened up), so
-- booking_id can no longer be required. customer_id lets us log the
-- recipient directly in that case.

ALTER TABLE public.notification_log
  ALTER COLUMN booking_id DROP NOT NULL;

ALTER TABLE public.notification_log
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE;
