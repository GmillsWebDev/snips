-- The notify-waitlist edge function was deleted 2026-08-19 (superseded by the
-- _shared/notifyWaitlist.ts helper called directly from on-booking-updated —
-- see CLAUDE.md "Legacy notify-waitlist function — removed 2026-08-19").
-- This DB trigger calling it was missed in that cleanup, so every bookings
-- UPDATE has since logged a harmless but real 404 in net._http_response.
drop trigger if exists "notify-waitlist" on public.bookings;
