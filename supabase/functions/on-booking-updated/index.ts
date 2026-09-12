import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { createAdminClient } from "../_shared/supabase.ts";
import { sendEmail } from "../_shared/sendEmail.ts";
import { notifyWaitlist } from "../_shared/notifyWaitlist.ts";
import { bookingAccepted, getSubject as getAcceptedSubject } from "../_templates/bookingAccepted.ts";
import { bookingRejected, getSubject as getRejectedSubject } from "../_templates/bookingRejected.ts";
import { bookingCancelled, getSubject as getCancelledSubject } from "../_templates/bookingCancelled.ts";
import { reviewInvite, getSubject as getReviewSubject } from "../_templates/reviewInvite.ts";
import { loyaltyTierReached, getSubject as getTierReachedSubject } from "../_templates/loyaltyTierReached.ts";
import { captureError } from "../_shared/sentry.ts";
import { verifyWebhookSecret } from "../_shared/verifyWebhookSecret.ts";
import { escapeHtml } from "../_shared/escapeHtml.ts";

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

interface BookingWebhookRecord {
  id: string;
  status: string;
  customer_id: string;
  shop_id: string;
  service_id: string;
  start_at: string;
  cancelled_by_role?: string | null;
}

interface FullBooking {
  id: string;
  customer_id: string;
  shop_id: string;
  start_at: string;
  shop: { name: string; owner_id: string } | null;
  customer: { first_name: string; last_name: string; email: string } | null;
  service: { name: string } | null;
  barber: { name: string } | null;
}

interface LoyaltyTier {
  id: string;
  name: string;
  reward_description: string;
  points_required: number;
}

// Bundles everything each status handler needs so they can each take a single
// argument — keeps the dispatcher below simple and each handler self-contained.
type NotificationContext = {
  supabase: SupabaseClient;
  booking: BookingWebhookRecord;
  fullBooking: FullBooking;
  baseParams: BaseEmailParams;
  emailEnabled: boolean;
};

async function handleAccepted(ctx: NotificationContext): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;

  // Isolated so a failed send (bad address, provider rejection) can never 500 the whole webhook
  try {
    if (emailEnabled) {
      const { id: resendMessageId } = await sendEmail({
        to: fullBooking.customer.email,
        subject: getAcceptedSubject({ shopName: baseParams.shopName }),
        html: bookingAccepted(baseParams),
      });
      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "accepted",
        channel: "email",
        status: "sent",
        resend_message_id: resendMessageId,
      });
    }
  } catch (emailErr) {
    console.error("Booking accepted email error:", emailErr);
    await captureError(emailErr, { function: "on-booking-updated", handler: "handleAccepted", step: "email" });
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
    await captureError(waitlistErr, { function: "on-booking-updated", handler: "handleAccepted", step: "waitlist-booked-status" });
  }
}

async function handleRejected(ctx: NotificationContext): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;

  // Isolated so a failed send (bad address, provider rejection) never blocks notifyWaitlist below
  try {
    if (emailEnabled) {
      const { id: resendMessageId } = await sendEmail({
        to: fullBooking.customer.email,
        subject: getRejectedSubject({ shopName: baseParams.shopName }),
        html: bookingRejected(baseParams),
      });
      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "rejected",
        channel: "email",
        status: "sent",
        resend_message_id: resendMessageId,
      });
    }
  } catch (emailErr) {
    console.error("Booking rejected email error:", emailErr);
    await captureError(emailErr, { function: "on-booking-updated", handler: "handleRejected", step: "email" });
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
    await captureError(waitlistErr, { function: "on-booking-updated", handler: "handleRejected", step: "waitlist-revert" });
  }

  try {
    await notifyWaitlist({
      supabaseAdmin: supabase,
      shopId: booking.shop_id,
      cancelledDate: londonDateOf(booking.start_at),
    });
  } catch (waitlistErr) {
    console.error("Waitlist notification error:", waitlistErr);
    await captureError(waitlistErr, { function: "on-booking-updated", handler: "handleRejected", step: "notifyWaitlist" });
  }
}

