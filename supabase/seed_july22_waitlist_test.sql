-- =============================================================
-- Snips — 22 July 2026 fully-booked day, for testing the waitlist feature
-- Depends on seed.sql having been run first (shop, barber, chair, services).
-- Wednesday, within the default 28-day booking window of "today" (21 Jul 2026).
-- Turns waitlist_enabled ON for the test shop, then books out every minute
-- of the 09:00–17:00 working day back-to-back so that ALL THREE services
-- return zero available slots on this date — this is what triggers the
-- "Join waitlist" card on /book/snips-test.
-- Safe to re-run (all inserts use ON CONFLICT DO NOTHING with fixed UUIDs).
-- Undo: run seed_july22_waitlist_test_undo.sql
-- =============================================================

do $$
declare
  v_shop_id   uuid := 'a1000000-0000-0000-0000-000000000001';
  v_barber_id uuid := '1d2ff0e5-b5dc-4cff-8f91-ce7cd86eb4d8';
  v_chair_id  uuid := '1ffc2e38-c504-4804-97ec-c0f464e767b5';

  -- Service IDs (looked up by name — not fixed UUIDs in base seed)
  v_svc_fade     uuid;
  v_svc_beard    uuid;
  v_svc_cutbeard uuid;

  -- Fixed customer UUIDs (8 guests, 2 bookings each)
  v_c1 uuid := 'f1000000-0000-0000-0000-000000000001'; -- Freddie Hughes
  v_c2 uuid := 'f1000000-0000-0000-0000-000000000002'; -- Aaron Clarke
  v_c3 uuid := 'f1000000-0000-0000-0000-000000000003'; -- Ben Foster
  v_c4 uuid := 'f1000000-0000-0000-0000-000000000004'; -- Callum Reed
  v_c5 uuid := 'f1000000-0000-0000-0000-000000000005'; -- Dean Whitmore
  v_c6 uuid := 'f1000000-0000-0000-0000-000000000006'; -- Ethan Marsh
  v_c7 uuid := 'f1000000-0000-0000-0000-000000000007'; -- Finn Doyle
  v_c8 uuid := 'f1000000-0000-0000-0000-000000000008'; -- Grant Sullivan
