-- =====================
-- 1. shop_preferences: waitlist config
-- =====================

ALTER TABLE public.shop_preferences
  ADD COLUMN IF NOT EXISTS waitlist_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS waitlist_mode text NOT NULL DEFAULT 'fifo'
    CHECK (waitlist_mode IN ('fifo', 'broadcast'));

-- =====================
-- 2. waitlist_entries
-- =====================

CREATE TABLE public.waitlist_entries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id         uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id     uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  service_id      uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  requested_date  date NOT NULL,
  position        integer NOT NULL DEFAULT 0,
  status          text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'notified', 'booked', 'expired', 'closed')),
  notified_at     timestamptz NULL,
  expires_at      timestamptz NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, customer_id, service_id, requested_date)
);

CREATE INDEX ON public.waitlist_entries (shop_id, requested_date, service_id, position);
CREATE INDEX ON public.waitlist_entries (customer_id);
CREATE INDEX ON public.waitlist_entries (status, expires_at);

-- =====================
-- 3. RLS
-- =====================

ALTER TABLE public.waitlist_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY waitlist_customer_read ON public.waitlist_entries
  FOR SELECT USING (
    customer_id IN (
      SELECT id FROM public.customers WHERE user_id = auth.uid()
    )
  );

CREATE POLICY waitlist_customer_insert ON public.waitlist_entries
  FOR INSERT WITH CHECK (
    customer_id IN (
      SELECT id FROM public.customers WHERE user_id = auth.uid()
    )
  );

CREATE POLICY waitlist_customer_update ON public.waitlist_entries
  FOR UPDATE USING (
    customer_id IN (
      SELECT id FROM public.customers WHERE user_id = auth.uid()
    )
  );

CREATE POLICY waitlist_admin_all ON public.waitlist_entries
  FOR ALL USING (
    shop_id IN (
      SELECT shop_id FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'owner'
    )
  );