async function handleCancelled(ctx: NotificationContext): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;
  const cancelledBy: "customer" | "shop" =
    booking.cancelled_by_role === "customer" ? "customer" : "shop";

  // Isolated so a failed send never blocks the owner alert or notifyWaitlist below
  try {
    if (emailEnabled) {
      const { id: resendMessageId } = await sendEmail({
        to: fullBooking.customer.email,
        subject: getCancelledSubject({ shopName: baseParams.shopName }),
        html: bookingCancelled({ ...baseParams, cancelledBy }),
      });
      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "cancelled",
        channel: "email",
        status: "sent",
        resend_message_id: resendMessageId,
      });
    }
  } catch (emailErr) {
    console.error("Booking cancelled email error:", emailErr);
    await captureError(emailErr, { function: "on-booking-updated", handler: "handleCancelled", step: "email" });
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
      await captureError(ownerAlertErr, { function: "on-booking-updated", handler: "handleCancelled", step: "owner-alert" });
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
    await captureError(waitlistErr, { function: "on-booking-updated", handler: "handleCancelled", step: "notifyWaitlist" });
  }
}

type LoyaltyAwardResult = {
  pointsAwarded: number;
  oldBalance: number;
  newBalance: number;
};

async function awardLoyaltyPoints(supabase: NotificationContext["supabase"], booking: BookingWebhookRecord, fullBooking: FullBooking): Promise<LoyaltyAwardResult | null> {
  try {
    const { data: loyaltyPrefs } = await supabase
      .from("shop_preferences")
      .select("loyalty_enabled, loyalty_points_per_booking, loyalty_points_per_pence")
      .eq("shop_id", fullBooking.shop_id)
      .single();

    if (!loyaltyPrefs?.loyalty_enabled) return null;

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

    if (points <= 0) return null;

    const { error: logErr } = await supabase.from("loyalty_points_log").insert({
      customer_id: fullBooking.customer_id,
      shop_id: fullBooking.shop_id,
      booking_id: booking.id,
      change: points,
      reason: "booking_completed",
      note: null,
    });

    if (logErr) {
      // 23505 = loyalty_points_log_one_completion_award unique violation —
      // this booking was already awarded (e.g. a replayed/forged webhook
      // call, or any other double-fire). Not an error: skip the balance
      // update entirely rather than double-counting.
      if (logErr.code === "23505") return null;
      throw logErr;
    }

    const { data: customerData } = await supabase
      .from("customers")
      .select("loyalty_points")
      .eq("id", fullBooking.customer_id)
      .single();

    const oldBalance = customerData?.loyalty_points ?? 0;
    const newBalance = oldBalance + points;

    await supabase
      .from("customers")
      .update({ loyalty_points: newBalance })
      .eq("id", fullBooking.customer_id);

    return { pointsAwarded: points, oldBalance, newBalance };
  } catch (loyaltyErr) {
    console.error("Loyalty points error:", loyaltyErr);
    await captureError(loyaltyErr, { function: "on-booking-updated", handler: "awardLoyaltyPoints" });
    return null;
  }
}

