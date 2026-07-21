import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { sendEmail } from "./sendEmail.ts";
import { waitlistNotification, getSubject } from "../_templates/waitlistNotification.ts";

type ShopRow = { slug: string; name: string };

type WaitlistEntryRow = {
  id: string;
  position: number;
  customer_id: string;
  customers: { email: string; first_name: string; last_name: string } | null;
  services: { name: string } | null;
};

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

  const customerName = `${entry.customers.first_name} ${entry.customers.last_name}`;
  const serviceName = entry.services?.name ?? "";

  await sendEmail({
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
  });
}

export async function notifyWaitlist({
  supabaseAdmin,
  shopId,
  serviceId,
  cancelledDate,
}: {
  supabaseAdmin: SupabaseClient;
  shopId: string;
  serviceId: string;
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

    // 2. Waiting entries for this shop + service + date
    const { data: entriesRaw, error: entriesErr } = await supabaseAdmin
      .from("waitlist_entries")
      .select(`
        id,
        position,
        customer_id,
        customers ( email, first_name, last_name ),
        services ( name )
      `)
      .eq("shop_id", shopId)
      .eq("service_id", serviceId)
      .eq("requested_date", cancelledDate)
      .eq("status", "waiting")
      .order("position", { ascending: true });

    if (entriesErr || !entriesRaw || entriesRaw.length === 0) return;

    const entries = entriesRaw as unknown as WaitlistEntryRow[];

    // 3. Confirm a slot is actually available before notifying anyone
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

    const slotsResponse = await fetch(`${supabaseUrl}/functions/v1/get-available-slots`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${serviceRoleKey}`,
        "apikey": serviceRoleKey,
      },
      body: JSON.stringify({ barber_id: barber.id, service_id: serviceId, date: cancelledDate }),
    });

    if (!slotsResponse.ok) return;

    const slotsData = await slotsResponse.json();
    if (!slotsData?.slots || slotsData.slots.length === 0) return;

    // 4-5. Booking URL + formatted date
    const siteUrl = Deno.env.get("SITE_URL") ?? "https://snips.netlify.app";
    const bookingUrl = `${siteUrl}/book/${shop.slug}?date=${cancelledDate}&service=${serviceId}`;
    const appointmentDate = formatAppointmentDate(cancelledDate);

    const emailParams = {
      shopName: shop.name,
      appointmentDate,
      colorPrimary,
      colorOnPrimary,
      bookingUrl,
    };

    // 6. Notify — FIFO (front of queue only) or broadcast (everyone waiting)
    if (prefsRow.waitlist_mode === "broadcast") {
      for (const entry of entries) {
        try {
          await notifyEntry(supabaseAdmin, entry, emailParams);
        } catch (err) {
          console.error("[notifyWaitlist] broadcast entry failed:", entry.id, err);
        }
      }
    } else {
      await notifyEntry(supabaseAdmin, entries[0], emailParams);
    }
  } catch (err) {
    console.error("[notifyWaitlist] failed:", err);
  }
}
