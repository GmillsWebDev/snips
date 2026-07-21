-- =====================
-- 1. Drop the existing unique constraint
-- =====================

-- The constraint applies regardless of status, which blocks a customer
-- from rejoining the waitlist for the same shop/service/date after
-- leaving (status = 'closed') or expiring (status = 'expired').

ALTER TABLE public.waitlist_entries
  DROP CONSTRAINT waitlist_entries_shop_id_customer_id_service_id_requested_d_key;

-- =====================
-- 2. Replace with a partial unique index covering active entries only
-- =====================

CREATE UNIQUE INDEX waitlist_entries_active_unique
  ON public.waitlist_entries (shop_id, customer_id, service_id, requested_date)
  WHERE status IN ('waiting', 'notified');