// Checks whether the points just awarded pushed the customer's balance past
// one or more active reward tier thresholds for the first time, and emails
// them for each one crossed. Entirely best-effort — never affects the points
// award itself, which has already been committed by the time this runs.
async function checkLoyaltyTierReached(ctx: NotificationContext, award: LoyaltyAwardResult): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;

  try {
    if (award.pointsAwarded === 0) return;
    if (!emailEnabled) return;

    const { data: notifPrefs } = await supabase
      .from("shop_preferences")
      .select("notify_loyalty_tier_reached")
      .eq("shop_id", fullBooking.shop_id)
      .single();

    if (!notifPrefs?.notify_loyalty_tier_reached) return;

    const { data: tiers } = await supabase
      .from("loyalty_reward_tiers")
      .select("id, name, reward_description, points_required")
      .eq("shop_id", booking.shop_id)
      .eq("is_active", true)
      .order("points_required", { ascending: true });

    const newlyUnlocked = (tiers ?? []).filter((tier: LoyaltyTier) =>
      tier.points_required > award.oldBalance && tier.points_required <= award.newBalance
    );

    if (newlyUnlocked.length === 0) return;

    const { data: shopData } = await supabase
      .from("shops")
      .select("slug")
      .eq("id", booking.shop_id)
      .single();

    const siteUrl = Deno.env.get("SITE_URL") ?? "https://jottem.co.uk";
    const bookingUrl = `${siteUrl}/book/${shopData?.slug ?? ""}`;

    for (const tier of newlyUnlocked) {
      try {
        const { id: resendMessageId } = await sendEmail({
          to: fullBooking.customer.email,
          subject: getTierReachedSubject({ tierName: tier.name }),
          html: loyaltyTierReached({
            shopName: baseParams.shopName,
            customerName: baseParams.customerName,
            tierName: tier.name,
            rewardDescription: tier.reward_description,
            currentPoints: award.newBalance,
            colorPrimary: baseParams.colorPrimary,
            colorOnPrimary: baseParams.colorOnPrimary,
            bookingUrl,
          }),
        });

        await supabase.from("notification_log").insert({
          customer_id: booking.customer_id,
          type: "loyalty_tier_reached",
          channel: "email",
          status: "sent",
          resend_message_id: resendMessageId,
        });
      } catch (tierErr) {
        console.error("Loyalty tier reached email error:", tierErr);
        await captureError(tierErr, { function: "on-booking-updated", handler: "checkLoyaltyTierReached", step: "email", tier: tier.name });
      }
    }
  } catch (tierCheckErr) {
    console.error("Loyalty tier reached check error:", tierCheckErr);
    await captureError(tierCheckErr, { function: "on-booking-updated", handler: "checkLoyaltyTierReached" });
  }
}

async function handleCompleted(ctx: NotificationContext): Promise<void> {
  const { supabase, booking, fullBooking, baseParams, emailEnabled } = ctx;
  const reviewUrl = `${Deno.env.get("PUBLIC_APP_URL")}/booking/${booking.id}/review`;

  // Isolated so a failed send never blocks the loyalty points award below
  try {
    if (emailEnabled) {
      const { id: resendMessageId } = await sendEmail({
        to: fullBooking.customer.email,
        subject: getReviewSubject({ shopName: baseParams.shopName }),
        html: reviewInvite({ ...baseParams, reviewUrl }),
      });
      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "review_invite",
        channel: "email",
        status: "sent",
        resend_message_id: resendMessageId,
      });
    }
  } catch (emailErr) {
    console.error("Review invite email error:", emailErr);
    await captureError(emailErr, { function: "on-booking-updated", handler: "handleCompleted", step: "review-invite" });
  }

  const award = await awardLoyaltyPoints(supabase, booking, fullBooking);
  if (award) {
    await checkLoyaltyTierReached(ctx, award);
  }
}

Deno.serve(async (req) => {
  if (!verifyWebhookSecret(req)) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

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

    // Now that entry is gated on the shared secret, this only ever runs for a
    // genuine trigger call — but switch on the freshly-fetched DB row's own
    // status (not the payload's) as a second, independent guarantee that the
    // dispatch below reflects what's actually in the database.
    if (fullBooking.status !== booking.status) {
      return new Response(JSON.stringify({ skipped: true, reason: "payload status did not match current DB row" }), {
        headers: { "Content-Type": "application/json" },
      });
    }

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
        shopName: escapeHtml(fullBooking.shop.name),
        customerName: escapeHtml(`${fullBooking.customer.first_name} ${fullBooking.customer.last_name}`),
        serviceName: escapeHtml(fullBooking.service.name),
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

    switch (fullBooking.status) {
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
    await captureError(err, { function: "on-booking-updated" });
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
