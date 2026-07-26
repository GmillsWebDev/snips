import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { createAdminClient } from "../_shared/supabase.ts";
import { sendEmail } from "../_shared/sendEmail.ts";
import { notifyWaitlist } from "../_shared/notifyWaitlist.ts";
import { bookingAccepted, getSubject as getAcceptedSubject } from "../_templates/bookingAccepted.ts";
import { bookingRejected, getSubject as getRejectedSubject } from "../_templates/bookingRejected.ts";
import { bookingCancelled, getSubject as getCancelledSubject } from "../_templates/bookingCancelled.ts";
import { reviewInvite, getSubject as getReviewSubject } from "../_templates/reviewInvite.ts";

// Format a booking's start_at as a YYYY-MM-DD Europe/London calendar date —
// used to look up waitlist entries for the day the freed-up slot falls on.
function londonDateOf(startAt: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date(startAt))
    .split("/")
    .reverse()
    .join("-");
}

type BaseEmailParams = {
  shopName: string;
  customerName: string;
  serviceName: string;
  appointmentDate: string;
  colorPrimary: string;
  colorOnPrimary: string;
};

// Bundles everything each status handler needs so they can each take a single
// argument — keeps the dispatcher below simple and each handler self-contained.
type NotificationContext = {
  // deno-lint-ignore no-explicit-any
  supabase: SupabaseClient<any, any, any>;
  // deno-lint-ignore no-explicit-any
  booking: any;
  // deno-lint-ignore no-explicit-any
  fullBooking: any;
  baseParams: BaseEmailParams;
  emailEnabled: boolean;
};

async function handleAccepted(ctx: NotificationContext): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;

  // Isolated so a failed send (bad address, provider rejection) can never 500 the whole webhook
  try {
    if (emailEnabled) {
      await sendEmail({
        to: fullBooking.customer.email,
        subject: getAcceptedSubject({ shopName: baseParams.shopName }),
        html: bookingAccepted(baseParams),
      });
      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "accepted",
        channel: "email",
        status: "sent",
      });
    }
  } catch (emailErr) {
    console.error("Booking accepted email error:", emailErr);
  }

  // Confirms the waitlist entry whether the customer booked via the "Book now"
  // link (already "booked") or booked some other way while still "notified".
  try {
    await supabase
      .from("waitlist_entries")
      .update({ status: "booked" })
      .eq("customer_id", booking.customer_id)
      .eq("shop_id", booking.shop_id)
      .eq("service_id", booking.service_id)
      .eq("requested_date", londonDateOf(booking.start_at))
      .in("status", ["notified", "booked"]);
  } catch (waitlistErr) {
    console.error("Waitlist booked-status update error:", waitlistErr);
  }
}

async function handleRejected(ctx: NotificationContext): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;

  // Isolated so a failed send (bad address, provider rejection) never blocks notifyWaitlist below
  try {
    if (emailEnabled) {
      await sendEmail({
        to: fullBooking.customer.email,
        subject: getRejectedSubject({ shopName: baseParams.shopName }),
        html: bookingRejected(baseParams),
      });
      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "rejected",
        channel: "email",
        status: "sent",
      });
    }
  } catch (emailErr) {
    console.error("Booking rejected email error:", emailErr);
  }

  // Revert this customer's own waitlist entry so they still see "Slot
  // available!" and can try booking again, rather than losing their place.
  try {
    await supabase
      .from("waitlist_entries")
      .update({ status: "notified" })
      .eq("customer_id", booking.customer_id)
      .eq("shop_id", booking.shop_id)
      .eq("service_id", booking.service_id)
      .eq("requested_date", londonDateOf(booking.start_at))
      .eq("status", "booked");
  } catch (waitlistErr) {
    console.error("Waitlist notified-status revert error:", waitlistErr);
  }

  try {
    await notifyWaitlist({
      supabaseAdmin: supabase,
      shopId: booking.shop_id,
      cancelledDate: londonDateOf(booking.start_at),
    });
  } catch (waitlistErr) {
    console.error("Waitlist notification error:", waitlistErr);
  }
}

async function handleCancelled(ctx: NotificationContext): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;
  const cancelledBy: "customer" | "shop" =
    booking.cancelled_by_role === "customer" ? "customer" : "shop";

  // Isolated so a failed send never blocks the owner alert or notifyWaitlist below
  try {
    if (emailEnabled) {
      await sendEmail({
        to: fullBooking.customer.email,
        subject: getCancelledSubject({ shopName: baseParams.shopName }),
        html: bookingCancelled({ ...baseParams, cancelledBy }),
      });
      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "cancelled",
        channel: "email",
        status: "sent",
      });
    }
  } catch (emailErr) {
    console.error("Booking cancelled email error:", emailErr);
  }

  if (cancelledBy === "customer") {
    try {
      const { data: ownerUser } = await supabase.auth.admin.getUserById(
        fullBooking.shop.owner_id
      );
      if (ownerUser?.user?.email) {
        await sendEmail({
          to: ownerUser.user.email,
          subject: `Booking cancelled by customer — ${baseParams.shopName}`,
          html: `<p><strong>${baseParams.customerName}</strong> cancelled their ${baseParams.serviceName} on ${baseParams.appointmentDate}.</p>`,
        });
      }
    } catch (ownerAlertErr) {
      console.error("Owner cancellation alert error:", ownerAlertErr);
    }
  }

  try {
    await notifyWaitlist({
      supabaseAdmin: supabase,
      shopId: booking.shop_id,
      cancelledDate: londonDateOf(booking.start_at),
    });
  } catch (waitlistErr) {
    console.error("Waitlist notification error:", waitlistErr);
  }
}

