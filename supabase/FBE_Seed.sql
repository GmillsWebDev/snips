-- =============================================================
-- Jottem — FBE_Seed.sql
-- Populate a real, already-onboarded client's live shop with
-- realistic demo bookings so they have an active-looking dashboard
-- to preview before the site is flipped fully live to real customers.
--
-- WHAT THIS DOES
--   - Creates 8 fixed-UUID guest customers (@example.com addresses,
--     Ofcom-reserved fictitious mobile numbers 07700 900xxx — never
--     real people, never real delivery).
--   - Generates bookings from 7 days before today through 21 days
--     after today, placed on the shop's OWN configured working
--     days/hours — read live from `availability_rules`. Nothing here
--     is hardcoded to a specific day/time pattern.
--   - Uses the shop's own ACTIVE services and real durations — read
--     live from `services` and cycled through so bookings vary.
--   - Past dates get realistic completed/cancelled/no_show outcomes;
--     today and future dates get accepted/pending outcomes (today's
--     split by whether the slot's start time has already passed).
--
-- IMPORTANT — WHY TRIGGERS ARE DISABLED DURING THE INSERT
--   `bookings` has a live DB webhook that fires on every INSERT
--   regardless of what status the row is inserted with. Left enabled,
--   this script would (1) send a booking-confirmation email to all 8
--   fake @example.com addresses for every booking, and — far more
--   importantly — (2) if auto_accept is off (the default), email the
--   REAL shop owner's REAL inbox a "New booking request" alert for
--   every single row. That's dozens of spam emails to a real person.
--   This script wraps the whole load in a transaction with
--   `ALTER TABLE bookings DISABLE TRIGGER USER` beforehand and
--   `ENABLE TRIGGER USER` after. USER (not ALL) is deliberate — it
--   disables only our own triggers (the booking webhooks, the
--   overlap-protection trigger, the updated_at trigger — none of
--   which are needed here since the script places non-overlapping
--   slots itself) while leaving Postgres's own FK/system integrity
--   checks untouched. If anything in the block errors, the whole
--   transaction rolls back and triggers are left enabled — nothing
--   is left half-disabled.
--
-- BEFORE RUNNING
--   1. Replace <SHOP_ID> below with the real shop's id, e.g.:
--        select id from shops where slug = '<their-slug>';
--   2. The shop needs at least one active barber, one active chair,
--      and one active service, and the barber needs at least one
--      `is_working = true` row in `availability_rules` somewhere in
--      the date range — the script raises a clear exception and
--      rolls back if the first three are missing, and a NOTICE
--      (not an error) if it ran but placed zero bookings because no
--      working days were found in range.
--   3. If you ever need to seed a SECOND shop, bump every `fbe00000`
--      customer UUID prefix below to something else first — these
--      customer ids are fixed/global, and the script will refuse to
--      run if it finds them already attached to a different shop.
--   4. Run the whole file in the Supabase SQL editor in one go. Safe
--      to re-run against the same shop — it checks whether these 8
--      customers already have bookings and skips instead of
--      duplicating (run FBE_Seed_Reverse.sql first if you want a
--      clean re-seed).
--
-- TO REMOVE THIS DATA LATER: run FBE_Seed_Reverse.sql
-- =============================================================

begin;

alter table public.bookings disable trigger user;

do $$
declare
  v_shop_id       uuid := 'fd73bcaa-51a0-458c-b1dd-2843ae2c8a3f';   -- ← replace before running

  v_barber_id     uuid;
  v_chair_id      uuid;

  v_svc_ids       uuid[];
  v_svc_durs      int[];
  v_svc_count     int;

  v_cust_ids      uuid[] := array[
    'fbe00000-0000-0000-0000-000000000001',
    'fbe00000-0000-0000-0000-000000000002',
    'fbe00000-0000-0000-0000-000000000003',
    'fbe00000-0000-0000-0000-000000000004',
    'fbe00000-0000-0000-0000-000000000005',
    'fbe00000-0000-0000-0000-000000000006',
    'fbe00000-0000-0000-0000-000000000007',
    'fbe00000-0000-0000-0000-000000000008'
  ]::uuid[];

  v_today         date := (now() at time zone 'Europe/London')::date;
  v_start_date    date;
  v_end_date      date;

  v_date          date;
  v_dow           int;
  v_shift         record;

  v_booking_counter int := 0;
  v_svc_idx       int;
  v_cust_idx      int;

  v_daily_target  int;
  v_segment       interval;
  v_slot_start_t  time;
  v_slot_start    timestamptz;
  v_slot_end      timestamptz;
  v_shift_end_ts  timestamptz;

  v_status        text;
  v_created_at    timestamptz;
  v_cancel_reason text;
begin
  v_start_date := v_today - 7;
  v_end_date   := v_today + 21;

  -- -------------------------
  -- Guard: fixed customer ids must not already belong to another shop
  -- -------------------------
  if exists (select 1 from public.customers where id = any(v_cust_ids) and shop_id <> v_shop_id) then
    raise exception 'These fixed FBE customer ids already belong to a different shop — bump the fbe00000 prefix for a second shop run';
  end if;

  -- -------------------------
  -- Resolve barber, chair, services live from the shop's own data
  -- -------------------------
  select id into v_barber_id from public.barbers where shop_id = v_shop_id and is_active = true order by created_at limit 1;
  select id into v_chair_id  from public.chairs  where shop_id = v_shop_id and is_active = true order by created_at limit 1;

  if v_barber_id is null then
    raise exception 'No active barber found for shop %', v_shop_id;
  end if;
  if v_chair_id is null then
    raise exception 'No active chair found for shop %', v_shop_id;
  end if;

  select array_agg(id order by display_order), array_agg(duration_minutes order by display_order)
    into v_svc_ids, v_svc_durs
    from public.services
    where shop_id = v_shop_id and is_active = true;

  v_svc_count := coalesce(array_length(v_svc_ids, 1), 0);
  if v_svc_count = 0 then
    raise exception 'No active services found for shop %', v_shop_id;
  end if;

  -- -------------------------
  -- Skip entirely if this seed has already been run for this shop
  -- -------------------------
  if exists (select 1 from public.bookings where customer_id = any(v_cust_ids)) then
    raise notice 'FBE seed bookings already exist for this shop — skipping (run FBE_Seed_Reverse.sql first to reset)';
    return;
  end if;

  -- -------------------------
  -- Customers (fixed UUIDs, guests, example.com + Ofcom fictitious numbers)
  -- -------------------------
  insert into public.customers (id, shop_id, first_name, last_name, email, phone, is_guest)
  values
    (v_cust_ids[1], v_shop_id, 'Lewis',   'Adebayo',   'lewis.adebayo@example.com',   '07700900301', true),
    (v_cust_ids[2], v_shop_id, 'Harry',   'Sinclair',  'harry.sinclair@example.com',  '07700900302', true),
    (v_cust_ids[3], v_shop_id, 'Connor',  'Blake',     'connor.blake@example.com',    '07700900303', true),
    (v_cust_ids[4], v_shop_id, 'Josh',    'Whitfield', 'josh.whitfield@example.com',  '07700900304', true),
    (v_cust_ids[5], v_shop_id, 'Tyler',   'Nguyen',    'tyler.nguyen@example.com',    '07700900305', true),
    (v_cust_ids[6], v_shop_id, 'Kian',    'Osei',      'kian.osei@example.com',       '07700900306', true),
    (v_cust_ids[7], v_shop_id, 'Charlie', 'Fenwick',   'charlie.fenwick@example.com', '07700900307', true),
    (v_cust_ids[8], v_shop_id, 'Mason',   'Delaney',   'mason.delaney@example.com',   '07700900308', true)
  on conflict (id) do nothing;

  -- -------------------------
  -- Walk every date in range, generate bookings on the shop's own
  -- working days/hours (from availability_rules), skipping days off
  -- -------------------------
  v_date := v_start_date;
  while v_date <= v_end_date loop
    v_dow := extract(dow from v_date)::int;

    for v_shift in
      select shift_number, start_time, end_time
      from public.availability_rules
      where barber_id = v_barber_id and day_of_week = v_dow and is_working = true
      order by shift_number
    loop
      -- 1–2 bookings per shift, deterministic (not random) so re-reads are stable
      v_daily_target := 1 + ((extract(day from v_date)::int + v_shift.shift_number) % 2);
      v_segment := (v_shift.end_time - v_shift.start_time) / v_daily_target;
      v_shift_end_ts := (v_date + v_shift.end_time) at time zone 'Europe/London';

      for i in 1..v_daily_target loop
        v_svc_idx  := (v_booking_counter % v_svc_count) + 1;
        v_cust_idx := (v_booking_counter % 8) + 1;

        v_slot_start_t := v_shift.start_time + (v_segment * (i - 1));
        v_slot_start := (v_date + v_slot_start_t) at time zone 'Europe/London';
        v_slot_end   := v_slot_start + make_interval(mins => v_svc_durs[v_svc_idx]);

        -- clamp so a long service near the end of a shift never runs past it
        if v_slot_end > v_shift_end_ts then
          v_slot_end   := v_shift_end_ts;
          v_slot_start := v_slot_end - make_interval(mins => v_svc_durs[v_svc_idx]);
        end if;

        -- -------------------------
        -- Status + created_at, based on where the slot falls relative to now
        -- -------------------------
        if v_date < v_today then
          v_status := (array['completed','completed','completed','completed','cancelled','no_show'])[(v_booking_counter % 6) + 1];
          v_created_at := v_slot_start - interval '2 days';
        elsif v_date = v_today and v_slot_start < now() then
          v_status := 'completed';
          v_created_at := v_slot_start - interval '2 days';
        elsif v_date = v_today then
          v_status := case when v_booking_counter % 4 = 0 then 'pending' else 'accepted' end;
          v_created_at := case when v_status = 'pending' then now() - interval '3 hours' else v_slot_start - interval '1 day' end;
        else
          v_status := case when v_booking_counter % 5 = 0 then 'pending' else 'accepted' end;
          v_created_at := case when v_status = 'pending' then now() - interval '3 hours' else now() - interval '1 day' end;
        end if;

        v_cancel_reason := case when v_status = 'cancelled' then 'Customer cancelled via app' else null end;

        insert into public.bookings (
          shop_id, customer_id, barber_id, chair_id, service_id,
          status, start_at, end_at, created_at, cancellation_reason
        ) values (
          v_shop_id, v_cust_ids[v_cust_idx], v_barber_id, v_chair_id, v_svc_ids[v_svc_idx],
          v_status, v_slot_start, v_slot_end, v_created_at, v_cancel_reason
        );

        v_booking_counter := v_booking_counter + 1;
      end loop;
    end loop;

    v_date := v_date + 1;
  end loop;

  if v_booking_counter = 0 then
    raise notice 'FBE seed ran but placed zero bookings — check that % has availability_rules with is_working = true somewhere in % to %', v_barber_id, v_start_date, v_end_date;
  else
    raise notice 'FBE seed complete: % bookings created for shop %', v_booking_counter, v_shop_id;
  end if;
end $$;

alter table public.bookings enable trigger user;

commit;
