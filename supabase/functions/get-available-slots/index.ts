import { DateTime } from "https://esm.sh/luxon@3";
import { createAdminClient } from "../_shared/supabase.ts";
import { captureError } from "../_shared/sentry.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }

  try {
    const { barber_id, service_id, date } = await req.json();

    if (!barber_id || !service_id || !date) {
      return json({ error: "barber_id, service_id and date are required" }, 400);
    }

    const supabase = createAdminClient();

    // Use UTC noon to derive day-of-week — avoids any DST midnight edge case
    const dayOfWeek = DateTime.fromISO(`${date}T12:00:00`, { zone: "UTC" }).weekday % 7;
    // Luxon weekday: 1=Mon … 7=Sun. JS getDay(): 0=Sun … 6=Sat.
    // % 7 converts Luxon's Sunday (7) → 0, leaving Mon–Sat as 1–6.

    // 1. Service duration
    const { data: service } = await supabase
      .from("services")
      .select("duration_minutes")
      .eq("id", service_id)
      .eq("is_deleted", false)
      .single();

    if (!service) return json({ error: "Service not found" }, 404);

    // 2. All availability rules for this barber/day, working shifts only, ordered by shift
    const { data: rules } = await supabase
      .from("availability_rules")
      .select("start_time, end_time, shift_number")
      .eq("barber_id", barber_id)
      .eq("day_of_week", dayOfWeek)
      .eq("is_working", true)
      .order("shift_number", { ascending: true });

    if (!rules || rules.length === 0) {
      return json({ slots: [] });
    }

    // 3. Shop buffer time and timezone (via barber → shop → shop_preferences)
    const { data: barber } = await supabase
      .from("barbers")
      .select("shop:shops(timezone, shop_preferences(buffer_minutes))")
      .eq("id", barber_id)
      .single();

    const bufferMinutes: number = barber?.shop?.shop_preferences?.buffer_minutes ?? 0;
    const timezone: string = barber?.shop?.timezone ?? "Europe/London";
    const slotDuration = service.duration_minutes + bufferMinutes;

    const [year, month, day] = date.split("-").map(Number);

    // 4. Query bookings and blocked slots.
    //    Bounds span the full calendar day in the shop timezone (converted to UTC)
    //    so that events crossing UTC midnight are never missed.
    //    Blocked slots use overlap logic (start < dayEnd AND end > dayStart)
    //    rather than containment, catching blocks that extend beyond work hours.
    const dayStart = DateTime.fromObject(
      { year, month, day, hour: 0, minute: 0, second: 0 },
      { zone: timezone },
    ).toUTC().toISO() ?? "";

    const dayEnd = DateTime.fromObject(
      { year, month, day, hour: 23, minute: 59, second: 59 },
      { zone: timezone },
    ).toUTC().toISO() ?? "";

    const [{ data: existingBookings }, { data: blockedSlots }] = await Promise.all([
      supabase
        .from("bookings")
        .select("start_at, end_at")
        .eq("barber_id", barber_id)
        .in("status", ["pending", "accepted"])
        .gte("start_at", dayStart)
        .lte("start_at", dayEnd),
      supabase
        .from("blocked_slots")
        .select("start_at, end_at")
        .eq("barber_id", barber_id)
        .lt("start_at", dayEnd)   // block starts before end of day
        .gt("end_at", dayStart),  // block ends after start of day
    ]);

    // 5. SPLIT SHIFT: generate slots per shift row and merge — all arithmetic in
    //    UTC milliseconds so timezone offsets are already baked in via Luxon's toMillis().
    const slotMs = slotDuration * 60 * 1000;
    const allSlots: string[] = [];

    for (const rule of rules) {
      const [startHour, startMin] = rule.start_time.split(":").map(Number);
      const [endHour, endMin] = rule.end_time.split(":").map(Number);

      // Construct work window in the shop's local timezone so that
      // 09:00 Europe/London in BST becomes 08:00 UTC, not 09:00 UTC.
      const workStart = DateTime.fromObject(
        { year, month, day, hour: startHour, minute: startMin, second: 0 },
        { zone: timezone },
      );
      const workEnd = DateTime.fromObject(
        { year, month, day, hour: endHour, minute: endMin, second: 0 },
        { zone: timezone },
      );

      let cursor = workStart;

      while (cursor.toMillis() + slotMs <= workEnd.toMillis()) {
        const slotEnd = cursor.plus({ milliseconds: slotMs });
        const cursorMs = cursor.toMillis();
        const slotEndMs = slotEnd.toMillis();

        // Collect the end times of everything overlapping this candidate — bookings on
        // the same day commonly mix durations (e.g. 45/15/30/30 min back to back), so a
        // fixed step of slotDuration from the shift start can step clean over a real gap
        // without ever landing a candidate inside it. Jumping the cursor to the latest
        // conflicting end time (instead of a fixed step) means every genuine gap gets tested.
        const conflictEnds: number[] = [];

        for (const b of existingBookings ?? []) {
          const bStart = DateTime.fromISO(b.start_at).toMillis();
          const bEnd = DateTime.fromISO(b.end_at).toMillis();
          if (cursorMs < bEnd && slotEndMs > bStart) conflictEnds.push(bEnd);
        }

        for (const b of blockedSlots ?? []) {
          const bStart = DateTime.fromISO(b.start_at).toMillis();
          const bEnd = DateTime.fromISO(b.end_at).toMillis();
          if (cursorMs < bEnd && slotEndMs > bStart) conflictEnds.push(bEnd);
        }

        if (conflictEnds.length === 0) {
          // Return as UTC ISO — the frontend formats to local time using the shop timezone
          allSlots.push(cursor.toUTC().toISO() ?? "");
          cursor = cursor.plus({ minutes: slotDuration });
        } else {
          cursor = DateTime.fromMillis(Math.max(...conflictEnds), { zone: timezone });
        }
      }
    }

    // UTC ISO strings sort lexicographically by time, so a plain sort is correct.
    allSlots.sort();

    // Drop anything that's already started — a day's shift/booking/blocked-slot
    // data has no concept of "now", so without this a same-day request returns
    // slots from earlier today as if they were still bookable. A no-op for any
    // future date, since every generated slot there is already after "now".
    const nowMs = Date.now();
    const futureSlots = allSlots.filter((iso) => DateTime.fromISO(iso).toMillis() > nowMs);

    return json({ slots: futureSlots });
  } catch (err) {
    console.error(err);
    await captureError(err, { function: "get-available-slots" });
    return json({ error: err.message }, 500);
  }
});