// deno-lint-ignore no-explicit-any
async function awardLoyaltyPoints(supabase: NotificationContext["supabase"], booking: any, fullBooking: any): Promise<void> {
  try {
    const { data: loyaltyPrefs } = await supabase
      .from("shop_preferences")
      .select("loyalty_enabled, loyalty_points_per_booking, loyalty_points_per_pence")
      .eq("shop_id", fullBooking.shop_id)
      .single();

    if (!loyaltyPrefs?.loyalty_enabled) return;

    const { data: serviceData } = await supabase
      .from("services")
      .select("price_pence")
      .eq("id", booking.service_id)
      .single();

    const pricePence = serviceData?.price_pence ?? 0;
    let points = 0;

    if (loyaltyPrefs.loyalty_points_per_booking !== null) {
      points += loyaltyPrefs.loyalty_points_per_booking;
    }
    if (
      loyaltyPrefs.loyalty_points_per_pence !== null &&
      loyaltyPrefs.loyalty_points_per_pence > 0
    ) {
      points += Math.floor(pricePence / loyaltyPrefs.loyalty_points_per_pence);
    }

    if (points <= 0) return;

    await supabase.from("loyalty_points_log").insert({
      customer_id: fullBooking.customer_id,
      shop_id: fullBooking.shop_id,
      booking_id: booking.id,
      change: points,
      reason: "booking_completed",
      note: null,
    });

    const { data: customerData } = await supabase
      .from("customers")
      .select("loyalty_points")
      .eq("id", fullBooking.customer_id)
      .single();

    await supabase
      .from("customers")
      .update({ loyalty_points: (customerData?.loyalty_points ?? 0) + points })
      .eq("id", fullBooking.customer_id);
  } catch (loyaltyErr) {
    console.error("Loyalty points error:", loyaltyErr);
  }
}

async function handleCompleted(ctx: NotificationContext): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;
  const reviewUrl = `${Deno.env.get("PUBLIC_APP_URL")}/review/${booking.id}`;

  // Isolated so a failed send never blocks the loyalty points award below
  try {
    if (emailEnabled) {
      await sendEmail({
        to: fullBooking.customer.email,
        subject: getReviewSubject({ shopName: baseParams.shopName }),
        html: reviewInvite({ ...baseParams, reviewUrl }),
      });
      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "review_invite",
        channel: "email",
        status: "sent",
      });
    }
  } catch (emailErr) {
    console.error("Review invite email error:", emailErr);
  }

  await awardLoyaltyPoints(supabase, booking, fullBooking);
}

Deno.serve(async (req) => {
  try {
    const payload = await req.json();
    const booking = payload.record;
    const oldBooking = payload.old_record;

    if (booking.status === oldBooking.status) {
      return new Response(JSON.stringify({ skipped: true }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const supabase = createAdminClient();

    const { data: fullBooking, error } = await supabase
      .from("bookings")
      .select(`
        *,
        shop:shops(name, owner_id),
        customer:customers(first_name, last_name, email),
        service:services(name),
        barber:barbers(name)
      `)
      .eq("id", booking.id)
      .single();

    if (error) throw error;

    const { data: prefs } = await supabase
      .from("customer_notification_preferences")
      .select("email_confirmations")
      .eq("customer_id", fullBooking.customer_id)
      .single();

    const { data: branding } = await supabase
      .from("client_branding")
      .select("color_primary, color_on_primary")
      .eq("shop_id", fullBooking.shop_id)
      .single();

    const ctx: NotificationContext = {
      supabase,
      booking,
      fullBooking,
      emailEnabled: prefs?.email_confirmations !== false,
      baseParams: {
        shopName: fullBooking.shop.name,
        customerName: `${fullBooking.customer.first_name} ${fullBooking.customer.last_name}`,
        serviceName: fullBooking.service.name,
        appointmentDate: new Date(fullBooking.start_at).toLocaleString("en-GB", {
          timeZone: "Europe/London",
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        colorPrimary: branding?.color_primary ?? "#000000",
        colorOnPrimary: branding?.color_on_primary ?? "#ffffff",
      },
    };

    switch (booking.status) {
      case "accepted":
        await handleAccepted(ctx);
        break;
      case "rejected":
        await handleRejected(ctx);
        break;
      case "cancelled":
        await handleCancelled(ctx);
        break;
      case "completed":
        await handleCompleted(ctx);
        break;
      default:
        return new Response(JSON.stringify({ skipped: true }), {
          headers: { "Content-Type": "application/json" },
        });
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
