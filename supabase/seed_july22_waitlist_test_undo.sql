-- =============================================================
-- Snips — undo script for seed_july22_waitlist_test.sql
-- Removes all customers and bookings inserted by that script, and
-- resets waitlist_enabled back to its default (off).
-- Safe to re-run (deletes by fixed UUID, no-ops if already gone).
-- =============================================================

do $$
declare
  v_shop_id uuid := 'a1000000-0000-0000-0000-000000000001';

  -- Booking UUIDs
  v_book_ids uuid[] := array[
    'f2000000-0000-0000-0000-000000000001'::uuid,
    'f2000000-0000-0000-0000-000000000002'::uuid,
    'f2000000-0000-0000-0000-000000000003'::uuid,
    'f2000000-0000-0000-0000-000000000004'::uuid,
    'f2000000-0000-0000-0000-000000000005'::uuid,
    'f2000000-0000-0000-0000-000000000006'::uuid,
    'f2000000-0000-0000-0000-000000000007'::uuid,
    'f2000000-0000-0000-0000-000000000008'::uuid,
    'f2000000-0000-0000-0000-000000000009'::uuid,
    'f2000000-0000-0000-0000-000000000010'::uuid,
    'f2000000-0000-0000-0000-000000000011'::uuid,
    'f2000000-0000-0000-0000-000000000012'::uuid,
    'f2000000-0000-0000-0000-000000000013'::uuid,
    'f2000000-0000-0000-0000-000000000014'::uuid,
    'f2000000-0000-0000-0000-000000000015'::uuid,
    'f2000000-0000-0000-0000-000000000016'::uuid
  ];

  -- Customer UUIDs
  v_cust_ids uuid[] := array[
    'f1000000-0000-0000-0000-000000000001'::uuid,
    'f1000000-0000-0000-0000-000000000002'::uuid,
    'f1000000-0000-0000-0000-000000000003'::uuid,
    'f1000000-0000-0000-0000-000000000004'::uuid,
    'f1000000-0000-0000-0000-000000000005'::uuid,
    'f1000000-0000-0000-0000-000000000006'::uuid,
    'f1000000-0000-0000-0000-000000000007'::uuid,
    'f1000000-0000-0000-0000-000000000008'::uuid
  ];
begin

  -- Also clears any waitlist_entries created against these bookings' date
  -- while testing (cascades are on customer_id, so drop entries first).
  delete from public.waitlist_entries where customer_id = any(v_cust_ids);

  delete from public.bookings  where id = any(v_book_ids);
  delete from public.customers where id = any(v_cust_ids);

  update public.shop_preferences
    set waitlist_enabled = false, waitlist_mode = 'fifo'
    where shop_id = v_shop_id;

end $$;
