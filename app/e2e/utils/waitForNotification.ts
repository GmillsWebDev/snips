import type { SupabaseClient } from '@supabase/supabase-js'

// notification_log rows are written by the on-booking-created/-updated edge
// functions, dispatched asynchronously via pg_net from the DB trigger — there
// is a real, if usually brief, gap between a booking insert/update committing
// and its notification_log row actually landing. Poll instead of asserting
// immediately after redirect/UI-success, which was found to fail for real
// (not flakily) on a normal, successful booking.
export async function waitForNotification(
  admin: SupabaseClient,
  bookingId: string,
  type: string,
  timeoutMs = 10_000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { data } = await admin
      .from('notification_log')
      .select('type, status')
      .eq('booking_id', bookingId)
    if (data?.some((n) => n.type === type && n.status === 'sent')) return true
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}
