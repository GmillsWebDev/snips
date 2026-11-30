import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { waitForNotification } from './utils/waitForNotification'
import { customerAuthFile } from './utils/authFiles'
import { TEST_SHOP_SLUG, SERVICE_NAME, CUSTOMER_EMAIL } from './seed/seedTestShop'

// Testing plan §2/§4 — waitlist: join, and the notify-on-freed-slot path.
// Covers the core FIFO flow end to end: a signed-in customer joins the
// waitlist for a date, a conflicting booking on that date gets rejected,
// and _shared/notifyWaitlist.ts (called from on-booking-updated) should
// re-check live availability and flip the entry to `notified` with a real
// `notification_log` row — the same mechanism documented in PROJECT-LOG.md
// "Waitlist (Step 8.7) — Full Build History", including the real
// availability-check and status-lifecycle bugs found there previously.
//
// Signed in as the seeded customer (storageState) — joinWaitlist requires
// auth. Uses the `?/joinWaitlist` action directly rather than the
// DatePicker UI's zero-slots gate, since that gate is a separate UI concern
// from the notify pipeline this test is actually exercising.
test.use({ storageState: customerAuthFile })

// SvelteKit's CSRF check needs Origin to match — see doubleBookingRace.spec.ts.
const origin = process.env.PUBLIC_APP_URL ?? 'http://localhost:4173'

async function waitForWaitlistStatus(
  admin: ReturnType<typeof adminClient>,
  entryId: string,
  status: string,
  timeoutMs = 15_000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { data } = await admin.from('waitlist_entries').select('status').eq('id', entryId).single()
    if (data?.status === status) return true
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}

test('customer joins the waitlist, then gets notified when a conflicting booking is rejected', { tag: '@email' }, async ({ request }) => {
  const admin = adminClient()
  const { data: shop } = await admin.from('shops').select('id').eq('slug', TEST_SHOP_SLUG).single()
  if (!shop) throw new Error('Test shop not found — has the setup project run?')
  const [{ data: service }, { data: barber }, { data: customer }] = await Promise.all([
    admin.from('services').select('id, duration_minutes').eq('shop_id', shop.id).eq('name', SERVICE_NAME).single(),
    admin.from('barbers').select('id').eq('shop_id', shop.id).single(),
    admin.from('customers').select('id').eq('shop_id', shop.id).eq('email', CUSTOMER_EMAIL).single(),
  ])
  if (!service) throw new Error('Test service not found')
  if (!barber) throw new Error('Test barber not found')
  if (!customer) throw new Error('Test customer not found')
  const { data: chair } = await admin.from('chairs').select('id').eq('barber_id', barber.id).single()
  if (!chair) throw new Error('Test chair not found')

  await admin.from('shop_preferences').update({ waitlist_enabled: true, waitlist_mode: 'fifo' }).eq('shop_id', shop.id)

  const requestedDateObj = new Date()
  requestedDateObj.setUTCDate(requestedDateObj.getUTCDate() + 50)
  const requestedDate = requestedDateObj.toISOString().slice(0, 10)

  const conflictStart = new Date(requestedDateObj)
  conflictStart.setUTCHours(10, 0, 0, 0)
  const conflictEnd = new Date(conflictStart.getTime() + service.duration_minutes * 60_000)

  let waitlistEntryId: string | null = null
  let conflictBookingId: string | null = null

  try {
    // Set up the conflict first, so joining the waitlist genuinely means
    // "nothing free yet" for at least this one slot (not a strict
    // zero-availability requirement for the whole day — see file header).
    const { data: conflictBooking, error: conflictErr } = await admin
      .from('bookings')
      .insert({
        shop_id: shop.id,
        customer_id: customer.id,
        barber_id: barber.id,
        chair_id: chair.id,
        service_id: service.id,
        status: 'pending',
        start_at: conflictStart.toISOString(),
        end_at: conflictEnd.toISOString(),
      })
      .select('id')
      .single()
    if (conflictErr || !conflictBooking) throw conflictErr ?? new Error('Conflict booking insert returned no row')
    conflictBookingId = conflictBooking.id

    const joinRes = await request.post(`/book/${TEST_SHOP_SLUG}?/joinWaitlist`, {
      form: { shopId: shop.id, serviceId: service.id, requestedDate },
      headers: { 'x-sveltekit-action': 'true', origin },
    })
    const joinBody = await joinRes.json()
    expect(joinBody.type).toBe('success')

    const { data: entry } = await admin
      .from('waitlist_entries')
      .select('id, status')
      .eq('shop_id', shop.id)
      .eq('customer_id', customer.id)
      .eq('service_id', service.id)
      .eq('requested_date', requestedDate)
      .single()
    if (!entry) throw new Error('Waitlist entry not found after joining')
    expect(entry.status).toBe('waiting')
    waitlistEntryId = entry.id

    // Reject the conflicting booking — this is what should trigger
    // notifyWaitlist via on-booking-updated's real DB trigger.
    const { error: rejectErr } = await admin.from('bookings').update({ status: 'rejected' }).eq('id', conflictBookingId)
    if (rejectErr) throw rejectErr

    expect(await waitForWaitlistStatus(admin, waitlistEntryId, 'notified')).toBe(true)

    const { data: notifiedEntry } = await admin
      .from('waitlist_entries')
      .select('status, expires_at')
      .eq('id', waitlistEntryId)
      .single()
    expect(notifiedEntry?.expires_at).toBeTruthy()

    expect(await waitForNotification(admin, conflictBookingId, 'rejected')).toBe(true)
    const { data: waitlistNotifications } = await admin
      .from('notification_log')
      .select('type, status')
      .eq('customer_id', customer.id)
      .eq('type', 'waitlist')
    expect(waitlistNotifications?.some((n) => n.status === 'sent')).toBe(true)
  } finally {
    await admin.from('shop_preferences').update({ waitlist_enabled: false }).eq('shop_id', shop.id)
    if (waitlistEntryId) await admin.from('waitlist_entries').delete().eq('id', waitlistEntryId)
    if (conflictBookingId) {
      await admin.from('notification_log').delete().eq('booking_id', conflictBookingId)
      await admin.from('bookings').delete().eq('id', conflictBookingId)
    }
    await admin.from('notification_log').delete().eq('customer_id', customer.id).eq('type', 'waitlist')
  }
})
