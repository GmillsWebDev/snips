import { createAdminClient } from "../_shared/supabase.ts";
import { sendEmail } from "../_shared/sendEmail.ts";
import { bookingConfirmation, getSubject as getConfirmationSubject } from "../_templates/bookingConfirmation.ts";
import { captureError } from "../_shared/sentry.ts";
import { verifyWebhookSecret } from "../_shared/verifyWebhookSecret.ts";
import { escapeHtml } from "../_shared/escapeHtml.ts";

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

    // Staff-created bookings (manual entries from the admin side) manage their
    // own status/notification flow directly — this webhook is a no-op for them.
    if (booking.created_by_staff) {
      return new Response(JSON.stringify({ skipped: true }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const supabase = createAdminClient();

    const { data: fullBooking, error } = await supabase
      .from("bookings")
      .select(`
        *,
        shop:shops(name, shop_preferences(auto_accept), owner_id),
        customer:customers(first_name, last_name, email),
        service:services(name, duration_minutes, price_pence),
        barber:barbers(name)
      `)
      .eq("id", booking.id)
      .single();

    if (error) throw error;

    const customerName = escapeHtml(`${fullBooking.customer.first_name} ${fullBooking.customer.last_name}`);
    const shopName = escapeHtml(fullBooking.shop.name);
    const serviceName = escapeHtml(fullBooking.service.name);

    const appointmentDate = new Date(fullBooking.start_at).toLocaleString("en-GB", {
      timeZone: "Europe/London",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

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

    const colorPrimary = branding?.color_primary ?? "#000000";
    const colorOnPrimary = branding?.color_on_primary ?? "#ffffff";

    const isAutoAccept = fullBooking.shop.shop_preferences?.auto_accept ?? false;

    // Auto-accept shops skip the "we've received your request" email entirely —
    // the status update below fires on-booking-updated's handleAccepted, which
    // sends the "accepted" email. Sending both would land the customer two
    // emails seconds apart for what's effectively one event.
    if (!isAutoAccept) {
      let resendMessageId: string | undefined;

      if (prefs?.email_confirmations !== false) {
        const sendResult = await sendEmail({
          to: fullBooking.customer.email,
          subject: getConfirmationSubject({ shopName }),
          html: bookingConfirmation({
            shopName,
            customerName,
            serviceName,
            appointmentDate,
            colorPrimary,
            colorOnPrimary,
          }),
        });
        resendMessageId = sendResult.id;
      }

      await supabase.from("notification_log").insert({
        booking_id: booking.id,
        type: "confirmation",
        channel: "email",
        status: "sent",
        resend_message_id: resendMessageId,
      });
    }

    if (isAutoAccept) {
      await supabase
        .from("bookings")
        .update({ status: "accepted" })
        .eq("id", booking.id);
    } else {
      try {
        const { data: ownerUser } = await supabase.auth.admin.getUserById(
          fullBooking.shop.owner_id
        );

        if (ownerUser?.user?.email) {
          await sendEmail({
            to: ownerUser.user.email,
            subject: `New booking request — ${shopName}`,
            html: `<p><strong>${customerName}</strong> has requested a booking.</p><p>Service: ${serviceName}</p><p>Date: ${appointmentDate}</p><p>Log in to your dashboard to accept or reject.</p>`,
          });
        }
      } catch (err) {
        console.error("Owner notification failed:", err);
        await captureError(err, { function: "on-booking-created", step: "owner-notification" });
      }
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    await captureError(err, { function: "on-booking-created" });
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