begin

  select id into v_svc_fade     from public.services where shop_id = v_shop_id and name = 'Skin Fade'   limit 1;
  select id into v_svc_beard    from public.services where shop_id = v_shop_id and name = 'Beard Trim'  limit 1;
  select id into v_svc_cutbeard from public.services where shop_id = v_shop_id and name = 'Cut & Beard' limit 1;

  -- -------------------------
  -- Turn the waitlist on for the test shop
  -- -------------------------
  update public.shop_preferences
    set waitlist_enabled = true, waitlist_mode = 'fifo'
    where shop_id = v_shop_id;

  -- -------------------------
  -- Customers (guests, no auth user required)
  -- -------------------------
  insert into public.customers (id, shop_id, first_name, last_name, email, phone, is_guest)
  values
    (v_c1, v_shop_id, 'Freddie', 'Hughes',   'freddie.hughes@example.com',  '07700900101', true),
    (v_c2, v_shop_id, 'Aaron',   'Clarke',   'aaron.clarke@example.com',    '07700900102', true),
    (v_c3, v_shop_id, 'Ben',     'Foster',   'ben.foster@example.com',      '07700900103', true),
    (v_c4, v_shop_id, 'Callum',  'Reed',     'callum.reed@example.com',     '07700900104', true),
    (v_c5, v_shop_id, 'Dean',    'Whitmore', 'dean.whitmore@example.com',   '07700900105', true),
    (v_c6, v_shop_id, 'Ethan',   'Marsh',    'ethan.marsh@example.com',     '07700900106', true),
    (v_c7, v_shop_id, 'Finn',    'Doyle',    'finn.doyle@example.com',      '07700900107', true),
    (v_c8, v_shop_id, 'Grant',   'Sullivan', 'grant.sullivan@example.com',  '07700900108', true)
  on conflict (id) do nothing;

  -- -------------------------
  -- Bookings — 22 Jul 2026 (Wed), back-to-back 09:00–17:00, no gaps.
  -- Four repeating 120-min blocks: Cut&Beard(45) + Beard(15) + Fade(30) + Fade(30).
  -- Because every minute of the working day is covered by a pending/accepted
  -- booking, get-available-slots returns [] for Skin Fade, Beard Trim AND
  -- Cut & Beard alike, regardless of each service's own slot granularity.
  -- All times Europe/London BST (+01).
  -- -------------------------
  insert into public.bookings (id, shop_id, customer_id, barber_id, chair_id, service_id, start_at, end_at, status)
  values

  -- ── Block 1: 09:00–11:00 ────────────────────────────────────
  ('f2000000-0000-0000-0000-000000000001', v_shop_id, v_c1, v_barber_id, v_chair_id, v_svc_cutbeard, '2026-07-29 09:00:00+01', '2026-07-29 09:45:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000002', v_shop_id, v_c2, v_barber_id, v_chair_id, v_svc_beard,    '2026-07-29 09:45:00+01', '2026-07-29 10:00:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000003', v_shop_id, v_c3, v_barber_id, v_chair_id, v_svc_fade,     '2026-07-29 10:00:00+01', '2026-07-29 10:30:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000004', v_shop_id, v_c4, v_barber_id, v_chair_id, v_svc_fade,     '2026-07-29 10:30:00+01', '2026-07-29 11:00:00+01', 'accepted'),

  -- ── Block 2: 11:00–13:00 ────────────────────────────────────
  ('f2000000-0000-0000-0000-000000000005', v_shop_id, v_c5, v_barber_id, v_chair_id, v_svc_cutbeard, '2026-07-29 11:00:00+01', '2026-07-29 11:45:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000006', v_shop_id, v_c6, v_barber_id, v_chair_id, v_svc_beard,    '2026-07-29 11:45:00+01', '2026-07-29 12:00:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000007', v_shop_id, v_c7, v_barber_id, v_chair_id, v_svc_fade,     '2026-07-29 12:00:00+01', '2026-07-29 12:30:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000008', v_shop_id, v_c8, v_barber_id, v_chair_id, v_svc_fade,     '2026-07-29 12:30:00+01', '2026-07-29 13:00:00+01', 'accepted'),

  -- ── Block 3: 13:00–15:00 ────────────────────────────────────
  ('f2000000-0000-0000-0000-000000000009', v_shop_id, v_c1, v_barber_id, v_chair_id, v_svc_cutbeard, '2026-07-29 13:00:00+01', '2026-07-29 13:45:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000010', v_shop_id, v_c2, v_barber_id, v_chair_id, v_svc_beard,    '2026-07-29 13:45:00+01', '2026-07-29 14:00:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000011', v_shop_id, v_c3, v_barber_id, v_chair_id, v_svc_fade,     '2026-07-29 14:00:00+01', '2026-07-29 14:30:00+01', 'accepted'),
  ('f2000000-0000-0000-0000-000000000012', v_shop_id, v_c4, v_barber_id, v_chair_id, v_svc_fade,     '2026-07-29 14:30:00+01', '2026-07-29 15:00:00+01', 'accepted'),

  -- ── Block 4: 15:00–17:00 — still pending, tests that "pending" also blocks slots
  ('f2000000-0000-0000-0000-000000000013', v_shop_id, v_c5, v_barber_id, v_chair_id, v_svc_cutbeard, '2026-07-29 15:00:00+01', '2026-07-29 15:45:00+01', 'pending'),
  ('f2000000-0000-0000-0000-000000000014', v_shop_id, v_c6, v_barber_id, v_chair_id, v_svc_beard,    '2026-07-29 15:45:00+01', '2026-07-29 16:00:00+01', 'pending'),
  ('f2000000-0000-0000-0000-000000000015', v_shop_id, v_c7, v_barber_id, v_chair_id, v_svc_fade,     '2026-07-29 16:00:00+01', '2026-07-29 16:30:00+01', 'pending'),
  ('f2000000-0000-0000-0000-000000000016', v_shop_id, v_c8, v_barber_id, v_chair_id, v_svc_fade,     '2026-07-29 16:30:00+01', '2026-07-29 17:00:00+01', 'pending')

  on conflict (id) do nothing;

end $$;
