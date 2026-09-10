-- =============================================================
-- Jottem — FBE_Seed_Reverse.sql
-- Undo script for FBE_Seed.sql. Removes all 8 fixed-UUID demo
-- customers and every booking against them — nothing else is touched.
-- Safe to re-run (deletes by fixed UUID, no-ops if already gone).
--
-- No trigger disabling needed here: the DB webhooks on `bookings`
-- only fire on INSERT/UPDATE, never on DELETE, so running this sends
-- no emails and doesn't need the same guard FBE_Seed.sql does.
--
-- Deletion is scoped purely by these fixed customer ids, not by
-- shop_id — there's nothing to fill in, just run it.
-- =============================================================

do $$
declare
  v_cust_ids uuid[] := array[
    'fbe00000-0000-0000-0000-000000000001',
    'fbe00000-0000-0000-0000-000000000002',
    'fbe00000-0000-0000-0000-000000000003',
    'fbe00000-0000-0000-0000-000000000004',
    'fbe00000-0000-0000-0000-000000000005',
    'fbe00000-0000-0000-0000-000000000006',
    'fbe00000-0000-0000-0000-000000000007',
    'fbe00000-0000-0000-0000-000000000008'
  ]::uuid[];
  v_deleted_bookings  int;
  v_deleted_customers int;
begin
  delete from public.bookings where customer_id = any(v_cust_ids);
  get diagnostics v_deleted_bookings = row_count;

  delete from public.customers where id = any(v_cust_ids);
  get diagnostics v_deleted_customers = row_count;

  raise notice 'FBE seed reversed: % bookings and % customers removed', v_deleted_bookings, v_deleted_customers;
end $$;
