import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { sendEmail } from "./sendEmail.ts";
import { waitlistNotification, getSubject } from "../_templates/waitlistNotification.ts";
import { escapeHtml } from "./escapeHtml.ts";

type ShopRow = { slug: string; name: string };

type WaitlistEntryRow = {
  id: string;
  position: number;
  customer_id: string;
  service_id: string;
  customers: { email: string; first_name: string; last_name: string } | null;
  services: { name: string } | null;
};

type SlotsResponse = { slots?: unknown[] };

// "Wednesday 22 July 2026" — Intl's en-GB weekday+date format inserts a
// comma after the weekday, so the two parts are built and joined separately.
function formatAppointmentDate(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "Europe/London" }).format(d);
  const rest = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" }).format(d);
  return `${weekday} ${rest}`;
}

async function notifyEntry(
  supabaseAdmin: SupabaseClient,
  entry: WaitlistEntryRow,
  params: {
    shopName: string;
    appointmentDate: string;
    colorPrimary: string;
    colorOnPrimary: string;
    bookingUrl: string;
  },
): Promise<void> {
  if (!entry.customers) return;

  const customerName = escapeHtml(`${entry.customers.first_name} ${entry.customers.last_name}`);
  const serviceName = escapeHtml(entry.services?.name ?? "");

  const { id: resendMessageId } = await sendEmail({
    to: entry.customers.email,
    subject: getSubject({ shopName: params.shopName }),
    html: waitlistNotification({
      shopName: params.shopName,
      customerName,
      serviceName,
      appointmentDate: params.appointmentDate,
      colorPrimary: params.colorPrimary,
      colorOnPrimary: params.colorOnPrimary,
      bookingUrl: params.bookingUrl,
    }),
  });

  await supabaseAdmin
    .from("waitlist_entries")
    .update({
      status: "notified",
      notified_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    })
    .eq("id", entry.id);

  await supabaseAdmin.from("notification_log").insert({
    customer_id: entry.customer_id,
    type: "waitlist",
    channel: "email",
    status: "sent",
    resend_message_id: resendMessageId,
  });
}

export async function notifyWaitlist({
  supabaseAdmin,
  shopId,
  cancelledDate,
}: {
  supabaseAdmin: SupabaseClient;
  shopId: string;
  cancelledDate: string;
}): Promise<void> {
  try {
    // 1. Shop preferences + branding
    const { data: prefsRow, error: prefsErr } = await supabaseAdmin
      .from("shop_preferences")
      .select("waitlist_enabled, waitlist_mode, shops ( slug, name )")
      .eq("shop_id", shopId)
      .single();

    if (prefsErr || !prefsRow || !prefsRow.waitlist_enabled) return;

    const shop = prefsRow.shops as unknown as ShopRow | null;
    if (!shop) return;

    const { data: branding } = await supabaseAdmin
      .from("client_branding")
      .select("color_primary, color_on_primary")
      .eq("shop_id", shopId)
      .maybeSingle();

    const colorPrimary = branding?.color_primary ?? "#000000";
    const colorOnPrimary = branding?.color_on_primary ?? "#ffffff";

    // 2. Every waiting entry for this shop + date, any service, in queue order —
    // a freed slot's duration may suit a shorter service than the one that just cancelled.
    const { data: entriesRaw, error: entriesErr } = await supabaseAdmin
      .from("waitlist_entries")
      .select(`
        id,
        position,
        customer_id,
        service_id,
        customers ( email, first_name, last_name ),
        services ( name )
      `)
      .eq("shop_id", shopId)
      .eq("requested_date", cancelledDate)
      .eq("status", "waiting")
      .order("position", { ascending: true });

    if (entriesErr || !entriesRaw || entriesRaw.length === 0) return;

    const entries = entriesRaw as unknown as WaitlistEntryRow[];

    const { data: barber } = await supabaseAdmin
      .from("barbers")
      .select("id")
      .eq("shop_id", shopId)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    if (!barber) return;

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) return;

    // 3. Per-service availability check, cached — several waiting entries can share
    // a service_id, so this avoids repeat calls to get-available-slots for the same one.
    const availabilityCache = new Map<string, boolean>();

    async function hasAvailableSlot(serviceId: string): Promise<boolean> {
      const cached = availabilityCache.get(serviceId);
      if (cached !== undefined) return cached;

      const response = await fetch(`${supabaseUrl}/functions/v1/get-available-slots`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${serviceRoleKey}`,
          "apikey": serviceRoleKey,
        },
        body: JSON.stringify({ barber_id: barber.id, service_id: serviceId, date: cancelledDate }),
      });

      let available = false;
      if (response.ok) {
        const slotsData = await response.json() as SlotsResponse;
        available = Array.isArray(slotsData.slots) && slotsData.slots.length > 0;
      }

      availabilityCache.set(serviceId, available);
      return available;
    }

    const siteUrl = Deno.env.get("SITE_URL") ?? "https://jottem.co.uk";
    const appointmentDate = formatAppointmentDate(cancelledDate);
    const emailParamsFor = (serviceId: string) => ({
      shopName: escapeHtml(shop.name),
      appointmentDate,
      colorPrimary,
      colorOnPrimary,
      bookingUrl: `${siteUrl}/book/${shop.slug}?date=${cancelledDate}&service=${serviceId}`,
    });

    // 4. Notify — FIFO: scan the queue in order, notify the first entry whose own
    // service actually fits, then stop (entries ahead of it that don't fit stay waiting).
    // Broadcast: notify every entry whose service fits, each isolated so one bad
    // send doesn't stop the rest.
    if (prefsRow.waitlist_mode === "broadcast") {
      for (const entry of entries) {
        try {
          if (!(await hasAvailableSlot(entry.service_id))) continue;
          await notifyEntry(supabaseAdmin, entry, emailParamsFor(entry.service_id));
        } catch (err) {
          console.error("[notifyWaitlist] broadcast entry failed:", entry.id, err);
        }
      }
    } else {
      for (const entry of entries) {
        if (await hasAvailableSlot(entry.service_id)) {
          await notifyEntry(supabaseAdmin, entry, emailParamsFor(entry.service_id));
          break;
        }
      }
    }
  } catch (err) {
    console.error("[notifyWaitlist] failed:", err);
  }
}
