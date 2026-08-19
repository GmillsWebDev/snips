// Cron: 0 8 * * * (runs daily at 8am UTC / 9am London time)
import { createAdminClient } from "../_shared/supabase.ts";
import { notifyWaitlist } from "../_shared/notifyWaitlist.ts";
import { captureError } from "../_shared/sentry.ts";

type ExpiredEntryRow = {
  id: string;
  shop_id: string;
  service_id: string;
  requested_date: string;
  customer_id: string;
};

type SlotsResponse = { slots?: unknown[] };

function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

// Same pattern as _shared/notifyWaitlist.ts's own hasAvailableSlot — checks
// whether the service that just freed up (via an expired notification) still
// has an open slot before bothering to advance the queue for it.
async function hasAvailableSlot(
  supabaseUrl: string,
  serviceRoleKey: string,
  barberId: string,
  serviceId: string,
  date: string,
): Promise<boolean> {
  const response = await fetch(`${supabaseUrl}/functions/v1/get-available-slots`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${serviceRoleKey}`,
      "apikey": serviceRoleKey,
    },
    body: JSON.stringify({ barber_id: barberId, service_id: serviceId, date }),
  });

  if (!response.ok) return false;
  const data = await response.json() as SlotsResponse;
  return Array.isArray(data.slots) && data.slots.length > 0;
}

Deno.serve(async (_req) => {
  try {
    const supabase = createAdminClient();

    let expiredCount = 0;
    let advancedCount = 0;
    let pastDatesExpiredCount = 0;

    // STEP 1: Mark expired 'notified' entries as 'expired'
    let expiredEntries: ExpiredEntryRow[] = [];
    try {
      const { data, error } = await supabase
        .from("waitlist_entries")
        .update({ status: "expired" })
        .eq("status", "notified")
        .lt("expires_at", new Date().toISOString())
        .select("id, shop_id, service_id, requested_date, customer_id");

      if (error) throw error;

      expiredEntries = (data ?? []) as ExpiredEntryRow[];
      expiredCount = expiredEntries.length;
    } catch (err) {
      console.error("[expire-waitlist] Step 1 (expire notified) failed:", err);
      await captureError(err, { function: "expire-waitlist", step: "1-expire-notified" });
    }

    // STEP 2: For each unique (shop_id, service_id, requested_date) group from
    // expiredEntries, attempt to advance the FIFO queue.
    try {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      const today = todayUTC();

      const groups = new Map<string, { shopId: string; serviceId: string; requestedDate: string }>();
      for (const entry of expiredEntries) {
        const key = `${entry.shop_id}|${entry.service_id}|${entry.requested_date}`;
        if (!groups.has(key)) {
          groups.set(key, {
            shopId: entry.shop_id,
            serviceId: entry.service_id,
            requestedDate: entry.requested_date,
          });
        }
      }

      if (supabaseUrl && serviceRoleKey) {
        for (const { shopId, serviceId, requestedDate } of groups.values()) {
          try {
            // a. Only FIFO shops have a single "next in line" to advance —
            // broadcast mode already notified everyone who fit when the slot opened.
            const { data: prefs } = await supabase
              .from("shop_preferences")
              .select("waitlist_mode")
              .eq("shop_id", shopId)
              .single();

            if (prefs?.waitlist_mode !== "fifo") continue;

            // b. Skip dates that have already passed
            if (requestedDate < today) continue;

            // c. Find the next waiting entry for this shop + service + date
            const { data: nextEntry } = await supabase
              .from("waitlist_entries")
              .select("id")
              .eq("shop_id", shopId)
              .eq("service_id", serviceId)
              .eq("requested_date", requestedDate)
              .eq("status", "waiting")
              .order("position", { ascending: true })
              .limit(1)
              .maybeSingle();

            if (!nextEntry) continue;

            // d. Confirm a slot is actually available before notifying
            const { data: barber } = await supabase
              .from("barbers")
              .select("id")
              .eq("shop_id", shopId)
              .eq("is_active", true)
              .limit(1)
              .maybeSingle();

            if (!barber) continue;

            const available = await hasAvailableSlot(
              supabaseUrl,
              serviceRoleKey,
              barber.id,
              serviceId,
              requestedDate,
            );

            if (!available) continue;

            // e. Let notifyWaitlist run its own FIFO scan for this shop + date — it
            // matches cross-service by design, so it isn't told which service expired.
            await notifyWaitlist({
              supabaseAdmin: supabase,
              shopId,
              cancelledDate: requestedDate,
            });

            advancedCount++;
          } catch (err) {
            console.error("[expire-waitlist] Step 2 group failed:", { shopId, serviceId, requestedDate }, err);
            await captureError(err, { function: "expire-waitlist", step: "2-group", shopId, serviceId, requestedDate });
          }
        }
      }
    } catch (err) {
      console.error("[expire-waitlist] Step 2 (advance FIFO queues) failed:", err);
      await captureError(err, { function: "expire-waitlist", step: "2-advance-fifo" });
    }

    // STEP 3: Mark entries for past dates as 'expired'
    try {
      const today = todayUTC();
      const { data, error } = await supabase
        .from("waitlist_entries")
        .update({ status: "expired" })
        .in("status", ["waiting", "notified"])
        .lt("requested_date", today)
        .select("id");

      if (error) throw error;

      pastDatesExpiredCount = (data ?? []).length;
    } catch (err) {
      console.error("[expire-waitlist] Step 3 (expire past dates) failed:", err);
      await captureError(err, { function: "expire-waitlist", step: "3-expire-past-dates" });
    }

    // STEP 4: Return a summary response
    return new Response(JSON.stringify({
      expired: expiredCount,
      advanced: advancedCount,
      pastDatesExpired: pastDatesExpiredCount,
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    await captureError(err, { function: "expire-waitlist" });
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
