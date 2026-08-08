-- notification_log's type CHECK constraint predates the loyalty tier–reached
-- email; without this, logging that send would violate the constraint.
ALTER TABLE public.notification_log
  DROP CONSTRAINT IF EXISTS notification_log_type_check;

ALTER TABLE public.notification_log
  ADD CONSTRAINT notification_log_type_check
  CHECK (type IN ('confirmation', 'reminder', 'accepted', 'rejected', 'cancelled', 'waitlist', 'review_invite', 'loyalty_tier_reached'));
