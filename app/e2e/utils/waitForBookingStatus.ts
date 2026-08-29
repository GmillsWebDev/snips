import type { SupabaseClient } from '@supabase/supabase-js'

// Mirrors waitForNotification.ts's reasoning: a booking's status can be
// flipped by an edge function (e.g. on-booking-created's auto-accept path)
// asynchronously, dispatched via pg_net from a DB trigger — there's a real
// gap between the original INSERT/redirect returning and that follow-up
// UPDATE actually landing. Poll instead of checking once immediately after
// the HTTP response, which was found to fail for real on a genuinely
// successful auto-accept.
export async function waitForBookingStatus(
  admin: SupabaseClient,
  bookingId: string,
  status: string,
  timeoutMs = 10_000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { data } = await admin.from('bookings').select('status').eq('id', bookingId).single()
    if (data?.status === status) return true
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}
